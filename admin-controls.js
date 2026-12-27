// Owner-only account controls; no public route can reach this without verified Telegram owner.
export const adminControlsEnabled=env=>env?.PREVIEW_MODE!=="1"&&env?.ADMIN_USER_CONTROLS_ENABLED==="1"&&/^\d{1,20}$/.test(String(env.ADMIN_ID||""));
const uidOk=v=>typeof v==="string"&&/^[1-9]\d{0,19}$/.test(v);
const idOk=v=>typeof v==="string"&&/^[a-zA-Z0-9-]{16,80}$/.test(v);
const accountKey=uid=>"user:"+uid;
const blockedKey=uid=>"admin:block:v1:"+uid;
export async function accountBlocked(tx,uid){return (await tx.get(blockedKey(uid)))?.blocked===true;}
function view(uid,u,blocked){return {uid,bal:u.bal,free:u.free,refs:u.refs||0,blocked,review:!!u.starsPaymentReview};}
export async function adminAccountCommand(tx,cmd,a,now,env,bump){
  if(!adminControlsEnabled(env)||a.actor!==String(env.ADMIN_ID))return {error:"disabled"};
  if(cmd==="admin:accounts"){
    // Known ledger users only, exact-match lookup or bounded lexicographic pages.
    if(a.uid){if(!uidOk(a.uid))return {error:"invalid"};const u=await tx.get(accountKey(a.uid));return {users:u?[view(a.uid,u,await accountBlocked(tx,a.uid))]:[],next:null};}
    if(a.after&&!uidOk(a.after))return {error:"invalid"};
    const rows=await tx.list({prefix:"user:",limit:21,...(a.after?{startAfter:accountKey(a.after)}:{})});
    const users=[];for(const [key,u] of [...rows].slice(0,20)){const uid=key.slice(5);if(uidOk(uid))users.push(view(uid,u,await accountBlocked(tx,uid)));}
    return {users,next:rows.size>20?[...rows.keys()][19].slice(5):null};
  }
  if(cmd!=="admin:account-change"||!uidOk(a.uid)||a.uid===String(env.ADMIN_ID)||!idOk(a.id)||!["credit","debit","block","unblock"].includes(a.action))return {error:"invalid"};
  const reason=typeof a.reason==="string"?a.reason.trim():"";
  if(reason.length<3||reason.length>200)return {error:"reason"};
  const money=a.action==="credit"||a.action==="debit";
  if(money&&(!Number.isSafeInteger(a.amount)||a.amount<1||a.amount>15000))return {error:"amount"};
  const amount=money?a.amount:0;
  const key="admin:user-op:v1:"+a.id,prior=await tx.get(key);
  if(prior){
    if(prior.uid!==a.uid||prior.actor!==a.actor||prior.action!==a.action||prior.amount!==amount||prior.reason!==reason)return {error:"conflict"};
    const current=await tx.get(accountKey(a.uid));return {ok:true,duplicate:true,user:view(a.uid,current,await accountBlocked(tx,a.uid))};
  }
  const u=await tx.get(accountKey(a.uid));
  if(!u)return {error:"not_found"};
  const before=u.bal,was=await accountBlocked(tx,a.uid);
  if(!Number.isSafeInteger(before)||before<0||!Number.isSafeInteger(before+amount))return {error:"balance_review"};
  if(money&&(u.starsPaymentReview||Number(await tx.get("active:"+a.uid)||0)>0))return {error:"balance_review"};
  if(a.action==="debit"&&before<amount)return {error:"insufficient"};
  if(a.action==="credit"||a.action==="debit"){
    u.bal=before+(a.action==="credit"?amount:-amount);
    await tx.put(accountKey(a.uid),u);
    await bump(a.action==="credit"?{grantsRub:amount}:{manualDebitsRub:amount});
  }else await tx.put(blockedKey(a.uid),{blocked:a.action==="block",ts:now,actor:a.actor});
  const blocked=await accountBlocked(tx,a.uid);
  await tx.put(key,{uid:a.uid,actor:a.actor,action:a.action,amount,reason,ts:now,before,after:u.bal,was,blocked});
  return {ok:true,user:view(a.uid,u,blocked)};
}
