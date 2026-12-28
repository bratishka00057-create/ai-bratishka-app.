// Disabled by default. Credits are free 1K-photo attempts, never rubles or Stars.
import {PROMO_RULES,normalizeCode,normalizeCampaign,campaignStatus,newCampaign,sameCampaign} from "./public/promo-rules.js";
const ROOT="promo:v1:",C=ROOT+"campaign:",R=ROOT+"receipt:",U=ROOT+"user:",TOTAL=ROOT+"issued";
const uidOk=u=>typeof u==="string"&&/^[1-9]\d{0,19}$/.test(u);
const count=v=>Number.isSafeInteger(v)&&v>=0;
export function promoConfig(env){
  if(env?.PREVIEW_MODE==="1"||env?.PROMO_ENABLED!=="1"||!uidOk(String(env?.ADMIN_ID||"")))return null;
  const raw=String(env.PROMO_TOTAL_CREDIT_CAP||"");
  if(!/^[1-9]\d{0,4}$/.test(raw))return null;
  const cap=Number(raw);
  return cap<=PROMO_RULES.globalMax?{cap}:null;
}
export async function promoCommand(tx,cmd,a,now,env,hooks){
  const cfg=promoConfig(env);
  if(!cfg)return {error:"disabled"};
  if(cmd!=="promo:redeem"){
    if(a.actor!==String(env.ADMIN_ID))return {error:"forbidden"};
    if(cmd==="promo:list"){
      const rows=await tx.list({prefix:C,limit:PROMO_RULES.campaignMax});
      const issued=(await tx.get(TOTAL))??0;
      if(!count(issued))return {error:"review"};
      return {campaigns:[...rows.values()].map(c=>({...c,status:campaignStatus(c,now)})),issued,cap:cfg.cap};
    }
    const code=normalizeCode(a.code);
    if(!code)return {error:"invalid"};
    const existing=await tx.get(C+code);
    if(cmd==="promo:create"){
      const input=normalizeCampaign(a);
      if(!input)return {error:"invalid"};
      if(existing)return sameCampaign(existing,input)?{ok:true,duplicate:true,campaign:existing}:{error:"conflict"};
      if((await tx.list({prefix:C,limit:PROMO_RULES.campaignMax})).size>=PROMO_RULES.campaignMax)return {error:"campaign_cap"};
      const campaign=newCampaign(input,now);
      await tx.put(C+code,campaign);
      return {ok:true,campaign};
    }
    if(cmd==="promo:state"){
      if(typeof a.active!=="boolean")return {error:"invalid"};
      if(!existing)return {error:"not_found"};
      if(a.active&&["expired","exhausted","invalid"].includes(campaignStatus(existing,now)))return {error:"unavailable"};
      const campaign={...existing,active:a.active};await tx.put(C+code,campaign);
      return {ok:true,campaign};
    }
    return {error:"invalid"};
  }
  if(!uidOk(a.uid)||a.uid===String(env.ADMIN_ID))return {error:"forbidden"};
  const code=normalizeCode(a.code);
  if(!code)return {error:"invalid"};
  const receiptKey=R+code+":"+a.uid,prior=await tx.get(receiptKey);
  // A retry after expiry/pause is still a receipt, not a second credit.
  if(prior)return {ok:true,duplicate:true,reward:prior.reward};
  if(await hooks.blocked(a.uid))return {error:"unavailable"};
  const c=await tx.get(C+code);
  if(campaignStatus(c,now)!=="active")return {error:"unavailable"};
  if(!normalizeCampaign(c))return {error:"review"};
  const userIssued=(await tx.get(U+a.uid))??0,issued=(await tx.get(TOTAL))??0;
  if(!count(userIssued)||!count(issued))return {error:"review"};
  if(userIssued+c.reward>PROMO_RULES.accountMax)return {error:"account_cap"};
  if(issued+c.reward>cfg.cap)return {error:"global_cap"};
  const {user}=await hooks.readUser(a.uid,a.seed);
  if(!count(user.free)||!count(user.free+c.reward))return {error:"review"};
  user.free+=c.reward;
  await hooks.save(a.uid,user);
  await tx.put(C+code,{...c,used:c.used+1});
  await tx.put(U+a.uid,userIssued+c.reward);
  await tx.put(TOTAL,issued+c.reward);
  await tx.put(receiptKey,{reward:c.reward,at:now});
  return {ok:true,duplicate:false,reward:c.reward};
}
