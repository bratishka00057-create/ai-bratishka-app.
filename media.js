// Private generated-result archive. No inbound client file upload or public URLs.
export const MEDIA_RULES=Object.freeze({totalBytes:5_000_000_000,userBytes:100_000_000,userItems:50,maxBytes:24_000_000,retentionMs:30*86400_000});
export const mediaType=(media,type)=>media==="photo"?["image/jpeg","image/png","image/webp"].includes(type):media==="video"&&["video/mp4","video/webm","video/quicktime"].includes(type);
const key=id=>"cloud:"+id;
const index=m=>"cloud-user:"+m.uid+":"+m.id;
const expiry=m=>"cloud-expiry:"+String(m.expires).padStart(15,"0")+":"+m.id;
const countsKey=uid=>"cloud-count:"+uid;
const stats=async(tx,uid)=>await tx.get(countsKey(uid))||{bytes:0,items:0};
const save=async(tx,m)=>{await tx.put(key(m.id),m);await tx.put(index(m),m);await tx.put(expiry(m),m);};
const validUid=v=>/^\d{1,20}$/.test(String(v));
const validId=v=>/^[A-Za-z0-9-]{16,80}$/.test(String(v));
export const objectKey=m=>"results/"+m.uid+"/"+m.id;
export const publicMedia=m=>({id:m.id,media:m.media,bytes:m.bytes,type:m.type,created:m.created,expires:m.expires,favorite:!!m.favorite});
export async function mediaCommand(tx,cmd,a,now){
  if(cmd==="media:list"){
    if(!validUid(a.uid))throw Error("uid");
    const rows=await tx.list({prefix:"cloud-user:"+a.uid+":",limit:MEDIA_RULES.userItems});
    const items=[...rows.values()].filter(m=>m.state==="ready"&&m.expires>now).sort((a,b)=>b.created-a.created);
    return {items:items.map(publicMedia),used:await stats(tx,a.uid),limits:{bytes:MEDIA_RULES.userBytes,items:MEDIA_RULES.userItems,retentionDays:30}};
  }
  if(cmd==="media:expired"){
    const rows=await tx.list({prefix:"cloud-expiry:",limit:2});
    return [...rows.values()].filter(m=>m.expires<=now);
  }
  if(!validId(a.id))throw Error("media id");
  let m=await tx.get(key(a.id));
  if(m&&a.uid!==m.uid)return null;
  if(cmd==="media:get")return m||null;
  if(cmd==="media:reserve"){
    if(m)return m;
    const j=await tx.get("job:"+a.id);
    if(!j||!validUid(a.uid)||j.uid!==a.uid||!["running","uncertain","succeeded"].includes(j.status)||!mediaType(j.media,a.type))return null;
    const bytes=Number(a.bytes);
    if(!Number.isSafeInteger(bytes)||bytes<1||bytes>MEDIA_RULES.maxBytes)return {state:"limited"};
    const u=await stats(tx,a.uid),global=Number(await tx.get("cloud-total")||0);
    if(global+bytes>MEDIA_RULES.totalBytes||u.bytes+bytes>MEDIA_RULES.userBytes||u.items>=MEDIA_RULES.userItems)return {state:"limited"};
    m={id:j.id,uid:j.uid,media:j.media,type:a.type,bytes,created:now,expires:now+MEDIA_RULES.retentionMs,state:"writing",favorite:false};
    await tx.put("cloud-total",global+bytes);await tx.put(countsKey(a.uid),{bytes:u.bytes+bytes,items:u.items+1});await save(tx,m);return m;
  }
  if(!m)return null;
  if(cmd==="media:ready"){
    if(m.state==="writing"&&m.expires>now){m.state="ready";await save(tx,m);}
    return m;
  }
  if(cmd==="media:favorite"){
    if(m.state!=="ready"||m.expires<=now||typeof a.favorite!=="boolean")return null;
    m.favorite=a.favorite;await save(tx,m);return publicMedia(m);
  }
  if(cmd==="media:deleteBegin"){
    // User deletion only for finished objects. Expiry cleanup can also resolve stranded reservations.
    if(a.expired===true&&m.expires>now)return null;
    if(m.state==="deleted")return m;
    if(m.state==="writing"&&!(a.expired===true&&m.expires+60_000<=now))return null;
    if(!["ready","writing","deleting"].includes(m.state))return null;
    m.state="deleting";await save(tx,m);return m;
  }
  if(cmd==="media:deleteFinish"){
    if(m.state==="deleted")return m;
    if(m.state!=="deleting")return null;
    const u=await stats(tx,m.uid),global=Number(await tx.get("cloud-total")||0);
    await tx.put("cloud-total",Math.max(0,global-m.bytes));await tx.put(countsKey(m.uid),{bytes:Math.max(0,u.bytes-m.bytes),items:Math.max(0,u.items-1)});
    await tx.delete(index(m));await tx.delete(expiry(m));
    // Keep an idempotency tombstone; never resurrect a removed archive via provider fallback.
    const tomb={id:m.id,uid:m.uid,state:"deleted",deleted:now};await tx.put(key(m.id),tomb);return tomb;
  }
  throw Error("media command");
}
export function archiveEnabled(env){return env.PREVIEW_MODE!=="1"&&env.MEDIA_STORAGE_ENABLED==="1"&&!!env.MEDIA_STORE;}
export async function boundedBody(response,type){
  const n=Number(response.headers.get("content-length")||0);
  if(n>MEDIA_RULES.maxBytes){await response.body?.cancel();return null;}
  if(!response.body)return null;
  const reader=response.body.getReader(),chunks=[];let total=0;
  try{
    while(true){const {done,value}=await reader.read();if(done)break;
      total+=value.byteLength;if(total>MEDIA_RULES.maxBytes){await reader.cancel();return null;}chunks.push(value);
    }
  }finally{reader.releaseLock();}
  if(!total)return null;
  const out=new Uint8Array(total);let n0=0;for(const c of chunks){out.set(c,n0);n0+=c.byteLength;}
  const at=(i,t)=>[...t].every((c,k)=>out[i+k]===c.charCodeAt(0));
  const ok=type==="image/png"?out[0]===137&&at(1,"PNG")&&out[4]===13&&out[5]===10:type==="image/jpeg"?out[0]===255&&out[1]===216&&out[2]===255:type==="image/webp"?at(0,"RIFF")&&at(8,"WEBP"):type==="video/webm"?out[0]===26&&out[1]===69&&out[2]===223&&out[3]===163:at(4,"ftyp");
  return ok?out:null;
}
export async function archiveResult(env,ledger,j,response){
  const args={id:j.id,uid:j.uid};
  let m=await ledger("media:get",args);
  if(m&&["ready","deleted","deleting"].includes(m.state)){await response.body?.cancel();return m.state==="ready"&&m.expires>Date.now()?"ready":"removed";}
  const type=String(response.headers.get("content-type")||"").split(";")[0].trim().toLowerCase();
  if(!mediaType(j.media,type)){await response.body?.cancel();return "unsupported";}
  const body=await boundedBody(response,type);
  if(!body)return "unsupported";
  m=await ledger("media:reserve",{...args,bytes:body.byteLength,type});
  if(!m||m.state==="limited")return "limited";
  if(m.state==="ready")return "ready";
  if(m.state!=="writing"||m.expires<=Date.now()+60_000)return "removed";
  if(m.bytes!==body.byteLength||m.type!==type)throw Error("archive metadata mismatch");
  const path=objectKey(m);
  let stored=await env.MEDIA_STORE.head(path);
  if(!stored)stored=await env.MEDIA_STORE.put(path,body,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:type,cacheControl:"private, no-store"},storageClass:"Standard"});
  if(!stored)stored=await env.MEDIA_STORE.head(path);
  if(!stored||stored.size!==m.bytes||stored.httpMetadata?.contentType!==m.type)throw Error("archive commit not confirmed");
  const ready=await ledger("media:ready",args);
  if(ready?.state!=="ready")throw Error("archive index not confirmed");
  return "ready";
}
export async function deleteArchived(env,ledger,args){
  const m=await ledger("media:deleteBegin",args);
  if(!m)return false;
  if(m.state==="deleted")return true;
  await env.MEDIA_STORE.delete(objectKey(m));
  const done=await ledger("media:deleteFinish",{id:m.id,uid:m.uid});
  return done?.state==="deleted";
}
