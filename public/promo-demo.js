import {PROMO_RULES,normalizeCode,normalizeCampaign,campaignStatus,newCampaign,sameCampaign} from "./promo-rules.js";
const KEY="bratishka-promo-demo-v1",CAP=100;
function initial(now){const c=newCampaign({code:"DEMO-START",label:"Пример приветственного промокода",reward:1,limit:10,days:7},now);return {campaigns:[c],receipts:[]};}
export function createPromoDemo(storage,clock=()=>Date.now()){
  let data=initial(clock()),persistent=true;
  try{
    const raw=storage.getItem(KEY);
    if(raw){const parsed=JSON.parse(raw);if(!Array.isArray(parsed.campaigns)||!Array.isArray(parsed.receipts)||parsed.campaigns.length>PROMO_RULES.campaignMax||parsed.receipts.length>PROMO_RULES.accountMax||!parsed.campaigns.every(c=>normalizeCampaign(c)&&campaignStatus(c,clock())!=="invalid")||!parsed.receipts.every(r=>normalizeCode(r.code)&&Number.isSafeInteger(r.reward)&&r.reward>=1&&r.reward<=3))throw Error();data=parsed;}
  }catch{persistent=false;}
  function save(){try{storage.setItem(KEY,JSON.stringify(data));persistent=true;}catch{persistent=false;}}
  if(persistent)save();
  function report(){return {campaigns:data.campaigns.map(c=>({...c,status:campaignStatus(c,clock())})),issued:data.receipts.reduce((n,r)=>n+r.reward,0),cap:CAP,persistent};}
  function create(value){
    const input=normalizeCampaign(value);if(!input)return {error:"invalid"};
    const existing=data.campaigns.find(c=>c.code===input.code);
    if(existing)return sameCampaign(existing,input)?{ok:true,duplicate:true}:{error:"conflict"};
    if(data.campaigns.length>=PROMO_RULES.campaignMax)return {error:"campaign_cap"};
    data.campaigns.push(newCampaign(input,clock()));save();return {ok:true};
  }
  function state(code,active){
    const c=data.campaigns.find(x=>x.code===normalizeCode(code));
    if(!c||typeof active!=="boolean")return {error:"invalid"};
    if(active&&["expired","exhausted","invalid"].includes(campaignStatus(c,clock())))return {error:"unavailable"};
    c.active=active;save();return {ok:true};
  }
  function redeem(value){
    const code=normalizeCode(value);if(!code)return {error:"invalid"};
    const receipt=data.receipts.find(r=>r.code===code);if(receipt)return {ok:true,duplicate:true,reward:receipt.reward};
    const c=data.campaigns.find(x=>x.code===code);
    if(campaignStatus(c,clock())!=="active")return {error:"unavailable"};
    if(report().issued+c.reward>PROMO_RULES.accountMax)return {error:"account_cap"};
    c.used++;data.receipts.push({code,reward:c.reward});save();return {ok:true,reward:c.reward};
  }
  return {report,create,state,redeem};
}
