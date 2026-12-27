import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {chatConfig,normalizeChat} from "./chat.js";
import worker from "./worker.js";
import {GenerationLedger} from "./ledger.js";
class Memory{
  data=new Map();
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async transaction(fn){return fn(this);}
}
const make=()=>{
  const storage=new Memory();
  const env={PREVIEW_MODE:"0",ADMIN_ID:"99",BOT_TOKEN:"FAKE",AIHERE_API_KEY:"FAKE_API",CHAT_OWNER_TRIAL_ENABLED:"1",CHAT_MODEL:"test-model",CHAT_RESERVE_KOPEKS:"20",CHAT_DAILY_BUDGET_KOPEKS:"40",CHAT_TOTAL_BUDGET_KOPEKS:"60",CHAT_DAILY_REQUEST_LIMIT:"2",CHAT_TOTAL_REQUEST_LIMIT:"3"};
  const ledger=new GenerationLedger({storage},env);
  env.LEDGER={idFromName:()=>1,get:()=>({fetch:(_,init)=>ledger.fetch(new Request("https://ledger.test",init))})};
  return {storage,ledger,env};
};
const id="a".repeat(32),body={id,messages:[{role:"user",content:"Идея"}]};
function initData(id){
  const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id})});
  const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  const key=createHmac("sha256","WebAppData").update("FAKE").digest();
  p.set("hash",createHmac("sha256",key).update(check).digest("hex"));return p.toString();
}
const req=(env,user,payload)=>worker.fetch(new Request("https://example.test/api/chat",{method:payload?"POST":"GET",headers:{"X-Telegram-Init-Data":initData(user),"Content-Type":"application/json"},...(payload?{body:JSON.stringify(payload)}:{})}),env,{waitUntil(){}});
test("disabled by default, preview and invalid budgets fail closed",()=>{
  const {env}=make();assert.ok(chatConfig(env));
  for(const x of [{CHAT_OWNER_TRIAL_ENABLED:"0"},{PREVIEW_MODE:"1"},{AIHERE_API_KEY:""},{CHAT_TOTAL_BUDGET_KOPEKS:"0"},{CHAT_DAILY_REQUEST_LIMIT:"100"},{CHAT_RESERVE_KOPEKS:"41"},{CHAT_MODEL:"http://bad"}])assert.equal(chatConfig({...env,...x}),null);
});
test("input validates alternating roles, message length, history and request ID",()=>{
  assert.deepEqual(normalizeChat(body),body);
  for(const b of [{...body,id:"bad"},{...body,messages:[{role:"system",content:"inject"}]},{...body,messages:[{role:"user",content:"x".repeat(1501)}]},{...body,messages:[{role:"assistant",content:"x"}]},{...body,messages:[{role:"user",content:"x"},{role:"assistant",content:"y"}]}])assert.equal(normalizeChat(b),null);
});
test("atomic ledger guard blocks duplicates, concurrent, daily excess; failure pauses",async()=>{
  const {ledger,storage}=make(),uid="99",now=Date.now();
  assert.equal((await ledger.run("chat:reserve",{uid,id,now})).ok,true);
  assert.equal((await ledger.run("chat:reserve",{uid,id:"b".repeat(32),now})).ok,false);
  await ledger.run("chat:finish",{uid,id,now,outcome:"success",cost:10});
  assert.equal((await ledger.run("chat:reserve",{uid,id,now})).ok,false);
  const next="b".repeat(32);
  assert.equal((await ledger.run("chat:reserve",{uid,id:next,now})).ok,true);
  await ledger.run("chat:finish",{uid,id:next,now,outcome:"uncertain"});
  assert.equal((await ledger.run("chat:reserve",{uid,id:"c".repeat(32),now:now+86400000})).ok,false);
  const state=await storage.get("chat:owner-trial:v1");assert.equal(state.allocated,40);assert.equal(state.actual,10);assert.equal(state.paused,true);
});
test("mock provider only owner may submit, fixed model, no retry and no transcript in storage",async()=>{
  const {env,storage}=make();const original=globalThis.fetch,calls=[];
  globalThis.fetch=async (url,options)=>{
    assert.equal(url,"https://api.aihere.ru/api/v1/chats/completions");const d=JSON.parse(options.body);calls.push(d);
    assert.equal(d.model,"test-model");assert.equal(d.stream,false);assert.equal(d.max_tokens,512);assert.equal(options.headers.Authorization,"Bearer FAKE_API");
    return Response.json({model:"test-model",content:"Ответ",cost_rub:0.1});
  };
  try{
    assert.equal((await (await req({...env,PREVIEW_MODE:"1"},99)).json()).enabled,false);
    assert.equal((await req({...env,PREVIEW_MODE:"1"},99,body)).status,503);
    assert.equal((await req(env,123,body)).status,503);assert.equal(calls.length,0);
    const res=await req(env,99,{...body,model:"untrusted"});
    assert.equal(res.status,200);assert.equal((await res.json()).text,"Ответ");
    assert.equal(calls.length,1);assert.equal((await req(env,99,body)).status,409);assert.equal(calls.length,1);
    assert.ok(!JSON.stringify([...storage.data]).includes("Идея"));assert.ok(!JSON.stringify([...storage.data]).includes("Ответ"));
  }finally{globalThis.fetch=original;}
});
test("provider timeout/invalid response pauses requests; excessive reported cost also pauses",async()=>{
  const original=globalThis.fetch;
  try{
    for(const outcome of ["timeout","invalid","expensive"]){
      const {env,storage}=make();let calls=0;
      globalThis.fetch=async()=>{calls++;if(outcome==="timeout")throw Error("mock timeout");return Response.json({model:"test-model",content:"Ответ",cost_rub:outcome==="invalid"?null:1});};
      const r=await req(env,99,body);
      assert.equal(r.status,outcome==="expensive"?200:503);
      assert.equal((await storage.get("chat:owner-trial:v1")).paused,true);
      assert.equal((await req(env,99,{...body,id:"b".repeat(32)})).status,409);
      assert.equal(calls,1);
    }
  }finally{globalThis.fetch=original;}
});
