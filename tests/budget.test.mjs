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

const id=n=>"test-budget-request-"+String(n).padStart(6,"0");
const ts=Date.UTC(2026,11,26,10);
function setup(overrides={}){
 const env={...testBudget(),...overrides},d=new GenerationLedger({storage:new MockStorage()},env);
 return {env,d,run:(cmd,args={})=>d.run(cmd,{now:ts,...args})};
}
const reserve=(f,n,extra={})=>f.run("reserve",{id:id(n),uid:String(n),price:30,media:"photo",...extra});
const enqueue=(f,n)=>f.run("enqueue",{id:id(n),uid:String(n),payload:{model:"banana_pro",settings:{prompt:"Synthetic"}}});
test("atomic budget across parallel work: 100 simultaneous eligible requests, only 10 fit, no balance/bonus loss",async()=>{
 const f=setup({BUDGET_TOTAL_KOPEKS:"1000",BUDGET_DAILY_KOPEKS:"1000"});
 const all=await Promise.all(Array.from({length:100},(_,i)=>reserve(f,i+1,{admin:i===99})));
 assert.equal(all.filter(x=>x.ok).length,10);assert.equal(all.filter(x=>x.reason==="budget_cap").length,90);
 const a=await f.run("admin:status");assert.equal(a.budget.totalAllocated,1000);assert.equal(a.budget.dailyAllocated,1000);assert.equal(a.budget.canAdmit,false);assert.equal(a.freeUsedToday,10);
 assert.equal((await f.run("user",{uid:"99"})).user.free,1);
 assert.equal((await reserve(f,99,{admin:true})).reason,"budget_cap");
 assert.equal((await reserve(f,1)).reason,"duplicate");assert.equal((await f.run("admin:status")).budget.totalAllocated,1000);
 await f.run("settle",{id:id(1),status:"failed",expectedStatus:"preparing"});
 assert.equal((await f.run("user",{uid:"1"})).user.free,1);assert.equal((await f.run("admin:status")).budget.totalAllocated,1000);
 assert.equal((await reserve(f,101,{now:ts+86400_000})).reason,"budget_cap");
});
test("daily admission allowance resets UTC, lifetime allocation never resets, higher-quality estimates enforced",async()=>{
 const f=setup({BUDGET_TOTAL_KOPEKS:"1000",BUDGET_DAILY_KOPEKS:"500"});
 const r=await reserve(f,1,{media:"video",price:170,seed:{free:0,bal:200}});assert.equal(r.job.budgetKopeks,500);
 assert.equal((await reserve(f,2)).reason,"budget_cap");assert.equal((await f.run("user",{uid:"2"})).user.free,1);
 const next=await reserve(f,2,{now:ts+86400_000,price:45,seed:{free:0,bal:200}}); // Existing user must retain free bonus; use credit.
 assert.equal(next.reason,"none");await f.run("credit",{uid:"2",amount:200,key:"grant:test"});
 assert.equal((await reserve(f,2,{now:ts+86400_000,price:45})).job.budgetKopeks,200);
 const a=await f.run("admin:status",{now:ts+86400_000});assert.equal(a.budget.totalAllocated,700);assert.equal(a.budget.dailyAllocated,200);
});
test("invalid or missing cap fail closed; already queued job with insufficient updated estimate not dispatched",async()=>{
 const f=setup({BUDGET_DAILY_KOPEKS:"bad"});
 assert.equal((await reserve(f,1)).reason,"budget_config");assert.equal(await f.run("claim"),null);
 f.env.BUDGET_DAILY_KOPEKS="1000";assert((await reserve(f,1)).ok);await enqueue(f,1);
 f.env.BUDGET_PHOTO_1K_KOPEKS="101";assert.equal(await f.run("claim"),null);
 f.env.BUDGET_PHOTO_1K_KOPEKS="100";assert((await f.run("claim")).id===id(1));
 await f.run("retry",{id:id(1),attempt:1});const j=await f.run("claim",{now:ts+30_000});assert.equal(j.attempt,2);assert.equal((await f.run("admin:status")).budget.totalAllocated,100);
});
test("ambiguous request pauses atomically, persists across days, and operator token does not restore allocation",async()=>{
 const f=setup();await reserve(f,1);await enqueue(f,1);const j=await f.run("claim");
 await f.run("uncertain",{id:j.id,attempt:j.attempt,expectedStatus:"starting"});
 assert.equal((await reserve(f,2)).reason,"budget_pause");
 assert.equal((await f.run("admin:status",{now:ts+86400_000})).budget.pauseReason,"submission_unknown");
 assert.equal(await f.run("claim"),null);assert.equal((await f.run("admin:status")).budget.totalAllocated,100);
 f.env.BUDGET_RESUME_TOKEN="owner-reviewed";
 assert((await reserve(f,2)).ok);assert.equal((await f.run("admin:status")).budget.totalAllocated,200);
});
test("alert claim is atomic and limited to 30min on changes / 6h on repeats",async()=>{
 const f=setup({PREVIEW_MODE:"0",GENERATION_ENABLED:"1",ADMIN_ALERTS_ENABLED:"1",ADMIN_ID:"17",BOT_TOKEN:token,CYHUB_API_KEY:key,BUDGET_TOTAL_KOPEKS:"100",BUDGET_DAILY_KOPEKS:"100"});
 await reserve(f,1);
 const a=(await Promise.all(Array.from({length:30},()=>f.run("alert:claim",{completed:true})))).filter(Boolean);
 assert.equal(a.length,1);assert(a[0].codes.includes("limit"));
 await f.run("alert:finish",{attempt:a[0].attempt,delivered:true});assert.equal((await f.run("admin:status")).alert.delivered,true);
 assert.equal(await f.run("alert:claim",{completed:true,now:ts+60_000}),null);
 assert.equal(await f.run("alert:claim",{completed:true,now:ts+5*3600_000}),null);
 assert(await f.run("alert:claim",{completed:true,now:ts+6*3600_000}));
 f.env.PREVIEW_MODE="1";assert.equal(await f.run("alert:claim",{completed:false,now:ts+12*3600_000}),null);
});
test("mock provider funds error pauses new work, owner alert sent once via scheduler, no secret or user payload in alert",async()=>{
 const f=setup({PREVIEW_MODE:"0",GENERATION_ENABLED:"1",ADMIN_ALERTS_ENABLED:"1",ADMIN_ID:"17",BOT_TOKEN:token,CYHUB_API_KEY:key});
 const waits=[],ctx={waitUntil:p=>waits.push(p)},env=f.env;
 env.LEDGER={idFromName:()=>1,get:()=>({fetch:(url,opt)=>f.d.fetch(new Request(url,opt))})};
 env.LIMITS={get:async k=>k.startsWith("cons:")?JSON.stringify({v:"2026-12-08",ts:new Date().toISOString()}):JSON.stringify({free:1,bal:0})};
 let starts=0,alerts=0,old=globalThis.fetch;
 globalThis.fetch=async (url,opt)=>{
  const u=new URL(String(url));
  if(u.hostname==="api.cyhub.ai"){starts++;return Response.json({error:{code:"insufficient_funds"}},{status:402});}
  assert.equal(u.hostname,"api.telegram.org");alerts++;const b=JSON.parse(opt.body);assert.equal(b.chat_id,"17");assert.match(b.text,/нехватке средств/);assert(!b.text.includes(key));assert(!b.text.includes("PRIVATE_PROMPT"));return Response.json({ok:true});
 };
 const submit=async n=>{const form=new FormData();form.set("prompt","PRIVATE_PROMPT");return worker.fetch(new Request("https://mock.invalid/api/generate",{method:"POST",headers:{"X-Telegram-Init-Data":auth(n),"X-Generation-Id":id(n)},body:form}),env,ctx);};
 const drain=async()=>Promise.all(waits.splice(0));
 try{
  assert.equal((await submit(1)).status,200);await drain();
  assert.equal((await f.d.run("get",{id:id(1),uid:"1"})).status,"failed");
  assert.equal((await f.d.run("user",{uid:"1"})).user.free,1);
  assert.equal((await submit(2)).status,503);assert.equal(starts,1);
  await worker.scheduled({},env,ctx);await drain();await worker.scheduled({},env,ctx);await drain();
  assert.equal(alerts,1);assert.equal(starts,1);assert.equal((await f.d.run("admin:status",{})).alert.delivered,true);
  env.PREVIEW_MODE="1";await worker.scheduled({},env,ctx);await drain();assert.equal(alerts,1);
 }finally{globalThis.fetch=old;}
});
