import {backupStatus} from "./backup.js";
// Conservative allocation guard; these are configured upper estimates, not provider invoices.
const TOTAL="budget:v1:total",PAUSE="budget:v1:pause",ALERT="budget:v1:alert";
const dailyKey=day=>"budget:v1:day:"+day;
const number=(env,key,min=0)=>{
  const raw=env?.[key];
  if(typeof raw!=="string"||!/^\d{1,12}$/.test(raw))return null;
  const n=Number(raw);return Number.isSafeInteger(n)&&n>=min?n:null;
};
const epoch=env=>typeof env?.BUDGET_RESUME_TOKEN==="string"&&/^[A-Za-z0-9_-]{1,64}$/.test(env.BUDGET_RESUME_TOKEN)?env.BUDGET_RESUME_TOKEN:null;
export function budgetConfig(env){
  const total=number(env,"BUDGET_TOTAL_KOPEKS"),daily=number(env,"BUDGET_DAILY_KOPEKS");
  const costs={30:number(env,"BUDGET_PHOTO_1K_KOPEKS",1),36:number(env,"BUDGET_PHOTO_2K_KOPEKS",1),45:number(env,"BUDGET_PHOTO_4K_KOPEKS",1),170:number(env,"BUDGET_VIDEO_KOPEKS",1)};
  const valid=env?.BUDGET_GUARD_ENABLED==="1"&&total!==null&&daily!==null&&daily<=total&&Object.values(costs).every(v=>v!==null)&&epoch(env)!==null;
  return {valid,total,daily,costs};
}
const used=async(tx,key)=>{const v=await tx.get(key);if(v===undefined)return 0;if(!Number.isSafeInteger(v)||v<0)throw Error("budget counter");return v;};
export async function budgetStatus(tx,env,day){
  const cfg=budgetConfig(env),total=await used(tx,TOTAL),daily=await used(tx,dailyKey(day)),pause=await tx.get(PAUSE);
  const paused=!!pause&&(!epoch(env)||pause.epoch===epoch(env));
  const min=cfg.valid?Math.min(...Object.values(cfg.costs)):null;
  const room=cfg.valid&&total+min<=cfg.total&&daily+min<=cfg.daily;
  return {configured:cfg.valid,canAdmit:room&&!paused,totalLimit:cfg.valid?cfg.total:null,dailyLimit:cfg.valid?cfg.daily:null,totalAllocated:total,dailyAllocated:daily,paused,pauseReason:paused?pause.reason:null,pauseSince:paused?pause.ts:null};
}
export function budgetClosed(b){return !b.configured||b.paused||b.totalLimit===0||b.dailyLimit===0;}
export async function allocateBudget(tx,env,day,media,price){
  const b=await budgetStatus(tx,env,day),c=budgetConfig(env);
  if(!b.configured)return {ok:false,reason:"budget_config"};
  if(b.paused)return {ok:false,reason:"budget_pause"};
  const amount=c.costs[price];
  if(!amount||((media==="video")!==(price===170)))return {ok:false,reason:"budget_config"};
  if(b.totalAllocated+amount>b.totalLimit||b.dailyAllocated+amount>b.dailyLimit)return {ok:false,reason:"budget_cap"};
  await tx.put(TOTAL,b.totalAllocated+amount);await tx.put(dailyKey(day),b.dailyAllocated+amount);
  return {ok:true,amount,day};
}
export async function latchBudget(tx,env,reason,now){
  if(!["provider_funds","provider_auth","submission_unknown"].includes(reason))throw Error("pause reason");
  const old=await tx.get(PAUSE),e=epoch(env);
  if(old&&old.epoch===e)return {ok:true};
  await tx.put(PAUSE,{epoch:e,reason,ts:now});return {ok:true};
}
export async function claimAlert(tx,env,day,now,queue,completed){
  if(env?.PREVIEW_MODE==="1"||env?.GENERATION_ENABLED!=="1"||env?.ADMIN_ALERTS_ENABLED!=="1"||!env.BOT_TOKEN||!/^\d{1,20}$/.test(String(env.ADMIN_ID||"")))return null;
  const b=await budgetStatus(tx,env,day),codes=[];
  if(!b.configured)codes.push("config");
  if(b.paused)codes.push(b.pauseReason||"paused");
  if(b.configured){
    const min=Math.min(...Object.values(budgetConfig(env).costs));
    if(b.totalLimit-b.totalAllocated<min||b.dailyLimit-b.dailyAllocated<min)codes.push("limit");
    else if(b.totalAllocated>=b.totalLimit*.8||b.dailyAllocated>=b.dailyLimit*.8)codes.push("near_limit");
  }
  if(!env.CYHUB_API_KEY)codes.push("provider_config");
  if(queue.uncertain>0)codes.push("uncertain");
  if(Object.values(queue).reduce((a,v)=>a+v,0)>=80)codes.push("backlog");
  if(completed===false)codes.push("scheduler_error");
  if(env.BACKUP_ENABLED==="1"){
    const backup=await backupStatus(tx,env);
    if(!backup.configured)codes.push("backup_config");
    else if(backup.lastError)codes.push("backup_error");
    else if((!backup.lastSuccess&&!backup.inProgress)||(backup.lastSuccess&&now-backup.lastSuccess>36*60*60_000)||(backup.inProgress&&backup.lastAttempt&&now-backup.lastAttempt>15*60_000))codes.push("backup_stale");
  }
  const old=await tx.get(ALERT)||{},signature=codes.join(",");
  // One attempted notification per 30 minutes. Unchanged issues repeat at most every 6 hours.
  if(!codes.length){if(old.signature)await tx.put(ALERT,{...old,signature:""});return null;}
  if(old.attemptedAt&&(now-old.attemptedAt<30*60_000||(old.signature===signature&&now-old.attemptedAt<6*60*60_000)))return null;
  const attempt=String(now);await tx.put(ALERT,{signature,attempt,attemptedAt:now,delivered:null});
  return {attempt,codes,budget:b,uncertain:queue.uncertain,pending:Object.values(queue).reduce((a,v)=>a+v,0)};
}
export async function finishAlert(tx,attempt,delivered){
  const old=await tx.get(ALERT);if(old?.attempt!==attempt)return false;
  await tx.put(ALERT,{...old,delivered:delivered===true});return true;
}
export async function alertStatus(tx){
  const old=await tx.get(ALERT);
  return old?{attemptedAt:old.attemptedAt,delivered:old.delivered}:null;
}
