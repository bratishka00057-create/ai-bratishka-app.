import {boundedJson} from "./security.js";
import {ROUTER_BASE} from "./routerapi.js";
// Fixed, read-only catalogue candidates. Listing a model is not a successful generation.
export const VIDEO_CANDIDATES=Object.freeze([
  "alibaba/wan-3.0","bytedance/seedance-2.5","bytedance/seedance-2.0-mini",
  "kwaivgi/kling-v4.0","x-ai/grok-imagine-video-1.5","google/gemini-omni-1.2-flash"
]);
const WAN_TAGS=["alibaba","nexus-alibaba"];
const COOLDOWN=300000, KEY="routerapi:video-check:last:v1", RESULT="routerapi:video-check:result:v1";
const statusCode=n=>Number.isInteger(n)&&n>=100&&n<=599?n:null;
const ready=env=>env?.PREVIEW_MODE==="1"&&env?.GENERATION_ENABLED==="0"&&!!env.ROUTERAPI_API_KEY;
const clean=r=>{
  if(!r||!["catalog_read","catalog_error","unexpected_response"].includes(r.status))return null;
  return {status:r.status,httpStatus:statusCode(r.httpStatus),models:VIDEO_CANDIDATES.map(id=>({id,listed:r.status==="catalog_read"?r.models?.some(m=>m.id===id&&m.listed===true)??false:null})),
    wan:{httpStatus:statusCode(r.wan?.httpStatus),status:["listed","not_listed","unavailable","unexpected_response","not_checked"].includes(r.wan?.status)?r.wan.status:"not_checked",tags:WAN_TAGS.filter(tag=>Array.isArray(r.wan?.tags)&&r.wan.tags.includes(tag))}};
};
export async function videoCheckCommand(tx,cmd,a,now,env){
  if(!ready(env))return {ok:false};
  const last=await tx.get(KEY);
  if(cmd==="routerapi:video-check:finish"){
    const value=clean(a.result);
    if(!value||!Number.isFinite(last)||last!==a.attempt)return {ok:false};
    await tx.put(RESULT,{...value,checkedAt:now});return {ok:true};
  }
  if(cmd!=="routerapi:video-check")return {ok:false};
  if(Number.isFinite(last)&&now-last<COOLDOWN)return {ok:false,result:await tx.get(RESULT)||null,retryAfter:Math.ceil((COOLDOWN-(now-last))/1000)};
  await tx.put(KEY,now);return {ok:true,attempt:now};
}
async function readOnly(url,env,max){
  try{
    const r=await fetch(url,{method:"GET",headers:{Authorization:"Bearer "+env.ROUTERAPI_API_KEY,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)});
    if(!r.ok){try{await r.body?.cancel();}catch{}return {httpStatus:r.status};}
    try{return {httpStatus:r.status,data:await boundedJson(r,max)};}catch{return {httpStatus:r.status,invalid:true};}
  }catch{return {httpStatus:null};}
}
export async function readVideoCatalog(env){
  if(!ready(env))throw Error("preview disabled");
  const base=await readOnly(ROUTER_BASE+"/models",env,2*1024*1024);
  if(!Array.isArray(base.data?.data))return clean({status:base.invalid||base.data?"unexpected_response":"catalog_error",httpStatus:base.httpStatus});
  const found=new Set(base.data.data.filter(m=>typeof m?.id==="string").map(m=>m.id));
  const models=VIDEO_CANDIDATES.map(id=>({id,listed:found.has(id)}));
  let wan={status:"not_listed"};
  if(found.has(VIDEO_CANDIDATES[0])){
    // Documented authenticated model-variants route; no request parameters from the caller.
    const result=await readOnly(ROUTER_BASE+"/models/alibaba/wan-3.0/endpoints",env,128*1024);
    wan={httpStatus:result.httpStatus,status:"unavailable",tags:[]};
    if(result.data){
      if(result.data.model_id===VIDEO_CANDIDATES[0]&&Array.isArray(result.data.variants)){
        wan.tags=WAN_TAGS.filter(tag=>result.data.variants.some(v=>v?.tag===tag));
        wan.status=wan.tags.length?"listed":"not_listed";
      }else wan.status="unexpected_response";
    }else if(result.invalid)wan.status="unexpected_response";
  }
  return clean({status:"catalog_read",httpStatus:base.httpStatus,models,wan});
}
export async function videoCatalogStatus(request,env,ledger){
  const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  if(env.PREVIEW_MODE!=="1"||env.GENERATION_ENABLED!=="0")return reply({error:"Not found"},404);
  if(request.method!=="GET")return reply({error:"Method not allowed"},405);
  const base={preview:true,generationEnabled:false,kind:"catalog_only",version:"routerapi-video-check-v1"};
  if(!ready(env)||!env.LEDGER)return reply({...base,status:"unavailable"},503);
  const claim=await ledger(env,"routerapi:video-check");
  if(!claim?.ok){
    if(claim?.result)return reply({...base,...claim.result,cached:true,retryAfter:claim.retryAfter},claim.result.status==="catalog_read"?200:503);
    return reply({...base,status:"cooldown",retryAfter:claim?.retryAfter??300},429);
  }
  const result=await readVideoCatalog(env);
  const recorded=await ledger(env,"routerapi:video-check:finish",{attempt:claim.attempt,result});
  return reply({...base,...result,checkedAt:Date.now(),cached:false,retryAfter:recorded?.ok?300:null},result.status==="catalog_read"?200:503);
}
