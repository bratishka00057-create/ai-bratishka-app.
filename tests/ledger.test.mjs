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
const setup=()=>new GenerationLedger({storage:new MockStorage()},{});
const now=Date.UTC(2026,11,26,10);
const id=n=>"generation-test-"+String(n).padStart(4,"0");
const reserve=(d,n,extra={})=>d.run("reserve",{uid:"1",price:30,media:"photo",id:id(n),now,...extra});
test("atomic duplicate reservation: one debit",async()=>{let d=setup();await d.run("credit",{uid:"1",key:"pay:1",amount:100,seed:{bal:0,free:0}});let a=await Promise.all([reserve(d,1),reserve(d,1)]);assert.equal(a.filter(x=>x.ok).length,1);assert.equal((await d.run("user",{uid:"1"})).user.bal,70);});
test("concurrent insufficient balance prevents second debit",async()=>{let d=setup();await d.run("credit",{uid:"1",key:"pay:1",amount:30,seed:{free:0}});let a=await Promise.all([reserve(d,1),reserve(d,2,{now:now+6000})]);assert.equal(a.filter(x=>x.ok).length,1);assert.equal((await d.run("user",{uid:"1"})).user.bal,0);});
test("payment credit idempotent",async()=>{let d=setup();await Promise.all([d.run("credit",{uid:"1",key:"payment",amount:100}),d.run("credit",{uid:"1",key:"payment",amount:100})]);assert.equal((await d.run("user",{uid:"1"})).user.bal,100);});
test("free reservation restored once",async()=>{let d=setup();let x=await reserve(d,1);assert.equal(x.job.kind,"free");await Promise.all([d.run("settle",{id:id(1),status:"failed",now}),d.run("settle",{id:id(1),status:"failed",now})]);assert.equal((await d.run("user",{uid:"1"})).user.free,1);assert.equal((await d.run("pending",{})).length,0);});
test("paid refund restored once",async()=>{let d=setup();await d.run("credit",{uid:"1",key:"p",amount:200});await reserve(d,1,{media:"video",price:170});await d.run("attach",{uid:"1",id:id(1),remote:"task"});await Promise.all([d.run("settle",{id:id(1),status:"failed"}),d.run("settle",{id:id(1),status:"failed"})]);assert.equal((await d.run("user",{uid:"1"})).user.bal,200);});
test("concurrent jobs stay separately tracked, ownership enforced",async()=>{let d=setup();await reserve(d,1,{uid:"1"});await reserve(d,2,{uid:"2"});assert.equal((await d.run("pending",{})).length,2);assert.equal(await d.run("get",{uid:"2",id:id(1)}),null);assert.equal((await d.run("history",{uid:"1"})).length,1);});
test("administrator bounded",async()=>{let d=setup();assert.ok((await reserve(d,1,{admin:true})).ok);assert.equal((await reserve(d,2,{admin:true})).reason,"rate");assert.ok((await reserve(d,3,{admin:true,now:now+6000})).ok);assert.equal((await reserve(d,4,{admin:true,now:now+12000})).reason,"rate");});
test("preview rejects generation and production webhook without credentials",async()=>{let env={PREVIEW_MODE:"1",GENERATION_ENABLED:"0"};for(const path of ["/api/generate","/api/video"]){let r=await worker.fetch(new Request("https://preview.example"+path,{method:"POST"}),env,{});assert.equal(r.status,503);}let r=await worker.fetch(new Request("https://preview.example/setup"),env,{});assert.equal(r.status,403);r=await worker.fetch(new Request("https://preview.example/webhook",{method:"POST"}),env,{});assert.equal(r.status,403);});
