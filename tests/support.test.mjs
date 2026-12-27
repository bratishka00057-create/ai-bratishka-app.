import {testBudget} from "./budget-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {GenerationLedger,QUEUE_RULES} from "../ledger.js";
import worker from "../worker.js";
class MockStorage {
 data=new Map(); chain=Promise.resolve();
 async get(k){return structuredClone(this.data.get(k));}
 async put(k,v){this.data.set(k,structuredClone(v));}
 async delete(k){this.data.delete(k);}
 async list({prefix,limit=100,reverse=false}){let l=[...this.data.keys()].filter(k=>k.startsWith(prefix)).sort();if(reverse)l.reverse();return new Map(l.slice(0,limit).map(k=>[k,structuredClone(this.data.get(k))]));}
 transaction(fn){const run=this.chain.then(async()=>{let snapshot=structuredClone(this.data);try{return await fn(this);}catch(e){this.data=snapshot;throw e;}});this.chain=run.catch(()=>{});return run;}
}
const token="TEST_ONLY",key="TEST_ONLY_PROVIDER";
const hmac=(k,m)=>createHmac("sha256",k).update(m).digest();
function auth(uid){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid})});const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");p.set("hash",hmac(hmac("WebAppData",token),check).toString("hex"));return p.toString();}

const id=n=>"test-admin-request-"+String(n).padStart(6,"0");
const ts=Date.UTC(2026,11,26,10);
function setup(){return new GenerationLedger({storage:new MockStorage()},testBudget());}
test("support transactions deduplicate parallel submissions, rate limit, close and reopen",async()=>{
 const d=setup(),run=(cmd,a)=>d.run(cmd,{now:ts,...a});
 const a={uid:"18",id:id(1),text:"Synthetic help message"};
 const results=await Promise.all(Array.from({length:20},()=>run("support:user",a)));
 assert.equal(results.filter(x=>x.notify).length,1);
 assert.equal((await run("support:thread",{uid:"18"})).list.length,1);
 assert.equal((await run("support:user",{...a,id:id(2)})).error,"rate");
 assert.equal((await run("support:list",{status:"open"})).items.length,1);
 assert((await run("support:status",{uid:"18",action:"close"})).ok);
 assert.equal((await run("support:reply",{...a,id:id(3)})).error,"closed");
 assert((await run("support:user",{...a,id:id(2),now:ts+60_001})).ok);
 assert.equal((await run("support:list",{status:"closed"})).items.length,0);
 const replies=await Promise.all(Array.from({length:10},()=>run("support:reply",{...a,id:id(3),now:ts+60_002})));
 assert.equal(replies.filter(x=>!x.duplicate).length,1);
 await run("support:delivery",{uid:"18",id:id(3),delivered:false});
 const t=await run("support:thread",{uid:"18"});assert.equal(t.status,"answered");assert.equal(t.list.length,3);assert.equal(t.list.at(-1).delivery,"failed");
 assert.equal((await run("support:list",{status:"open"})).items.length,0);
});
test("legacy support import is idempotent and only valid messages are retained",async()=>{
 const d=setup(),legacy=[{f:"user",t:"Old message",ts:ts-60_000},{f:"bad",t:"Invalid",ts}];
 const a=await d.run("support:thread",{uid:"18",legacy,now:ts});
 assert.equal(a.list.length,1);assert.equal(a.status,"open");
 assert.equal((await d.run("support:thread",{uid:"18",legacy,now:ts})).list.length,1);
});
test("support and job APIs require authenticated owner, isolate users, never operate in Preview",async()=>{
 const d=setup(),env={BOT_TOKEN:token,ADMIN_ID:"17",PREVIEW_MODE:"0",CYHUB_API_KEY:key,LEDGER:{idFromName:()=>1,get:()=>({fetch:(url,opt)=>d.fetch(new Request(url,opt))})}};
 const req=(path,uid,body)=>worker.fetch(new Request("https://mock.invalid"+path,{method:body?"POST":"GET",headers:{"X-Telegram-Init-Data":uid?auth(uid):"","Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}),env,{});
 const old=globalThis.fetch;let calls=[];
 globalThis.fetch=async(url,opt)=>{calls.push({url:String(url),method:opt?.method||"GET"});return Response.json({ok:true});};
 try{
  assert.equal((await req("/api/admin/support",null)).status,401);
  assert.equal((await req("/api/admin/support",18)).status,403);
  assert.equal((await req("/api/admin/jobs",18)).status,403);
  const a={id:id(1),text:"Please help with a test"};
  assert.equal((await req("/api/support",18,a)).status,200);
  assert.equal((await req("/api/support",18,a)).status,200);
  assert.equal(calls.length,1);
  assert.equal((await (await req("/api/support?uid=18",19)).json()).list.length,0);
  assert.equal((await (await req("/api/admin/support?uid=18",17)).json()).list.length,1);
  const reply={action:"reply",uid:"18",id:id(2),text:"Synthetic response"};
  assert.equal((await (await req("/api/admin/support",17,reply)).json()).delivery,"sent");
  assert.equal((await (await req("/api/admin/support",17,reply)).json()).delivery,"sent");
  assert.equal(calls.length,2);
  env.PREVIEW_MODE="1";
  assert.equal((await req("/api/support",18,a)).status,503);
  assert.equal((await req("/api/admin/support",17)).status,503);
  assert.equal((await req("/api/admin/jobs",17,{action:"recheck",id:id(1)})).status,503);
  assert.equal(calls.length,2);
 }finally{globalThis.fetch=old;}
});
test("admin recheck only reads provider for eligible known task and settles confirmed failure once",async()=>{
 const d=setup(),env={BOT_TOKEN:token,ADMIN_ID:"17",PREVIEW_MODE:"0",CYHUB_API_KEY:key,LEDGER:{idFromName:()=>1,get:()=>({fetch:(url,opt)=>d.fetch(new Request(url,opt))})}};
 const run=(cmd,a={})=>d.run(cmd,a);
 for(let i=1;i<=2;i++){assert((await run("reserve",{uid:String(i),id:id(i),price:30,media:"photo"})).ok);await run("enqueue",{uid:String(i),id:id(i),payload:{model:"banana_pro",settings:{prompt:"PRIVATE"}}});}
 let j=await run("claim");await run("attach",{id:j.id,attempt:j.attempt,remote:"synthetic-provider-task"});
 const known=j.id;j=await run("claim");await run("uncertain",{id:j.id,attempt:j.attempt,expectedStatus:"starting"});
 const unknown=j.id;
 const req=(body)=>worker.fetch(new Request("https://mock.invalid/api/admin/jobs",{method:body?"POST":"GET",headers:{"X-Telegram-Init-Data":auth(17),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}),env,{});
 const old=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url,opt)=>{calls++;assert.match(String(url),/\/tasks\/synthetic-provider-task$/);assert.equal(opt.method||"GET","GET");return Response.json({status:"failed"});};
 try{
  const list=await (await req()).json();assert.equal(list.jobs.length,2);assert(!JSON.stringify(list).includes("PRIVATE"));assert(!JSON.stringify(list).includes("synthetic-provider-task"));
  assert.equal((await req({action:"recheck",id:unknown})).status,409);assert.equal(calls,0);
  const r=await req({action:"recheck",id:known});assert.equal(r.status,200);assert.equal((await r.json()).job.status,"failed");assert.equal(calls,1);
  assert.equal((await req({action:"recheck",id:known})).status,409);assert.equal(calls,1);
 }finally{globalThis.fetch=old;}
});
