import {testBudget} from "./budget-fixture.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {GenerationLedger} from "../ledger.js";
import worker from "../worker.js";
class MockStorage {
  data=new Map(); chain=Promise.resolve();
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async delete(k){this.data.delete(k);}
  async list({prefix,limit=100,reverse=false}){let l=[...this.data.keys()].filter(k=>k.startsWith(prefix)).sort();if(reverse)l.reverse();return new Map(l.slice(0,limit).map(k=>[k,structuredClone(this.data.get(k))]));}
  transaction(fn){const run=this.chain.then(async()=>{let snapshot=structuredClone(this.data);try{return await fn(this);}catch(e){this.data=snapshot;throw e;}});this.chain=run.catch(()=>{});return run;}
}
const setup=()=>new GenerationLedger({storage:new MockStorage()},testBudget());
const now=Date.UTC(2026,11,26,10);
const id=n=>"generation-test-"+String(n).padStart(4,"0");
const reserve=(d,n,extra={})=>d.run("reserve",{uid:"1",price:30,media:"photo",id:id(n),now,...extra});
async function start(d,n,uid="1",media="photo",t=now+10_000){
  await d.run("enqueue",{id:id(n),uid,payload:{model:media==="video"?"kling_pro":"banana_pro",settings:{}},now:t});
  const j=await d.run("claim",{now:t});assert.equal(j.id,id(n));
  await d.run("attach",{id:id(n),uid,remote:"task-"+n,attempt:j.attempt,now:t});
}
test("atomic duplicate reservation: one debit",async()=>{let d=setup();await d.run("credit",{uid:"1",key:"pay:1",amount:100,seed:{bal:0,free:0}});let a=await Promise.all([reserve(d,1),reserve(d,1)]);assert.equal(a.filter(x=>x.ok).length,1);assert.equal((await d.run("user",{uid:"1"})).user.bal,70);});
test("concurrent insufficient balance prevents second debit",async()=>{let d=setup();await d.run("credit",{uid:"1",key:"pay:1",amount:30,seed:{free:0}});let a=await Promise.all([reserve(d,1),reserve(d,2,{now:now+6000})]);assert.equal(a.filter(x=>x.ok).length,1);assert.equal((await d.run("user",{uid:"1"})).user.bal,0);});
test("payment credit idempotent",async()=>{let d=setup();await Promise.all([d.run("credit",{uid:"1",key:"payment",amount:100}),d.run("credit",{uid:"1",key:"payment",amount:100})]);assert.equal((await d.run("user",{uid:"1"})).user.bal,100);});
test("free reservation restored once",async()=>{let d=setup();let x=await reserve(d,1);assert.equal(x.job.kind,"free");await Promise.all([d.run("settle",{id:id(1),status:"failed",now}),d.run("settle",{id:id(1),status:"failed",now})]);assert.equal((await d.run("user",{uid:"1"})).user.free,1);assert.equal((await d.run("pending",{})).length,0);});
test("paid refund restored once",async()=>{let d=setup();await d.run("credit",{uid:"1",key:"p",amount:200});await reserve(d,1,{media:"video",price:170});await start(d,1,"1","video");await Promise.all([d.run("settle",{id:id(1),status:"failed"}),d.run("settle",{id:id(1),status:"failed"})]);assert.equal((await d.run("user",{uid:"1"})).user.bal,200);});
test("concurrent jobs stay separately tracked, ownership enforced",async()=>{let d=setup();await reserve(d,1,{uid:"1"});await reserve(d,2,{uid:"2"});assert.equal((await d.run("pending",{})).length,2);assert.equal(await d.run("get",{uid:"2",id:id(1)}),null);assert.equal((await d.run("history",{uid:"1"})).length,1);});
test("administrator bounded",async()=>{let d=setup();assert.ok((await reserve(d,1,{admin:true})).ok);assert.equal((await reserve(d,2,{admin:true})).reason,"rate");assert.ok((await reserve(d,3,{admin:true,now:now+6000})).ok);assert.equal((await reserve(d,4,{admin:true,now:now+12000})).reason,"rate");});
test("preview rejects generation and production webhook without credentials",async()=>{let env={PREVIEW_MODE:"1",GENERATION_ENABLED:"0"};for(const path of ["/api/generate","/api/video"]){let r=await worker.fetch(new Request("https://preview.example"+path,{method:"POST"}),env,{});assert.equal(r.status,503);}let r=await worker.fetch(new Request("https://preview.example/setup"),env,{});assert.equal(r.status,403);r=await worker.fetch(new Request("https://preview.example/webhook",{method:"POST"}),env,{});assert.equal(r.status,403);});

