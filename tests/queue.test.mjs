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
const id=n=>"test-queue-request-"+String(n).padStart(6,"0");
const ts=Date.UTC(2026,11,26,10);
const payload={model:"banana_pro",settings:{prompt:"Synthetic test"}};
const setup=()=>new GenerationLedger({storage:new MockStorage()},testBudget());
const reserve=(d,n,extra={})=>d.run("reserve",{uid:String(n),price:30,media:"photo",id:id(n),now:ts,...extra});
const enqueue=(d,n,now=ts)=>d.run("enqueue",{id:id(n),uid:String(n),payload,now});
test("1000 simultaneous requests: free cap, 3 claims max, FIFO and no duplicates",async()=>{
 const d=setup();
 const a=await Promise.all(Array.from({length:1000},(_,i)=>reserve(d,i+1,{requireFree:true})));
 const accepted=a.filter(x=>x.ok);assert.equal(accepted.length,50);assert.equal(a.filter(x=>x.reason==="cap").length,950);
 await Promise.all(accepted.map(x=>enqueue(d,Number(x.job.uid))));
 let active=await Promise.all(Array.from({length:100},()=>d.run("claim",{now:ts})));
 active=active.filter(Boolean);
 assert.equal(active.length,3);assert.deepEqual(active.map(x=>x.id),[id(1),id(2),id(3)]);
 assert.equal(new Set(active.map(x=>x.id)).size,3);
 assert.equal((await d.run("pending",{})).filter(x=>x.status==="queued").length,47);
 const finished=active[0];await d.run("attach",{id:finished.id,attempt:finished.attempt,remote:"remote1",now:ts});
 await d.run("settle",{id:finished.id,status:"succeeded",expectedStatus:"running",now:ts});
 const next=await d.run("claim",{now:ts});assert.equal(next.id,id(4));
 console.log("load: 1000 users; 50 accepted; 950 safely blocked; 3 concurrent; 47 queued");
});
test("backlog remains bounded across UTC rollover; queued jobs expire without submitting",async()=>{
 const d=setup();
 await Promise.all(Array.from({length:100},(_,i)=>reserve(d,i+1,{seed:{free:0,bal:30}})));
 const next=await reserve(d,101,{seed:{free:0,bal:30},now:ts+24*60*60*1000});
 assert.equal(next.reason,"queue_full");
 assert.equal((await d.run("user",{uid:"101"})).user.bal,30);
 await enqueue(d,1);
 assert.equal(await d.run("claim",{now:ts+QUEUE_RULES.queueMs}),null);
 const j=await d.run("settle",{id:id(1),status:"failed",expectedStatus:"queued",now:ts+QUEUE_RULES.queueMs});
 assert.equal(j.status,"failed");assert.equal((await d.run("user",{uid:"1"})).user.bal,30);
});
test("retry has backoff and fencing; uncertain retains its slot and funds",async()=>{
 const d=setup();await reserve(d,1,{seed:{free:0,bal:30}});await enqueue(d,1);
 const first=await d.run("claim",{now:ts});
 await d.run("retry",{id:first.id,attempt:first.attempt,now:ts});
 assert.equal(await d.run("claim",{now:ts+29_999}),null);
 const second=await d.run("claim",{now:ts+30_000});
 assert.equal(second.attempt,2);
 assert.equal((await d.run("attach",{id:first.id,attempt:first.attempt,remote:"stale"})).status,"starting");
 await d.run("uncertain",{id:second.id,attempt:second.attempt,expectedStatus:"starting"});
 assert.equal((await d.run("settle",{id:second.id,status:"failed"})).status,"uncertain");
 assert.equal((await d.run("user",{uid:"1"})).user.bal,0);
 assert.equal(await d.run("claim",{now:ts+60_000}),null);
 assert.equal((await reserve(d,2)).reason,"budget_pause");d.env.BUDGET_RESUME_TOKEN="test-operator-resolved";
 for(let n=2;n<=4;n++){await reserve(d,n);await enqueue(d,n);}
 assert.equal((await Promise.all([1,2,3].map(()=>d.run("claim",{now:ts+60_000})))).filter(Boolean).length,2);
});
test("expiry cannot refund a queue job already claimed; payload removed upon attachment",async()=>{
 const d=setup();await reserve(d,1);await enqueue(d,1);const j=await d.run("claim",{now:ts});
 assert.equal((await d.run("settle",{id:j.id,status:"failed",expectedStatus:"queued"})).status,"starting");
 await d.run("attach",{id:j.id,attempt:j.attempt,remote:"remote",now:ts});
 assert.equal(await d.storage.get("payload:"+j.id),undefined);
 assert.equal((await d.run("user",{uid:"1"})).user.free,0);
});
const token="TEST_ONLY",key="TEST_ONLY_PROVIDER";
const hmac=(k,m)=>createHmac("sha256",k).update(m).digest();
function auth(uid){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid})});const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");p.set("hash",hmac(hmac("WebAppData",token),check).toString("hex"));return p.toString();}
function fixture(){
 const d=setup(),kv=new Map(),waits=[];
 const env={BOT_TOKEN:token,CYHUB_API_KEY:key,GENERATION_ENABLED:"1",PREVIEW_MODE:"0",LIMITS:{get:async k=>kv.get(k)||null},LEDGER:{idFromName:()=>1,get:()=>({fetch:(url,opt)=>d.fetch(new Request(url,opt))})}};
 const ctx={waitUntil:p=>waits.push(p)};
 function init(uid,free=0,bal=200){kv.set("usr:"+uid,JSON.stringify({free,bal,refs:0}));kv.set("cons:"+uid,JSON.stringify({v:"2026-12-08",ts:new Date().toISOString()}));}
 async function submit(uid,n,media="photo"){
  const f=new FormData();f.set("prompt","Synthetic");f.set("quality","1K");
  if(media==="video"){f.set("effect","alive");f.set("input_image_0",new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"}),"test.jpg");}
  return worker.fetch(new Request("https://mock.invalid/api/"+(media==="photo"?"generate":"video"),{method:"POST",headers:{"X-Telegram-Init-Data":auth(uid),"X-Generation-Id":id(n)},body:f}),env,ctx);
 }
 async function drain(){await Promise.all(waits.splice(0));}
 async function tick(){await worker.scheduled({},env,ctx);await drain();}
 return {d,env,init,submit,drain,tick};
}
test("200 simultaneous mixed photo/video requests, 100 accepted, all complete, peak provider concurrency 3",async()=>{
 const f=fixture(),old=globalThis.fetch;
 let starts=0,peak=0;const running=new Set(),ids=new Set();
 globalThis.fetch=async (url,opts={})=>{
  const u=new URL(String(url));assert.equal(u.hostname,"api.cyhub.ai");assert.equal(opts.headers.Authorization,"Bearer "+key);
  if(u.pathname.endsWith("/files"))return Response.json({url:"https://mock.invalid/photo"});
  if(u.pathname.endsWith("/tasks")&&opts.method==="POST"){const k=opts.headers["Idempotency-Key"];assert(!ids.has(k));ids.add(k);starts++;running.add(k);peak=Math.max(peak,running.size);return Response.json({id:k});}
  if(u.pathname.includes("/artifacts/"))return new Response(new Uint8Array([255,216,255,217]),{headers:{"Content-Type":"image/jpeg"}});
  if(u.pathname.includes("/tasks/")){const k=u.pathname.split("/").at(-1);running.delete(k);return Response.json({status:"succeeded",result:{artifacts:[{index:0}]}});}
  throw Error("non-mock network refused");
 };
 try{
  for(let n=1;n<=200;n++)f.init(n);
  const responses=await Promise.all(Array.from({length:200},(_,i)=>f.submit(i+1,i+1,i%2?"video":"photo")));
  await f.drain();
  assert.equal(responses.filter(r=>r.status===200).length,100);assert.equal(responses.filter(r=>r.status===429).length,100);
  assert.equal(starts,3);assert.equal(peak,3);
  assert.equal((await f.d.run("pending",{})).filter(j=>j.status==="queued").length,97);
  let ticks=0;while((await f.d.run("pending",{})).length&&ticks<40){await f.tick();ticks++;}
  assert.equal((await f.d.run("pending",{})).length,0);assert.equal(starts,100);assert.equal(peak,3);
  assert.equal((await f.d.run("history",{uid:"1"}))[0].status,"succeeded");
  console.log("mixed load: 200 requests; 100 admitted; 100 completed; 100 rejected safely; peak 3; scheduler ticks "+ticks);
 }finally{globalThis.fetch=old;}
});
test("explicit provider overload requeues, unknown network outcome never resubmits; preparing expiry refunds",async()=>{
 const f=fixture(),old=globalThis.fetch;let calls=0;
 globalThis.fetch=async (url,opts={})=>{
  assert.equal(new URL(String(url)).hostname,"api.cyhub.ai");
  calls++;
  if(calls===1)return Response.json({error:{code:"too_many_active"}},{status:429});
  throw Error("synthetic connection loss");
 };
 try{
  f.init(1);f.init(2);await f.submit(1,1);await f.drain();
  const j=await f.d.run("get",{id:id(1),uid:"1"});assert.equal(j.status,"queued");assert.equal(j.attempt,1);
  await f.submit(2,2);await f.drain();
  assert.equal((await f.d.run("get",{id:id(2),uid:"2"})).status,"uncertain");
  assert.equal((await f.d.run("user",{uid:"2"})).user.bal,170);
  await f.tick();assert.equal(calls,2);
  assert.equal((await reserve(f.d,3,{now:Date.now()-QUEUE_RULES.prepareMs-1})).reason,"budget_pause");
  f.d.env.BUDGET_RESUME_TOKEN="test-operator-resolved";await reserve(f.d,3,{now:Date.now()-QUEUE_RULES.prepareMs-1});
  await f.tick();assert.equal((await f.d.run("get",{id:id(3),uid:"3"})).status,"failed");
  assert.equal((await f.d.run("user",{uid:"3"})).user.free,1);
 }finally{globalThis.fetch=old;}
});
