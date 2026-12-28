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
test("metrics count unique touched users and exact credit/settlement events, even with duplicates",async()=>{
 const d=setup(),run=(cmd,args={})=>d.run(cmd,{now:ts,...args});
 await Promise.all(Array.from({length:15},()=>run("user",{uid:"1",seed:{free:0,bal:100}})));
 await Promise.all(Array.from({length:10},()=>run("credit",{uid:"1",key:"pay:receipt",amount:100})));
 await run("credit",{uid:"1",key:"grant:manual",amount:50});
 await run("user",{uid:"2"});
 let r=await run("reserve",{uid:"1",id:id(1),price:30,media:"photo"});
 assert(r.ok);assert.equal((await run("reserve",{uid:"1",id:id(1),price:30,media:"photo"})).reason,"duplicate");
 await run("enqueue",{uid:"1",id:id(1),payload:{model:"banana_pro",settings:{prompt:"Synthetic"}}});
 const j=await run("claim");await run("attach",{id:j.id,attempt:j.attempt,remote:"mock-remote"});
 await Promise.all(Array.from({length:10},()=>run("settle",{id:j.id,status:"succeeded",expectedStatus:"running",attempt:j.attempt})));
 r=await run("reserve",{uid:"1",id:id(2),price:170,media:"video",now:ts+6000});assert(r.ok);
 await Promise.all(Array.from({length:8},()=>run("settle",{id:id(2),status:"failed",expectedStatus:"preparing",now:ts+6000})));
 const a=await run("admin:status",{now:ts+6000});
 assert.deepEqual({users:a.total.users,accepted:a.total.accepted,photo:a.total.photo,video:a.total.video,succeeded:a.total.succeeded,failed:a.total.failed,paidSucceeded:a.total.paidSucceeded,paidUsedRub:a.total.paidUsedRub,refundRub:a.total.refundRub,payments:a.total.payments,topupsRub:a.total.topupsRub,grantsRub:a.total.grantsRub},{users:2,accepted:2,photo:1,video:1,succeeded:1,failed:1,paidSucceeded:1,paidUsedRub:30,refundRub:170,payments:1,topupsRub:100,grantsRub:50});
 assert.equal(a.acceptedToday,2);assert.equal(a.since,ts);
 assert.deepEqual(a.queue,{preparing:0,queued:0,starting:0,running:0,uncertain:0});
 assert.equal((await run("user",{uid:"1"})).user.bal,220);
 const tomorrow=await run("admin:status",{now:ts+86400_000});assert.equal(tomorrow.daily.accepted,0);assert.equal(tomorrow.total.accepted,2);
});
test("queue status includes uncertainty but never job IDs, user IDs, prompts or tokens",async()=>{
 const d=setup(),run=(cmd,args={})=>d.run(cmd,{now:ts,...args});
 for(let n=1;n<=4;n++)assert((await run("reserve",{uid:String(n),id:id(n),price:30,media:"photo"})).ok);
 for(let n=1;n<=3;n++)await run("enqueue",{uid:String(n),id:id(n),payload:{model:"banana_pro",settings:{prompt:"PRIVATE_TEST_PROMPT"}}});
 let j=await run("claim");await run("attach",{id:j.id,attempt:j.attempt,remote:"PRIVATE_REMOTE"});
 j=await run("claim");await run("uncertain",{id:j.id,attempt:j.attempt,expectedStatus:"starting"});
 let a=await run("admin:status");assert.deepEqual(a.queue,{preparing:1,queued:1,starting:0,running:1,uncertain:1});
 assert.equal(a.freeUsedToday,4);assert.equal(a.scheduler,null);
 await run("admin:heartbeat",{completed:true});a=await run("admin:status");assert.equal(a.scheduler.completed,true);
 assert(!JSON.stringify(a).includes("PRIVATE_"));assert(!JSON.stringify(a).includes("test-admin-request"));
});
test("legacy pending jobs completing after rollout are counted as events, not invented history",async()=>{
 const d=setup();await d.storage.put("user:1",{free:0,bal:0,refs:0});
 await d.storage.put("job:"+id(1),{id:id(1),uid:"1",media:"photo",kind:"free",cost:0,status:"running",day:"2026-12-26",ts});
 await d.run("settle",{id:id(1),status:"succeeded",now:ts});
 const a=await d.run("admin:status",{now:ts});assert.equal(a.total.accepted,0);assert.equal(a.total.succeeded,1);assert.equal(a.total.freeSucceeded,1);
});
test("admin API denies guest, forged auth, non-admin and Preview, and exposes only aggregate read-only data",async()=>{
 const d=setup();const env={BOT_TOKEN:token,ADMIN_ID:"17",PREVIEW_MODE:"0",GENERATION_ENABLED:"0",CYHUB_API_KEY:key,LEDGER:{idFromName:()=>1,get:()=>({fetch:(url,opt)=>d.fetch(new Request(url,opt))})}};
 const req=(data,method="GET")=>worker.fetch(new Request("https://mock.invalid/api/admin/status",{method,headers:{"X-Telegram-Init-Data":data}}),env,{});
 const old=globalThis.fetch;globalThis.fetch=async()=>{throw Error("external network forbidden");};
 try{
  assert.equal((await req("")).status,401);assert.equal((await req(auth(17).replace("hash=","hash=0"))).status,401);
  assert.equal((await req(auth(18))).status,403);assert.equal((await req(auth(17),"POST")).status,405);
  const r=await req(auth(17));assert.equal(r.status,200);assert.equal(r.headers.get("cache-control"),"private, no-store");
  const a=await r.json();assert.equal(a.config.generationEnabled,false);assert.equal(a.config.providerConfigured,true);assert.equal(a.providerExpensesRub,null);assert.equal(a.netProfitRub,null);assert.equal(a.since,null);assert(!JSON.stringify(a).includes(key));
  env.PREVIEW_MODE="1";assert.equal((await req(auth(17))).status,503);
  env.PREVIEW_MODE="0";delete env.ADMIN_ID;assert.equal((await req(auth(17))).status,403);
 }finally{globalThis.fetch=old;}
});

