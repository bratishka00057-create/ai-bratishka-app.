import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {GenerationLedger} from "./ledger.js";
import worker from "./worker.js";
class Memory{
  data=new Map();
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async list({prefix="",startAfter="",limit=100}={}){return new Map([...this.data].filter(([k])=>k.startsWith(prefix)&&k>startAfter).sort(([a],[b])=>a.localeCompare(b)).slice(0,limit).map(([k,v])=>[k,structuredClone(v)]));}
  async transaction(fn){return fn(this);}
}
async function make(){
  const storage=new Memory();
  const env={PREVIEW_MODE:"0",ADMIN_USER_CONTROLS_ENABLED:"1",ADMIN_ID:"99",BOT_TOKEN:"FAKE"};
  const ledger=new GenerationLedger({storage},env);
  env.LEDGER={idFromName:()=>1,get:()=>({fetch:(_,init)=>ledger.fetch(new Request("https://ledger.test",init))})};
  await storage.put("user:123",{bal:120,free:2,refs:1});
  return {storage,ledger,env};
}
function signed(id){
  const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id})});
  const data=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  const key=createHmac("sha256","WebAppData").update("FAKE").digest();
  p.set("hash",createHmac("sha256",key).update(data).digest("hex"));return p.toString();
}
const req=(env,user,payload,query="")=>worker.fetch(new Request("https://example.test/api/admin/accounts"+query,{method:payload===undefined?"GET":"POST",headers:{"X-Telegram-Init-Data":user?signed(user):"","Content-Type":"application/json"},...(payload===undefined?{}:{body:JSON.stringify(payload)})}),env,{waitUntil(){}});
const op=(over={})=>({uid:"123",actor:"99",action:"credit",amount:25,reason:"Тест",id:"a".repeat(32),...over});
test("Preview and flag disabled; only verified owner; never disclose real user data",async()=>{
  const {env,ledger}=await make();
  assert.equal((await req({...env,PREVIEW_MODE:"1"},99)).status,503);
  assert.equal((await req({...env,ADMIN_USER_CONTROLS_ENABLED:"0"},99,op())).status,503);
  assert.equal((await req(env,null)).status,401);
  assert.equal((await req(env,123)).status,403);
  assert.equal((await req(env,123,op())).status,403);
  assert.equal((await req(env,99)).status,200);
  assert.equal((await ledger.run("admin:account-change",op({actor:"123"}))).error,"disabled");
});
test("lookup existing only, paginated, no creation of unknown accounts",async()=>{
  const {ledger,storage}=await make();
  assert.deepEqual((await ledger.run("admin:accounts",{actor:"99",uid:"456"})).users,[]);
  assert.equal(await storage.get("user:456"),undefined);
  for(let i=1000;i<1025;i++)await storage.put("user:"+i,{bal:0,free:0});
  const p=await ledger.run("admin:accounts",{actor:"99"});
  assert.equal(p.users.length,20);assert.ok(p.next);
  const p2=await ledger.run("admin:accounts",{actor:"99",after:p.next});
  assert.equal(p2.users.length,6);assert.ok(!p2.next);
});
test("credit and debit audited and exactly once; conflicting request rejected",async()=>{
  const {ledger,storage}=await make();
  let r=await ledger.run("admin:account-change",op());assert.equal(r.user.bal,145);
  r=await ledger.run("admin:account-change",op());assert.equal(r.duplicate,true);assert.equal(r.user.bal,145);
  assert.equal((await ledger.run("admin:account-change",op({amount:100}))).error,"conflict");
  r=await ledger.run("admin:account-change",op({id:"b".repeat(32),action:"debit",amount:45}));assert.equal(r.user.bal,100);
  const audit=await storage.get("admin:user-op:v1:"+"b".repeat(32));assert.equal(audit.before,145);assert.equal(audit.after,100);assert.equal(audit.actor,"99");
  assert.equal((await storage.get("admin:metrics:v1")).manualDebitsRub,45);
});
test("invalid or unsafe balances are never mutated",async()=>{
  const {ledger,storage}=await make();
  for(const [changes,reason] of [[{uid:"99"},"invalid"],[{uid:"888"},"not_found"],[{amount:0},"amount"],[{amount:15001},"amount"],[{reason:" "},"reason"],[{action:"debit",amount:121},"insufficient"]]){
    assert.equal((await ledger.run("admin:account-change",op(changes))).error,reason);
  }
  await storage.put("active:123",1);assert.equal((await ledger.run("admin:account-change",op())).error,"balance_review");
  await storage.put("active:123",0);await storage.put("user:123",{bal:120,free:2,starsPaymentReview:true});assert.equal((await ledger.run("admin:account-change",op())).error,"balance_review");assert.equal((await storage.get("user:123")).bal,120);
});
test("blocking prevents new reservation before balance or free credit changes; owner unblock",async()=>{
  const {ledger,storage}=await make();
  assert.equal((await ledger.run("admin:account-change",op({action:"block"}))).user.blocked,true);
  const r=await ledger.run("reserve",{uid:"123",id:"r".repeat(32),price:30,media:"photo"});
  assert.equal(r.reason,"blocked");assert.equal((await storage.get("user:123")).free,2);
  assert.equal((await ledger.run("admin:account-change",op({action:"unblock",id:"c".repeat(32)}))).user.blocked,false);
});