test("welcome bonus once, legacy balances and bonuses preserved", async()=>{
  const d=setup();
  assert.equal((await d.run("user",{uid:"1"})).user.free,1);
  assert.equal((await d.run("user",{uid:"1"})).isNew,false);
  assert.deepEqual((await d.run("user",{uid:"2",seed:{free:3,bal:81,refs:4}})).user,{free:3,bal:81,refs:4,pendingRefs:0});
  assert.equal((await d.run("referral",{uid:"2",inviter:"1"})).ok,false);
});
test("referral pending until successful work, failure and retry do not pay twice",async()=>{
  const d=setup();
  await d.run("user",{uid:"1"});
  const results=await Promise.all([d.run("referral",{uid:"2",inviter:"1"}),d.run("referral",{uid:"2",inviter:"1"})]);
  assert.equal(results.filter(x=>x.ok).length,1);
  let u=(await d.run("user",{uid:"1"})).user;
  assert.equal(u.free,1);assert.equal(u.pendingRefs,1);assert.equal(u.refs,0);
  await reserve(d,1,{uid:"2"});
  await d.run("settle",{id:id(1),status:"failed",now});
  assert.equal((await d.run("user",{uid:"1"})).user.free,1);
  assert.equal((await d.run("user",{uid:"2"})).user.free,1);
  await reserve(d,2,{uid:"2",now:now+6000});await start(d,2,"2");
  const settled=await Promise.all([d.run("settle",{id:id(2),status:"succeeded"}),d.run("settle",{id:id(2),status:"succeeded"})]);
  assert.equal(settled.filter(x=>x.awardedTo==="1").length,1);
  u=(await d.run("user",{uid:"1"})).user;
  assert.equal(u.free,2);assert.equal(u.refs,1);assert.equal(u.pendingRefs,0);
  assert.equal((await d.run("referral",{uid:"2",inviter:"1"})).ok,false);
});
test("reject self-referrals, existing accounts, nonexistent inviter, and relinking",async()=>{
  const d=setup();
  await d.run("user",{uid:"1"});await d.run("user",{uid:"3"});
  assert.equal((await d.run("referral",{uid:"4",inviter:"4"})).ok,false);
  assert.equal((await d.run("referral",{uid:"5",inviter:"999"})).ok,false);
  assert.equal((await d.run("referral",{uid:"3",inviter:"1"})).ok,false);
  assert.ok((await d.run("referral",{uid:"6",inviter:"1"})).ok);
  assert.equal((await d.run("referral",{uid:"6",inviter:"3"})).ok,false);
  assert.equal((await d.run("user",{uid:"6"})).user.referrer,"1");
});
test("referral cap is atomic even with concurrent successful friends",async()=>{
  const d=setup();
  await d.run("user",{uid:"1",seed:{free:0,refs:9,bal:0}});
  await d.run("referral",{uid:"2",inviter:"1"});await d.run("referral",{uid:"3",inviter:"1"});
  await reserve(d,1,{uid:"2"});await reserve(d,2,{uid:"3"});await start(d,1,"2");await start(d,2,"3");
  const out=await Promise.all([d.run("settle",{id:id(1),status:"succeeded"}),d.run("settle",{id:id(2),status:"succeeded"})]);
  assert.equal(out.filter(x=>x.awardedTo).length,1);
  const u=(await d.run("user",{uid:"1"})).user;
  assert.equal(u.refs,10);assert.equal(u.free,1);assert.equal(u.pendingRefs,0);
  assert.equal((await d.run("referral",{uid:"4",inviter:"1"})).ok,false);
});
test("daily free cap preserves free credit and paid funds",async()=>{
  const d=setup();
  for(let n=1;n<=50;n++)assert.equal((await reserve(d,n,{uid:String(n+100)})).job.kind,"free");
  await d.run("credit",{uid:"1",key:"pay:1",amount:100});
  assert.equal((await reserve(d,51)).reason,"cap");
  let u=(await d.run("user",{uid:"1"})).user;
  assert.equal(u.free,1);assert.equal(u.bal,100);
  await d.run("settle",{id:id(1),status:"failed"});
  assert.equal((await reserve(d,52)).job.kind,"free");
});
test("free quote cannot debit rubles after credit used, premium quality and video are not free",async()=>{
  const d=setup();await d.run("credit",{uid:"1",key:"pay",amount:300});
  assert.equal((await reserve(d,1)).job.kind,"free");
  assert.equal((await reserve(d,2,{requireFree:true,now:now+6000})).reason,"free_empty");
  assert.equal((await d.run("user",{uid:"1"})).user.bal,300);
  await d.run("credit",{uid:"2",key:"pay2",amount:300});
  assert.equal((await reserve(d,3,{uid:"2",price:36})).job.kind,"paid");
  assert.equal((await reserve(d,4,{uid:"2",media:"video",price:170,now:now+6000})).job.kind,"paid");
  assert.equal((await d.run("user",{uid:"2"})).user.free,1);
});

