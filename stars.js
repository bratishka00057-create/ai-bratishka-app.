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
export function invoicePayload(id){ return "stars:v1:"+id; }
export function parseInvoice(payload){ const m=typeof payload==="string"&&payload.match(/^stars:v1:([a-f0-9]{32})$/);return m?m[1]:null; }
export async function starsCommand(tx, cmd, a, now, hooks) {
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
    await hooks.bump({payments:1,topupsRub:existing.credit});
    return {ok:true,duplicate:false,balance:user.bal};
  }
  return {ok:false,reason:"unknown"};
}