test("Telegram signed identity rejects duplicate fields, bots and invalid numeric IDs",async()=>{
 const d=setup(),env={BOT_TOKEN:token,ADMIN_ID:"17",PREVIEW_MODE:"0",LEDGER:{idFromName:()=>1,get:()=>({fetch:(url,opt)=>d.fetch(new Request(url,opt))})}};
 function signed(user,duplicate=false){
  const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify(user)});
  if(duplicate)p.append("user",JSON.stringify(user));
  const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  p.set("hash",hmac(hmac("WebAppData",token),check).toString("hex"));return p.toString();
 }
 const req=data=>worker.fetch(new Request("https://mock.invalid/api/admin/status",{headers:{"X-Telegram-Init-Data":data}}),env,{});
 for(const v of [signed({id:17,is_bot:true}),signed({id:"17"}),signed({id:-17}),signed({id:17},true)])assert.equal((await req(v)).status,401);
 const r=await req(signed({id:17}));assert.equal(r.status,200);assert.equal((await r.json()).antiAbuse.freeAttemptsLimit,75);
});

test("owner manual balance changes are idempotent and never overdraw; Preview denies even an owner",async()=>{
 const env={...testBudget(),ADMIN_ID:"17",ADMIN_USER_CONTROLS_ENABLED:"1",PREVIEW_MODE:"0"};
 const d=new GenerationLedger({storage:new MockStorage()},env);
 const run=(cmd,args={})=>d.run(cmd,{now:ts,...args});
 await run("user",{uid:"18",seed:{free:0,bal:100}});
 const op={actor:"17",uid:"18",id:"audit-credit-000001",action:"credit",amount:50,reason:"test compensation"};
 assert.equal((await run("admin:account-change",{...op,actor:"18"})).error,"disabled");
 const results=await Promise.all(Array.from({length:10},()=>run("admin:account-change",op)));
 assert.equal(results.filter(x=>x.ok&&!x.duplicate).length,1);
 assert.equal((await run("user",{uid:"18"})).user.bal,150);
 assert.equal((await run("admin:account-change",{...op,amount:51})).error,"conflict");
 assert.equal((await run("admin:account-change",{...op,id:"audit-debit-000001",action:"debit",amount:151})).error,"insufficient");
 assert.equal((await run("admin:account-change",{...op,id:"audit-block-000001",action:"block",amount:0})).ok,true);
 assert.equal((await run("reserve",{uid:"18",id:"audit-job-000001",price:30,media:"photo"})).reason,"blocked");
 env.PREVIEW_MODE="1";
 assert.equal((await run("admin:accounts",{actor:"17"})).error,"disabled");
 assert.equal((await run("admin:account-change",{...op,id:"audit-credit-000002"})).error,"disabled");
 assert.equal((await run("user",{uid:"18"})).user.bal,150);
});
test("synthetic Stars payment and refund are applied once, with mismatch rejected",async()=>{
 const d=setup(),run=(cmd,args={})=>d.run(cmd,{now:ts,...args}),id="a".repeat(32),attempt="b".repeat(32);
 const uid="18",base={id,uid,stars:20,currency:"XTR"};
 await run("user",{uid,seed:{free:0,bal:0}});
 assert.equal((await run("stars:create",{id,uid,credit:100,stars:20})).ok,true);
 assert.equal((await run("stars:checkout",{...base,stars:21,query:"mock-checkout"})).ok,false);
 assert.equal((await run("stars:checkout",{...base,query:"mock-checkout"})).ok,true);
 const paid=await Promise.all(Array.from({length:10},()=>run("stars:paid",{...base,charge:"mock-charge"})));
 assert.equal(paid.filter(x=>x.ok&&!x.duplicate).length,1);
 assert.equal((await run("user",{uid})).user.bal,100);
 assert.equal((await run("stars:refund_reserve",{id,attempt})).ok,true);
 assert.equal((await run("stars:refund_reserve",{id,attempt})).ok,false);
 const refunded=await Promise.all(Array.from({length:10},()=>run("stars:refunded",{...base,charge:"mock-charge"})));
 assert.equal(refunded.filter(x=>x.ok&&!x.duplicate).length,1);
 assert.equal((await run("user",{uid})).user.bal,0);
 const m=(await run("admin:status")).total;
 assert.equal(m.topupsRub,100);assert.equal(m.starsReceived,20);assert.equal(m.starsRefunded,20);assert.equal(m.starsBalanceReversedRub,100);
});
