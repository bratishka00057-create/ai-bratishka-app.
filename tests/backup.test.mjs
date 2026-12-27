import test from "node:test";
import assert from "node:assert/strict";
import {GenerationLedger} from "../ledger.js";
import {BACKUP_RULES,RECOVERY_FLAG,runBackup,restoreIsolated,verifyIsolated,backupStatus} from "../backup.js";
import recoveryWorker from "../recovery-worker.js";
import {testBudget} from "./budget-fixture.mjs";
class Store {
 data=new Map();chain=Promise.resolve();failWrite=false;
 async get(k){return structuredClone(this.data.get(k));}
 async put(k,v){
   if(this.failWrite)throw Error("synthetic write failure");
   if(typeof k==="object"){for(const [key,val] of Object.entries(k))this.data.set(key,structuredClone(val));}
   else this.data.set(k,structuredClone(v));
 }
 async delete(k){this.data.delete(k);}
 async list({prefix="",limit=100,reverse=false,startAfter}={}){let keys=[...this.data.keys()].filter(k=>k.startsWith(prefix)&&(startAfter==null||k>startAfter)).sort();if(reverse)keys.reverse();return new Map(keys.slice(0,limit).map(k=>[k,structuredClone(this.data.get(k))]));}
 transaction(fn){const run=this.chain.then(async()=>{let snapshot=structuredClone(this.data);try{return await fn(this);}catch(e){this.data=snapshot;throw e;}});this.chain=run.catch(()=>{});return run;}
}
class Bucket {
 data=new Map();puts=0;reads=0;fail=false;
 async head(path){return this.data.has(path)?{size:this.data.get(path).length}:null;}
 async put(path,b,opts){assert.equal(opts.onlyIf.etagDoesNotMatch,"*");if(this.fail)throw Error("synthetic R2 outage");if(this.data.has(path))return null;this.puts++;this.data.set(path,new Uint8Array(b));return {size:b.length};}
 async get(path){this.reads++;const b=this.data.get(path);return b?{size:b.length,arrayBuffer:async()=>b.slice().buffer}:null;}
}
const now=Date.UTC(2026,11,27,10),day="2026-12-27",id="synthetic-backup-job-001";
const cfg=b=>({...testBudget(),BACKUP_ENABLED:"1",BACKUP_STORE:b,BACKUP_SCOPE:"synthetic-scope",BACKUP_KEY_ID:"test-key",BACKUP_KEY:"c1".repeat(32),GENERATION_ENABLED:"0"});
const recovery=e=>({...e,PREVIEW_MODE:"1",RECOVERY_MODE:"1",BACKUP_RESTORE_ENABLED:"1",BACKUP_ENABLED:"0"});
async function seeded(e){
 const s=new Store(),d=new GenerationLedger({storage:s},e),run=(cmd,a={})=>d.run(cmd,{now,...a});
 await run("credit",{uid:"1",amount:100,key:"pay:synthetic-receipt"});
 await run("referral",{uid:"2",inviter:"1"});
 await run("support:user",{uid:"2",id:"synthetic-support-id-1",text:"SYNTHETIC PRIVATE TEXT"});
 assert((await run("reserve",{uid:"2",id,price:30,media:"photo"})).ok);
 await run("enqueue",{id,uid:"2",payload:{model:"banana_pro",settings:{prompt:"SYNTHETIC PRIVATE PROMPT"}}});
 // More than one page: all keys must be copied, never just first page.
 for(let i=0;i<130;i++)await s.put("fixture:"+String(i).padStart(3,"0"),{i});
 return {s,d};
}
test("encrypted consistent snapshot is verified, idempotent and restores every ledger key only into an isolated empty DO",async()=>{
 const b=new Bucket(),env=cfg(b),{s,d}=await seeded(env);
 const results=await Promise.all(Array.from({length:12},()=>d.run("backup:run",{now})));
 assert.equal(results.filter(x=>x.ok).length,1);assert.equal(b.puts,1);
 const status=await backupStatus(s,env);assert.equal(status.lastSuccess,now);assert.equal(status.lastError,null);assert(status.keys>130);
 const encrypted=[...b.data.values()][0];assert(!Buffer.from(encrypted).includes("SYNTHETIC PRIVATE"));
 assert.equal((await d.run("backup:run",{now:now+60*60_000})).reason,"recent");
 const dest=new Store(),rEnv=recovery(env),r=new GenerationLedger({storage:dest},rEnv);
 const restored=await r.run("backup:restore",{day,now});assert(restored.ok);assert.equal(restored.keys,status.keys);
 assert((await r.run("backup:verify",{})).ok);
 for(const [k,v] of s.data)if(k!=="backup:v1:status")assert.deepEqual(await dest.get(k),v);
 assert.equal((await r.run("backup:restore",{day,now})).reason,"not_empty");
 assert.equal((await dest.get("user:1")).bal,100);
 assert.equal((await dest.get("user:2")).free,0);
 assert.equal((await dest.get("pending:"+id)).status,"queued");
 assert(await dest.get("credit:pay:synthetic-receipt"));assert(await dest.get(RECOVERY_FLAG));
 await assert.rejects(()=>r.run("claim",{}),/isolated recovery/);
 const accidental=new GenerationLedger({storage:dest},env);
 await assert.rejects(()=>accidental.run("claim",{}),/isolated recovery/);
});
test("tampering, wrong encryption key, nonempty destination and missing source cannot restore",async()=>{
 const b=new Bucket(),env=cfg(b),{s}=await seeded(env);
 assert((await runBackup(s,env,now)).ok);
 const dest=new Store();await dest.put("user:1",{bal:999});
 assert.equal((await restoreIsolated(dest,recovery(env),day)).reason,"not_empty");
 assert.equal((await dest.get("user:1")).bal,999);
 const wrong=new Store();assert.equal((await restoreIsolated(wrong,recovery({...env,BACKUP_KEY:"d2".repeat(32)}),day)).reason,"invalid_backup");assert.equal(wrong.data.size,0);
 const path=[...b.data.keys()][0];b.data.get(path)[24]^=1;
 const empty=new Store();assert.equal((await restoreIsolated(empty,recovery(env),day)).reason,"invalid_backup");assert.equal(empty.data.size,0);
 assert.equal((await restoreIsolated(empty,recovery(env),"2026-12-26")).reason,"invalid_backup");
});
test("preview and incomplete configuration never access backup storage; restore requires disconnected recovery flags",async()=>{
 const b=new Bucket(),env=cfg(b),s=new Store();
 assert.equal((await runBackup(s,{...env,PREVIEW_MODE:"1"},now)).reason,"disabled");
 assert.equal((await runBackup(s,{...env,BACKUP_KEY:"invalid"},now)).reason,"config");
 assert.equal((await restoreIsolated(s,env,day)).reason,"disabled");
 assert.equal((await restoreIsolated(s,{...recovery(env),BOT_TOKEN:"synthetic"},day)).reason,"disabled");
 assert.equal((await restoreIsolated(s,{...recovery(env),GENERATION_ENABLED:"1"},day)).reason,"disabled");
 assert.equal(b.puts,0);assert.equal(b.reads,0);assert.equal(s.data.size,0);
});
test("storage outage retries only after cooldown and reports verified copy, never silently overwrites",async()=>{
 const b=new Bucket(),env=cfg(b),s=new Store();await s.put("user:1",{bal:30});
 b.fail=true;assert.equal((await runBackup(s,env,now)).reason,"storage");
 assert.equal((await backupStatus(s,env)).lastSuccess,null);
 b.fail=false;assert.equal((await runBackup(s,env,now+1000)).reason,"recent");
 assert((await runBackup(s,env,now+BACKUP_RULES.retryMs)).ok);assert.equal(b.puts,1);
 // Simulate crash after immutable object upload but before status commit.
 await s.delete("backup:v1:status");
 assert((await runBackup(s,env,now+2*BACKUP_RULES.retryMs)).ok);assert.equal(b.puts,1);
 assert.equal((await backupStatus(s,env)).lastSuccess,now+BACKUP_RULES.retryMs);
});
test("oversized or unsupported complete snapshots fail closed; restore transactions roll back",async()=>{
 const b=new Bucket(),env=cfg(b),s=new Store();
 await s.put("unsupported",new Date(now));
 assert.equal((await runBackup(s,env,now)).reason,"unsupported");assert.equal(b.puts,0);
 await s.delete("unsupported");await s.put("too-large","x".repeat(BACKUP_RULES.maxBytes));
 assert.equal((await runBackup(s,env,now+BACKUP_RULES.retryMs)).reason,"capacity");assert.equal(b.puts,0);
 await s.delete("too-large");await s.put("user:1",{bal:42});
 assert((await runBackup(s,env,now+2*BACKUP_RULES.retryMs)).ok);
 const dest=new Store();dest.failWrite=true;
 await assert.rejects(()=>restoreIsolated(dest,recovery(env),day));assert.equal(dest.data.size,0);
 dest.failWrite=false;assert((await restoreIsolated(dest,recovery(env),day)).ok);
 await dest.put("user:1",{bal:43});assert.equal((await verifyIsolated(dest,recovery(env))).ok,false);
});
test("recovery runner has no public restore endpoint",async()=>{
 for(const method of ["GET","POST"])assert.equal(recoveryWorker.fetch(new Request("https://recovery.invalid/restore",{method})).status,404);
});
test("owner alert includes failed backup without disclosing records or encryption key",async()=>{
 const b=new Bucket(),env={...cfg(b),GENERATION_ENABLED:"1",ADMIN_ALERTS_ENABLED:"1",BOT_TOKEN:"synthetic",ADMIN_ID:"17",CYHUB_API_KEY:"synthetic"};
 const s=new Store(),d=new GenerationLedger({storage:s},env);b.fail=true;
 assert.equal((await d.run("backup:run",{now})).reason,"storage");
 const a=await d.run("alert:claim",{now,completed:true});assert(a.codes.includes("backup_error"));assert(!JSON.stringify(a).includes(env.BACKUP_KEY));
});
