import {boundedForm,boundedJson,secretMatches} from "./security.js";
const ROOT="https://business.glasna.ru/v1", KEY="glasna:trial:camry:edit:v2";
const CAP=32, ID="ai-bratishka-camry-edit-20261230-v2";
const FILES=Object.freeze({
 "IMG_4871.jpeg":"75b6956770f017f676f1e90fd7976cf7b49d7d232eab5a85ba446deaec72d9be",
 "IMG_4873.jpeg":"d60b7db8b7aed68c8e1533f4b10fde301f6ecbb55bff5c7247cb0beaeb5d8f81",
 "IMG_4880.jpeg":"8f26259936a046bf881d8be8df9ef76ae482e39ab8ba7890ce44f5cc46cc5b49",
 "reference-edit.mp4":"7b5063cd474f0b553501594f571b5f2bf65ceb59892be3d9bec2204b377eb84d"
});
const INPUT={model:"gemini-omni-1.2",video_mode:"edit",resolution:"720p",prompt:"Edit @video_1, not a new video. Replace ONLY the old white UAZ ambulance appearing in the smoke with the exact black Toyota Camry shown in @image_1, @image_2, @image_3. Maintain the same original timing, smoke density and occlusion, sparks, nighttime parking lot, tire marks, streetlights, camera motion, frontal orientation, scale and position. At the start the dense smoke completely obscures the car, then its front headlights become visible, and the Camry is revealed front-on in the same position as the original vehicle. Keep everything else unchanged; no sunset, no side-angle reveal, no additional motion, no scene cuts, no new text, no music or speech. Preserve the Camry's black body, recognizable grille, headlight shape, proportions and wheels. Output the same six-second duration as the input."};
const ready=e=>e?.PREVIEW_MODE==="1"&&e?.GENERATION_ENABLED==="0"&&Boolean(e?.GLASNA_API_KEY)&&typeof e?.GLASNA_TEST_TOKEN==="string"&&/^[a-f0-9]{48}$/.test(e.GLASNA_TEST_TOKEN);
const statusId=s=>typeof s==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(s)?s:null;
const amount=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0&&n<=100000?Math.round(n*100)/100:null;
function result(d){
  const status=["queued","processing","completed","failed","cancelled","expired"].includes(d?.status)?d.status:"uncertain";
  let url=null;
  if(status==="completed"&&typeof d?.data?.[0]?.url==="string"&&d.data[0].url.length<=4096){
    try{const u=new URL(d.data[0].url);if(u.protocol==="https:"&&!u.username&&!u.password)url=u.href;}catch{}
  }
  return {status,id:statusId(d?.id),reservedRub:amount(d?.reserved_rub),costRub:amount(d?.cost_rub),url};
}
export async function glasnaTrialCommand(tx,cmd,a,now,env){
  if(!ready(env))return {ok:false};
  const old=await tx.get(KEY);
  if(cmd==="glasna:trial:claim"){
    if(old)return {ok:false};
    if(amount(a.quote)===null||a.quote>CAP)return {ok:false};
    await tx.put(KEY,{status:"submitting",quote:a.quote,startedAt:now});return {ok:true};
  }
  if(cmd==="glasna:trial:finish"){
    if(!old||old.status!=="submitting")return {ok:false};
    const r=result(a.result);if(!r.id)r.status="uncertain";
    await tx.put(KEY,{...old,...r});return {ok:true};
  }
  if(cmd==="glasna:trial:read"){
    if(!old)return {ok:true,job:null};
    const poll=Boolean(old.id&&["queued","processing","uncertain"].includes(old.status)&&(!old.polledAt||now-old.polledAt>=6000));
    if(poll)await tx.put(KEY,{...old,polledAt:now});
    return {ok:true,job:old,poll};
  }
  if(cmd==="glasna:trial:poll"){
    if(!old?.id||!["queued","processing","uncertain"].includes(old.status))return {ok:false};
    const r=result(a.result);
    if(r.id!==old.id||r.status==="uncertain")return {ok:false};
    const job={...old,...r,reservedRub:r.reservedRub??old.reservedRub};
    await tx.put(KEY,job);return {ok:true,job};
  }
  return {ok:false};
}
async function provider(path,env,init={},timeout=180000){
  const r=await fetch(ROOT+path,{...init,headers:{Authorization:"Bearer "+env.GLASNA_API_KEY,Accept:"application/json",...init.headers},redirect:"manual",signal:AbortSignal.timeout(timeout)});
  if(!r.ok){try{await r.body?.cancel();}catch{}throw Error("upstream_"+r.status);}
  return boundedJson(r,65536);
}
async function quote(){
  const r=await fetch(ROOT+"/estimate",{method:"POST",headers:{"Content-Type":"application/json",Accept:"application/json"},body:JSON.stringify({model:INPUT.model,kind:"video",duration:6,input_seconds:6,resolution:"720p",video_mode:"edit"}),redirect:"manual",signal:AbortSignal.timeout(8000)});
  if(!r.ok)throw Error("quote");
  return amount((await boundedJson(r,32768)).estimated_cost_rub);
}
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,"0")).join("");
function b64(b){let s="";for(let i=0;i<b.length;i+=0x4000)s+=String.fromCharCode(...b.subarray(i,i+0x4000));return btoa(s);}
export async function validatedPayload(request){
  const form=await boundedForm(request,10*1024*1024), images=[], videos=[];
  if([...form.keys()].length!==4)return null;
  for(const [name,hash] of Object.entries(FILES)){
    const f=form.get(name),type=name.endsWith(".mp4")?"video/mp4":"image/jpeg";
    if(!f||typeof f.arrayBuffer!=="function"||f.type!==type)return null;
    const b=new Uint8Array(await f.arrayBuffer());
    if(hex(await crypto.subtle.digest("SHA-256",b))!==hash)return null;
    (type==="video/mp4"?videos:images).push("data:"+type+";base64,"+b64(b));
  }
  return {...INPUT,images,videos};
}
export async function glasnaTrial(request,env,ledger){
  const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  if(!ready(env)||!env.LEDGER)return reply({status:"disabled"},404);
  if(!secretMatches(request.headers.get("X-Test-Access"),env.GLASNA_TEST_TOKEN))return reply({status:"forbidden"},403);
  if(request.method==="GET"){
    const state=await ledger(env,"glasna:trial:read");
    if(!state.ok)return reply({status:"unavailable"},503);
    if(!state.job)return reply({status:"ready",capRub:CAP,trial:"camry-edit-v2"});
    if(!state.poll)return reply(state.job);
    try{
      const data=await provider("/videos/generations/"+state.job.id,env,{},12000);
      const saved=await ledger(env,"glasna:trial:poll",{result:data});
      return reply(saved.job??state.job);
    }catch{return reply({...state.job,pollError:true});}
  }
  if(request.method!=="POST")return reply({status:"method"},405);
  const old=await ledger(env,"glasna:trial:read");if(!old.ok||old.job)return reply({status:"already_used"},409);
  const payload=await validatedPayload(request);
  if(!payload)return reply({status:"wrong_files"},400);
  let cost;try{cost=await quote();}catch{return reply({status:"quote_failed"},503);}
  if(cost===null||cost>CAP)return reply({status:"price_limit",quote:cost},409);
  const claim=await ledger(env,"glasna:trial:claim",{quote:cost});
  if(!claim.ok)return reply({status:"already_used"},409);
  let data;
  try{
    data=await provider("/videos/generations",env,{method:"POST",headers:{"Content-Type":"application/json","Idempotency-Key":ID},body:JSON.stringify(payload)});
  }catch{
    await ledger(env,"glasna:trial:finish",{result:{status:"uncertain"}});
    return reply({status:"uncertain",message:"Check provider requests; no retry."},503);
  }
  const saved=await ledger(env,"glasna:trial:finish",{result:data});
  return reply(saved.ok?{...result(data),quote:cost}:{status:"uncertain"});
}
