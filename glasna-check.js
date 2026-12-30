import {boundedJson} from "./security.js";
const ROOT="https://business.glasna.ru/v1", KEY="glasna:check:last:v1", RESULT="glasna:check:result:v1", COOLDOWN=300000;
const ready=env=>env?.PREVIEW_MODE==="1"&&env?.GENERATION_ENABLED==="0"&&!!env.GLASNA_API_KEY;
const code=n=>Number.isInteger(n)&&n>=100&&n<=599?n:null;
const quote=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=10000?Math.round(n*100)/100:null;
function clean(r){
  if(!r||!["connected","provider_unavailable"].includes(r.status))return null;
  return {status:r.status,httpStatus:code(r.httpStatus),estimateHttpStatus:code(r.estimateHttpStatus),estimateRub:quote(r.estimateRub)};
}
export async function glasnaCommand(tx,cmd,a,now,env){
  if(!ready(env))return {ok:false};
  const last=await tx.get(KEY);
  if(cmd==="glasna:check:finish"){
    const value=clean(a.result);
    if(!value||!Number.isFinite(last)||last!==a.attempt)return {ok:false};
    await tx.put(RESULT,{...value,checkedAt:now});return {ok:true};
  }
  if(cmd!=="glasna:check")return {ok:false};
  if(Number.isFinite(last)&&now-last<COOLDOWN)return {ok:false,result:await tx.get(RESULT)||null,retryAfter:Math.ceil((COOLDOWN-(now-last))/1000)};
  await tx.put(KEY,now);return {ok:true,attempt:now};
}
export async function readGlasna(env){
  if(!ready(env))throw Error("preview disabled");
  let httpStatus=null;
  try{
    const r=await fetch(ROOT+"/balance",{method:"GET",headers:{Authorization:"Bearer "+env.GLASNA_API_KEY,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)});
    httpStatus=r.status;
    const valid=r.ok&&/^application\/json(?:\s*;|$)/i.test(r.headers.get("content-type")||"");
    try{await r.body?.cancel();}catch{}
    if(!valid)return clean({status:"provider_unavailable",httpStatus});
  }catch{return clean({status:"provider_unavailable",httpStatus});}
  // Only the documented FREE estimate endpoint. No user media, prompt or
  // generation endpoint; public quote does not need or receive the secret.
  let estimateHttpStatus=null,estimateRub=null;
  try{
    const r=await fetch(ROOT+"/estimate",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({model:"wan-3.0",kind:"video",duration:5,input_seconds:12,aspect_ratio:"9:16",resolution:"720p"}),redirect:"manual",signal:AbortSignal.timeout(8000)});
    estimateHttpStatus=r.status;
    if(r.ok){const d=await boundedJson(r,32768);estimateRub=quote(d.estimated_cost_rub);}
    else try{await r.body?.cancel();}catch{}
  }catch{}
  return clean({status:"connected",httpStatus,estimateHttpStatus,estimateRub});
}
export async function glasnaStatus(request,env,ledger){
  const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  if(env.PREVIEW_MODE!=="1"||env.GENERATION_ENABLED!=="0")return reply({error:"Not found"},404);
  if(request.method!=="GET")return reply({error:"Method not allowed"},405);
  const base={preview:true,generationEnabled:false,kind:"connectivity_and_free_estimate",version:"glasna-check-v1",scenario:{model:"wan-3.0",outputSeconds:5,inputSeconds:12,resolution:"720p",aspectRatio:"9:16"}};
  if(!ready(env)||!env.LEDGER)return reply({...base,status:"key_or_ledger_missing"},503);
  const claim=await ledger(env,"glasna:check");
  if(!claim?.ok){
    if(claim?.result)return reply({...base,...claim.result,cached:true,retryAfter:claim.retryAfter},claim.result.status==="connected"?200:503);
    return reply({...base,status:"cooldown",retryAfter:claim?.retryAfter??300},429);
  }
  const result=await readGlasna(env);
  const recorded=await ledger(env,"glasna:check:finish",{attempt:claim.attempt,result});
  return reply({...base,...result,checkedAt:Date.now(),cached:false,retryAfter:recorded?.ok?300:null},result.status==="connected"?200:503);
}