test("failed free requests restore credits but cannot replenish per-account attempt budget",async()=>{
  const d=setup();
  for(let n=1;n<=5;n++){
    const t=now+n*6000;
    assert.equal((await reserve(d,n,{now:t})).job.kind,"free");
    await Promise.all([d.run("settle",{id:id(n),status:"failed",now:t}),d.run("settle",{id:id(n),status:"failed",now:t})]);
  }
  await d.run("credit",{uid:"1",key:"pay:abuse",amount:100,now:now+40_000});
  const blocked=await Promise.all(Array.from({length:20},(_,i)=>reserve(d,100+i,{now:now+40_000})));
  assert(blocked.every(x=>x.reason==="free_user_cap"));
  const user=(await d.run("user",{uid:"1"})).user;
  assert.equal(user.free,1);assert.equal(user.bal,100);
  const a=await d.run("admin:status",{now:now+40_000});
  assert.equal(a.freeUsedToday,0);assert.equal(a.antiAbuse.freeAttempts,5);assert.equal(a.antiAbuse.freeBlockedAccounts,1);
  // A different account and paid premium quality remain eligible.
  assert.equal((await reserve(d,201,{uid:"2",now:now+40_000})).job.kind,"free");
  assert.equal((await reserve(d,202,{price:36,now:now+40_000})).job.kind,"paid");
  assert.equal((await reserve(d,203,{now:now+86400_000})).job.kind,"free");
});
test("multi-account free failure churn hits global hard cap with preserved credit",async()=>{
 const d=setup();
 for(let n=1;n<=75;n++){
   const a=await reserve(d,n,{uid:String(n+1000)});assert(a.ok);
   await d.run("settle",{id:id(n),status:"failed",now});
 }
 const out=await Promise.all(Array.from({length:20},(_,i)=>reserve(d,100+i,{uid:String(i+2000)})));
 assert(out.every(x=>x.reason==="free_attempt_cap"));
 const a=await d.run("admin:status",{now});
 assert.equal(a.freeUsedToday,0);assert.equal(a.antiAbuse.freeAttempts,75);assert.equal(a.antiAbuse.freeBlockedAccounts,20);
 assert.equal((await d.run("user",{uid:"2000"})).user.free,1);
 assert.equal((await reserve(d,300,{uid:"2000",now:now+86400_000})).job.kind,"free");
});
test("referral bursts are measured once, not automatically treated as fraud",async()=>{
 const d=setup();
 await d.run("user",{uid:"1",now});
 const replies=await Promise.all(Array.from({length:25},(_,i)=>d.run("referral",{uid:String(100+i),inviter:"1",now})));
 assert(replies.every(x=>x.ok));
 await Promise.all(Array.from({length:10},()=>d.run("referral",{uid:"100",inviter:"1",now})));
 const a=await d.run("admin:status",{now});
 assert.equal(a.antiAbuse.referralLinks,25);assert.equal(a.antiAbuse.referralBurstInviters,1);
 const u=(await d.run("user",{uid:"1"})).user;assert.equal(u.pendingRefs,25);assert.equal(u.free,1);
 const a2=await d.run("admin:status",{now:now+86400_000});assert.equal(a2.antiAbuse.referralLinks,0);
});
test("independent referral settlement marker blocks stale referrer replay and admin work cannot award",async()=>{
 const d=setup();
 await d.run("user",{uid:"1",now});
 await d.run("referral",{uid:"2",inviter:"1",now});
 await reserve(d,1,{uid:"2",admin:true});await start(d,1,"2");
 assert.equal((await d.run("settle",{id:id(1),status:"succeeded",now:now+10_000})).awardedTo,undefined);
 await reserve(d,2,{uid:"2",now:now+20_000});await start(d,2,"2","photo",now+21_000);
 assert.equal((await d.run("settle",{id:id(2),status:"succeeded",now:now+22_000})).awardedTo,"1");
 const stale=(await d.run("user",{uid:"2"})).user;stale.referrer="1";stale.free=1;await d.storage.put("user:2",stale);
 await reserve(d,3,{uid:"2",now:now+30_000});await start(d,3,"2","photo",now+31_000);
 assert.equal((await d.run("settle",{id:id(3),status:"succeeded",now:now+32_000})).awardedTo,undefined);
 assert.equal((await d.run("user",{uid:"1"})).user.free,2);
});
test("existing same-day free activity is conservatively included when protection rolls out",async()=>{
 const d=setup();await d.storage.put("free:2026-12-26",49);
 const r=await reserve(d,1);assert(r.ok);
 const a=await d.run("admin:status",{now});assert.equal(a.antiAbuse.freeAttempts,50);assert.equal(a.freeUsedToday,50);
});
