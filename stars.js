// Telegram Stars checkout; no price conversion is assumed.
export const STAR_TOPUPS = Object.freeze([100,300,500,1000,2000]);
const validUid = u => typeof u === "string" && /^[1-9]\d{0,19}$/.test(u);
const validOrder = id => typeof id === "string" && /^[a-f0-9]{32}$/.test(id);
const validCharge = id => typeof id === "string" && id.length > 0 && id.length <= 256;
const key = id => "stars:order:v1:"+id;
export function starsPacks(env) {
  if(env?.PREVIEW_MODE==="1" || env?.STARS_PAYMENTS_ENABLED!=="1" || !env?.BOT_TOKEN || !env?.LEDGER || !env?.WEBHOOK_SECRET) return [];
  let config;
  try { config=JSON.parse(env.STARS_PACKS_JSON); } catch { return []; }
  if(!config || typeof config!=="object" || Array.isArray(config)) return [];
  const allowed=Object.keys(config);
  if(!allowed.length || allowed.some(k=>!STAR_TOPUPS.includes(Number(k)) || String(Number(k))!==k || !Number.isSafeInteger(config[k]) || config[k]<1 || config[k]>10000)) return [];
  return STAR_TOPUPS.filter(n=>Object.hasOwn(config,String(n))).map(credit=>({credit,stars:config[credit]}));
}
export function starsRefundsEnabled(env){
  return env?.PREVIEW_MODE!=="1" && env?.STARS_REFUNDS_ENABLED==="1" && !!env?.BOT_TOKEN && !!env?.LEDGER && !!env?.WEBHOOK_SECRET;
}
const indexKey=(now,id)=>"stars:paid:v1:"+String(now).padStart(15,"0")+":"+id;
const reviewKey=(kind,charge)=>"stars:review:v1:"+kind+":"+charge;
async function review(tx,a,now){
  if(!["paid","refunded"].includes(a.kind)||!validUid(a.uid)||!validCharge(a.charge)||!Number.isSafeInteger(a.stars)||a.stars<1)return {ok:false,reason:"invalid"};
  const k=reviewKey(a.kind,a.charge);
  if(!await tx.get(k))await tx.put(k,{kind:a.kind,uid:a.uid,charge:a.charge,id:validOrder(a.id)?a.id:null,stars:a.stars,reason:String(a.reason||"mismatch").slice(0,80),at:now});
  return {ok:true};
}
export function invoicePayload(id){ return "stars:v1:"+id; }
export function parseInvoice(payload){ const m=typeof payload==="string"&&payload.match(/^stars:v1:([a-f0-9]{32})$/);return m?m[1]:null; }
export async function starsCommand(tx, cmd, a, now, hooks) {
  if(cmd==="stars:review")return review(tx,a,now);
  if(cmd==="stars:list"){
    const rows=await tx.list({prefix:"stars:paid:v1:",reverse:true,limit:50});
    const orders=[];for(const id of rows.values()){const o=await tx.get(key(id));if(o)orders.push(o);}
    const reviews=[...(await tx.list({prefix:"stars:review:v1:",limit:50})).values()];
    return {ok:true,orders,reviews};
  }
  if(cmd==="stars:get"){
    if(!validOrder(a.id))return {ok:false,reason:"invalid"};
    const order=await tx.get(key(a.id));return order?{ok:true,order}:{ok:false,reason:"not_found"};
  }
  if(cmd==="stars:refund_reserve"){
    if(!validOrder(a.id)||!validOrder(a.attempt))return {ok:false,reason:"invalid"};
    const order=await tx.get(key(a.id));
    if(!order||order.status!=="paid")return {ok:false,reason:"not_refundable"};
    const {user}=await hooks.readUser(order.uid);
    if(user.starsPaymentReview||!Number.isSafeInteger(user.bal)||user.bal<order.credit)return {ok:false,reason:"spent_balance"};
    user.bal-=order.credit;await hooks.save(order.uid,user);
    const reserved={...order,status:"refund_pending",refundAttempt:a.attempt,refundStartedAt:now,refundHeld:order.credit};
    await tx.put(key(a.id),reserved);return {ok:true,order:reserved};
  }
  if(cmd==="stars:resolve_external"){
    if(!validOrder(a.id))return {ok:false,reason:"invalid"};
    const o=await tx.get(key(a.id));
    if(!o||o.status!=="external_review")return {ok:false,reason:"invalid_state"};
    const {user}=await hooks.readUser(o.uid);
    if(!Number.isSafeInteger(user.bal)||user.bal<o.credit||!Number.isSafeInteger(user.starsPaymentReviewCount)||user.starsPaymentReviewCount<1)return {ok:false,reason:"spent_balance"};
    user.bal-=o.credit;user.starsPaymentReviewCount--;user.starsPaymentReview=user.starsPaymentReviewCount>0;
    await hooks.save(o.uid,user);
    await tx.put(key(a.id),{...o,status:"refunded",reconciledAt:now,refundHeld:0});
    const rk=reviewKey("refunded",o.charge),r=await tx.get(rk);
    if(r)await tx.put(rk,{...r,resolvedAt:now});
    await hooks.bump({starsBalanceReversedRub:o.credit});
    return {ok:true,status:"refunded"};
  }
  if(cmd==="stars:refund_uncertain"){
    if(!validOrder(a.id)||!validOrder(a.attempt))return {ok:false,reason:"invalid"};
    const o=await tx.get(key(a.id));
    if(!o||o.refundAttempt!==a.attempt)return {ok:false,reason:"mismatch"};
    if(o.status==="refunded")return {ok:true,status:"refunded"};
    if(o.status!=="refund_pending"&&o.status!=="refund_uncertain")return {ok:false,reason:"invalid_state"};
    await tx.put(key(a.id),{...o,status:"refund_uncertain",refundCheckedAt:now});return {ok:true,status:"refund_uncertain"};
  }
  if(!validUid(a.uid) || !validOrder(a.id)) return {ok:false,reason:"invalid"};
  const existing=await tx.get(key(a.id));
  if(cmd==="stars:create"){
    if(existing || !STAR_TOPUPS.includes(a.credit) || !Number.isSafeInteger(a.stars) || a.stars<1 || a.stars>10000) return {ok:false,reason:"invalid"};
    const bucket="stars:rate:v1:"+a.uid, old=await tx.get(bucket), minute=Math.floor(now/60000);
    const count=old?.minute===minute?old.count:0;
    if(count>=3) return {ok:false,reason:"rate"};
    await tx.put(bucket,{minute,count:count+1});
    const order={id:a.id,uid:a.uid,credit:a.credit,stars:a.stars,createdAt:now,expiresAt:now+30*60_000,status:"created"};
    await tx.put(key(a.id),order);return {ok:true,order};
  }
  if(!existing || existing.uid!==a.uid || a.currency!=="XTR" || a.stars!==existing.stars) return {ok:false,reason:"mismatch"};
  if(cmd==="stars:checkout"){
    if(typeof a.query!=="string"||!a.query||a.query.length>256) return {ok:false,reason:"invalid"};
    if(existing.status==="checkout" && existing.checkout===a.query && now<=existing.expiresAt) return {ok:true};
    if(existing.status!=="created" || now>existing.expiresAt) return {ok:false,reason:"expired_or_used"};
    await tx.put(key(a.id),{...existing,status:"checkout",checkout:a.query,checkoutAt:now});return {ok:true};
  }
  if(cmd==="stars:paid"){
    if(!validCharge(a.charge)) return {ok:false,reason:"invalid"};
    if(existing.status==="paid" && existing.charge===a.charge) return {ok:true,duplicate:true};
    if(existing.status!=="checkout") return {ok:false,reason:"not_checked_out"};
    const chargeKey="credit:pay:"+a.charge;
    if(await tx.get(chargeKey)) return {ok:false,reason:"charge_used"};
    // Hooks and all writes share the calling ledger transaction.
    const {user}=await hooks.readUser(a.uid,a.seed);
    if(!Number.isSafeInteger(user.bal)||user.bal<0||!Number.isSafeInteger(user.bal+existing.credit)) throw Error("balance");
    user.bal+=existing.credit;
    await hooks.save(a.uid,user);
    await tx.put(chargeKey,true);
    await tx.put(key(a.id),{...existing,status:"paid",charge:a.charge,paidAt:now});
    await tx.put(indexKey(now,a.id),a.id);
    await hooks.bump({payments:1,topupsRub:existing.credit,starsReceived:existing.stars});
    return {ok:true,duplicate:false,balance:user.bal};
  }
  if(cmd==="stars:refunded"){
    if(!validCharge(a.charge)||existing.charge!==a.charge)return {ok:false,reason:"mismatch"};
    if(["refunded","external_review"].includes(existing.status))return {ok:true,duplicate:true,status:existing.status};
    if(["refund_pending","refund_uncertain"].includes(existing.status)){
      if(existing.refundHeld!==existing.credit)return {ok:false,reason:"invalid_hold"};
      await tx.put(key(a.id),{...existing,status:"refunded",refundedAt:now,refundHeld:0});
      await hooks.bump({starsRefunded:existing.stars,starsRefunds:1,starsBalanceReversedRub:existing.credit});
      return {ok:true,status:"refunded"};
    }
    if(existing.status!=="paid")return {ok:false,reason:"invalid_state"};
    // A refund confirmed outside the app: reverse available balance once, otherwise
    // freeze paid use and surface the unresolved refund to the owner.
    const {user}=await hooks.readUser(existing.uid);
    if(!Number.isSafeInteger(user.bal)||user.bal<existing.credit){
      user.starsPaymentReview=true;user.starsPaymentReviewCount=(user.starsPaymentReviewCount||0)+1;await hooks.save(existing.uid,user);
      await tx.put(key(a.id),{...existing,status:"external_review",refundedAt:now});
      await review(tx,{...a,kind:"refunded",reason:"spent_balance"},now);
      await hooks.bump({starsRefunded:existing.stars,starsRefunds:1});
      return {ok:true,status:"external_review"};
    }
    user.bal-=existing.credit;await hooks.save(existing.uid,user);
    await tx.put(key(a.id),{...existing,status:"refunded",refundedAt:now,refundHeld:0});
    await hooks.bump({starsRefunded:existing.stars,starsRefunds:1,starsBalanceReversedRub:existing.credit});
    return {ok:true,status:"refunded"};
  }
  return {ok:false,reason:"unknown"};
}
