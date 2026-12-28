/* Shared validation for campaign forms and the transactional server. */
export const PROMO_RULES=Object.freeze({rewardMax:3,usesMax:1000,daysMax:90,accountMax:3,campaignMax:100,globalMax:10000});
export function normalizeCode(value){
  if(typeof value!=="string")return null;
  const code=value.trim();
  return /^[A-Za-z0-9][A-Za-z0-9-]{3,23}$/.test(code)?code.toUpperCase():null;
}
const integer=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max;
export function normalizeCampaign(value){
  if(!value||typeof value!=="object"||Array.isArray(value))return null;
  const code=normalizeCode(value.code),label=typeof value.label==="string"?value.label.trim():"";
  if(!code||!label||label.length>60||/[\u0000-\u001f\u007f]/.test(label)||!integer(value.reward,1,PROMO_RULES.rewardMax)||!integer(value.limit,1,PROMO_RULES.usesMax)||!integer(value.days,1,PROMO_RULES.daysMax))return null;
  return {code,label,reward:value.reward,limit:value.limit,days:value.days};
}
export function campaignStatus(c,now){
  if(!c||!Number.isFinite(c.expiresAt)||!integer(c.limit,1,PROMO_RULES.usesMax)||!integer(c.used,0,c.limit))return "invalid";
  if(c.expiresAt<=now)return "expired";
  if(c.used>=c.limit)return "exhausted";
  return c.active===true?"active":"paused";
}
export function newCampaign(input,now){return {...input,createdAt:now,expiresAt:now+input.days*86400000,used:0,active:true};}
export function sameCampaign(a,b){return ["code","label","reward","limit","days"].every(k=>a[k]===b[k]);}
