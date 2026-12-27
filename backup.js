// Private ledger backups: no plaintext exports or live restore endpoints.
// A backup is a consistent transaction of JSON KV values, not a media-file archive.
export const BACKUP_RULES=Object.freeze({maxKeys:10_000,maxBytes:8*1024*1024,page:64,retryMs:15*60_000});
const STATUS="backup:v1:status";
export const RECOVERY_FLAG="backup:v1:isolated-restore";
const encoder=new TextEncoder(),decoder=new TextDecoder("utf-8",{fatal:true});
const format="bratishka-ledger-v1";
const dayPattern=/^\d{4}-\d{2}-\d{2}$/;
const safeLabel=s=>typeof s==="string"&&/^[a-zA-Z0-9_-]{1,48}$/.test(s);
const validDay=d=>typeof d==="string"&&dayPattern.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d+"T00:00:00Z").toISOString().slice(0,10)===d;
const hex=b=>Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,"0")).join("");
const hash=async b=>hex(await crypto.subtle.digest("SHA-256",b));
const secretValid=s=>typeof s==="string"&&/^[0-9a-f]{64}$/i.test(s);
function backupConfig(env){
  return !!env?.BACKUP_STORE&&safeLabel(env.BACKUP_SCOPE)&&safeLabel(env.BACKUP_KEY_ID)&&secretValid(env.BACKUP_KEY);
}
function enabled(env){return env?.PREVIEW_MODE!=="1"&&env?.RECOVERY_MODE!=="1"&&env?.BACKUP_ENABLED==="1";}
const recoveryAllowed=env=>env?.PREVIEW_MODE==="1"&&env?.RECOVERY_MODE==="1"&&env?.BACKUP_RESTORE_ENABLED==="1"&&env?.GENERATION_ENABLED==="0"&&!env.BOT_TOKEN&&!env.CYHUB_API_KEY&&!env.MEDIA_STORE&&!env.LIMITS&&backupConfig(env);
function backupPath(env,day){
  if(!backupConfig(env)||!validDay(day))throw Error("config");
  return "ledger-backups/v1/"+env.BACKUP_SCOPE+"/"+env.BACKUP_KEY_ID+"/"+day+".abk";
}
const keyFor=env=>crypto.subtle.importKey("raw",Uint8Array.from(env.BACKUP_KEY.match(/../g),s=>parseInt(s,16)),{name:"AES-GCM"},false,["encrypt","decrypt"]);
function assertJson(x,depth=0){
  if(depth>32)throw Error("unsupported");
  if(x===null||typeof x==="string"||typeof x==="boolean"||typeof x==="number"&&Number.isFinite(x))return;
  if(Array.isArray(x)){for(const v of x)assertJson(v,depth+1);return;}
  if(x&&Object.getPrototypeOf(x)===Object.prototype){for(const v of Object.values(x))assertJson(v,depth+1);return;}
  throw Error("unsupported");
}
const excluded=k=>k===STATUS||k===RECOVERY_FLAG;
function checkEntry(k,v){
  if(typeof k!=="string"||!k||encoder.encode(k).length>2048||excluded(k)||k==="__proto__")throw Error("unsupported");
  assertJson(v);
}
async function captureEntries(tx){
  const entries=[];let cursor,bytes=0;
  while(true){
    const rows=await tx.list({limit:BACKUP_RULES.page,...(cursor===undefined?{}:{startAfter:cursor}),noCache:true});
    if(!rows.size)break;
    for(const [k,v] of rows){
      cursor=k;
      if(excluded(k))continue;
      checkEntry(k,v);
      bytes+=encoder.encode(JSON.stringify([k,v])).length+1;
      if(entries.length>=BACKUP_RULES.maxKeys||bytes>BACKUP_RULES.maxBytes-1024)throw Error("capacity");
      entries.push([k,v]);
    }
    if(rows.size<BACKUP_RULES.page)break;
  }
  return entries;
}
function validateSnapshot(s,scope,day){
  if(!s||s.format!==format||s.scope!==scope||s.day!==day||!Number.isSafeInteger(s.capturedAt)||s.capturedAt<1||new Date(s.capturedAt).toISOString().slice(0,10)!==day||!Array.isArray(s.entries)||s.entries.length>BACKUP_RULES.maxKeys)throw Error("invalid");
  const seen=new Set();
  for(const entry of s.entries){
    if(!Array.isArray(entry)||entry.length!==2)throw Error("invalid");
    const [k,v]=entry;checkEntry(k,v);if(seen.has(k))throw Error("invalid");seen.add(k);
  }
  return s;
}
async function encodeSnapshot(env,path,s){
  const plain=encoder.encode(JSON.stringify(s));
  if(plain.length>BACKUP_RULES.maxBytes)throw Error("capacity");
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const cipher=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:encoder.encode(format+":"+path)},await keyFor(env),plain));
  const out=new Uint8Array(12+cipher.length);out.set(iv);out.set(cipher,12);return out;
}
async function readSnapshot(env,path,day){
  const obj=await env.BACKUP_STORE.get(path);
  if(!obj)throw Error("missing");
  if(!Number.isSafeInteger(obj.size)||obj.size<28||obj.size>BACKUP_RULES.maxBytes+28)throw Error("capacity");
  const raw=new Uint8Array(await obj.arrayBuffer());
  if(raw.length!==obj.size)throw Error("invalid");
  let s;
  try{
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:raw.slice(0,12),additionalData:encoder.encode(format+":"+path)},await keyFor(env),raw.slice(12));
    s=validateSnapshot(JSON.parse(decoder.decode(plain)),env.BACKUP_SCOPE,day);
  }catch{throw Error("invalid");}
  return {snapshot:s,bytes:raw.length,digest:await hash(encoder.encode(JSON.stringify(s.entries)))};
}
export async function backupStatus(storage,env){
  const s=await storage.get(STATUS)||{};
  return {enabled:enabled(env),configured:enabled(env)&&backupConfig(env),lastAttempt:s.lastAttempt??null,lastSuccess:s.lastSuccess??null,lastError:s.lastError??null,inProgress:s.inProgress===true,keys:s.keys??null,bytes:s.bytes??null};
}
export async function runBackup(storage,env,now=Date.now()){
  if(!enabled(env))return {ok:false,reason:"disabled"};
  if(!backupConfig(env))return {ok:false,reason:"config"};
  const day=new Date(now).toISOString().slice(0,10),path=backupPath(env,day);
  const attempt=crypto.randomUUID();
  const claimed=await storage.transaction(async tx=>{
    const s=await tx.get(STATUS)||{};
    if(s.successDay===day&&s.successKey===env.BACKUP_KEY_ID&&s.successScope===env.BACKUP_SCOPE)return false;
    if(s.lastAttempt&&now-s.lastAttempt<BACKUP_RULES.retryMs)return false;
    await tx.put(STATUS,{...s,lastAttempt:now,attempt,inProgress:true});return true;
  });
  if(!claimed)return {ok:false,reason:"recent"};
  let checked;
  try{
    const existing=await env.BACKUP_STORE.head(path);
    if(!existing){
      const entries=await storage.transaction(captureEntries);
      const s={format,scope:env.BACKUP_SCOPE,day,capturedAt:now,entries};
      const data=await encodeSnapshot(env,path,s);
      // Immutable per-day object. Conditional put prevents accidental overwrite.
      await env.BACKUP_STORE.put(path,data,{onlyIf:{etagDoesNotMatch:"*"},httpMetadata:{contentType:"application/octet-stream",cacheControl:"private, no-store"}});
    }
    // Read back and authenticate the stored copy before reporting success.
    checked=await readSnapshot(env,path,day);
    await storage.transaction(async tx=>{
      const s=await tx.get(STATUS)||{};if(s.attempt!==attempt)return;
      await tx.put(STATUS,{...s,inProgress:false,successDay:day,successKey:env.BACKUP_KEY_ID,successScope:env.BACKUP_SCOPE,lastSuccess:checked.snapshot.capturedAt,lastError:null,keys:checked.snapshot.entries.length,bytes:checked.bytes});
    });
    return {ok:true};
  }catch(e){
    const reason=["capacity","unsupported","invalid","missing"].includes(e?.message)?e.message:"storage";
    await storage.transaction(async tx=>{
      const s=await tx.get(STATUS)||{};if(s.attempt===attempt)await tx.put(STATUS,{...s,inProgress:false,lastError:reason});
    });
    return {ok:false,reason};
  }
}
// Only for a newly allocated, disconnected recovery DO. No route calls this
// in the normal Worker. Existing data must never be overwritten.
export async function restoreIsolated(storage,env,day,now=Date.now()){
  if(!recoveryAllowed(env))return {ok:false,reason:"disabled"};
  let checked;
  try{checked=await readSnapshot(env,backupPath(env,day),day);}catch{return {ok:false,reason:"invalid_backup"};}
  return storage.transaction(async tx=>{
    if((await tx.list({limit:1})).size)return {ok:false,reason:"not_empty"};
    for(let i=0;i<checked.snapshot.entries.length;i+=128){
      await tx.put(Object.fromEntries(checked.snapshot.entries.slice(i,i+128)));
    }
    // Read back in the same transaction. A mismatch aborts every write.
    const entries=await captureEntries(tx);
    if(JSON.stringify(entries)!==JSON.stringify(checked.snapshot.entries))throw Error("restore verification failed");
    await tx.put(RECOVERY_FLAG,{day,restoredAt:now,digest:checked.digest,keys:entries.length});
    return {ok:true,keys:entries.length};
  });
}
export async function verifyIsolated(storage,env){
  if(!recoveryAllowed(env))return {ok:false,reason:"disabled"};
  return storage.transaction(async tx=>{
    const flag=await tx.get(RECOVERY_FLAG);if(!flag)return {ok:false,reason:"not_restored"};
    const entries=await captureEntries(tx);
    return {ok:flag.digest===await hash(encoder.encode(JSON.stringify(entries))),keys:entries.length,day:flag.day};
  });
}
