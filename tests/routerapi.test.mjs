import test from "node:test";
import assert from "node:assert/strict";
import {chatConfig,callChatProvider,chatCommand} from "../chat.js";
import {ROUTER_MODELS,routerChatRequest,parseRouterChat} from "../routerapi.js";
const env={CHAT_PROVIDER:"routerapi",CHAT_OWNER_TRIAL_ENABLED:"1",ROUTERAPI_API_KEY:"fake-key",BOT_TOKEN:"fake-bot",ADMIN_ID:"17",LEDGER:{},CHAT_MODEL:ROUTER_MODELS.chat[0],CHAT_PROVIDER_TAG:"test-route",CHAT_RESERVE_KOPEKS:"100",CHAT_DAILY_BUDGET_KOPEKS:"200",CHAT_TOTAL_BUDGET_KOPEKS:"300",CHAT_DAILY_REQUEST_LIMIT:"2",CHAT_TOTAL_REQUEST_LIMIT:"3"};
const messages=[{role:"user",content:"Write an original scenario."}];
const reply={model:env.CHAT_MODEL,provider:env.CHAT_PROVIDER_TAG,choices:[{message:{content:"Draft scenario"}}],usage:{cost:.33}};
test("preview and incomplete/legacy/unapproved configurations fail closed",()=>{
  assert(chatConfig(env));
  for (const extra of [{PREVIEW_MODE:"1"},{CHAT_OWNER_TRIAL_ENABLED:"0"},{ROUTERAPI_API_KEY:""},{CHAT_PROVIDER:"aihere"},{CHAT_PROVIDER_TAG:""},{CHAT_MODEL:"arbitrary/model"},{CHAT_DAILY_BUDGET_KOPEKS:"0"}]) assert.equal(chatConfig({...env,...extra}),null);
});
test("request has approved model, pinned route and capped tokens, no automatic fallback",()=>{
  const cfg=chatConfig(env);assert.deepEqual(routerChatRequest(cfg,messages,512),{model:env.CHAT_MODEL,provider:{only:["test-route"]},messages,stream:false,max_tokens:512});
  assert.throws(()=>routerChatRequest({...cfg,model:"unapproved"},messages,512));assert.throws(()=>routerChatRequest(cfg,messages,513));
});
test("billing, model and provider must match; no guessed cost",()=>{
  const cfg=chatConfig(env);assert.deepEqual(parseRouterChat(reply,cfg),{text:"Draft scenario",cost:33});
  for(const extra of [{model:"other"},{provider:"other"},{usage:{}},{usage:{cost:"0.33"}},{usage:{cost:-1}},{choices:[]}])assert.throws(()=>parseRouterChat({...reply,...extra},cfg));
});
test("mock only: approved owner trial uses RouterAPI and preview never calls it",async()=>{
  const old=globalThis.fetch;let calls=0;
  globalThis.fetch=async(url,init)=>{calls++;assert.equal(url,"https://routerapi.ru/api/v1/chat/completions");assert.equal(init.redirect,"error");assert.equal(init.headers.Authorization,"Bearer fake-key");assert.equal(JSON.parse(init.body).model,env.CHAT_MODEL);return Response.json(reply);};
  try{const cfg=chatConfig(env);await assert.rejects(callChatProvider({...env,PREVIEW_MODE:"1"},cfg,messages));assert.equal(calls,0);assert.deepEqual(await callChatProvider(env,cfg,messages),{text:"Draft scenario",cost:33});assert.equal(calls,1);}finally{globalThis.fetch=old;}
});
test("uncertain request, over-budget cost, and duplicate requests keep spending blocked",async()=>{
  for(const outcome of [{outcome:"uncertain"},{outcome:"success",cost:101}]){
    const map=new Map(),tx={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v)},id="a".repeat(32),uid="17";
    assert.equal((await chatCommand(tx,"chat:reserve",{id,uid},0,env)).ok,true);
    assert.equal((await chatCommand(tx,"chat:reserve",{id,uid},0,env)).ok,false);
    assert.equal((await chatCommand(tx,"chat:finish",{id,uid,...outcome},1,env)).paused,true);
    assert.equal((await chatCommand(tx,"chat:reserve",{id:"b".repeat(32),uid},2,env)).ok,false);
  }
});

test("read-only probe: no external call outside preview or on cooldown; only status returned",async()=>{
  const {default:worker}=await import("../worker.js");
  const old=globalThis.fetch;let calls=0,allowed=true;
  const env={PREVIEW_MODE:"1",ROUTERAPI_API_KEY:"fake-key",GENERATION_ENABLED:"0",LEDGER:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:allowed})})}};
  const req=()=>new Request("https://preview.invalid/api/routerapi-status");
  globalThis.fetch=async(url,init)=>{calls++;assert.equal(url,"https://routerapi.ru/api/v1/key");assert.equal(init.method,"GET");assert.equal(init.redirect,"manual");return Response.json({balance:999,key:"fake-key"});};
  try{
    assert.equal((await worker.fetch(req(),{...env,PREVIEW_MODE:"0"},{})).status,404);
    assert.equal((await worker.fetch(req(),{...env,ROUTERAPI_API_KEY:""},{})).status,503);
    assert.equal(calls,0);
    const ok=await worker.fetch(req(),env,{});assert.equal(ok.status,200);const report=await ok.json();assert.equal(report.version,"routerapi-preview-20261230.3");assert.equal(report.status,"connected");assert.equal(report.httpStatus,200);assert.equal(report.reason,"ok");assert.equal(report.cached,false);assert(!JSON.stringify(report).includes("fake-key"));
    allowed=false;assert.equal((await worker.fetch(req(),env,{})).status,429);assert.equal(calls,1);
  }finally{globalThis.fetch=old;}
});
test("global probe reservation allows only one read per five minutes",async()=>{
  const {GenerationLedger}=await import("../ledger.js");
  const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async f=>f(storage)};
  const ledger=new GenerationLedger({storage},{PREVIEW_MODE:"1",ROUTERAPI_API_KEY:"fake-key"});
  assert.deepEqual(await ledger.run("routerapi:probe",{now:1000}),{ok:true,attempt:1000});
  assert.deepEqual(await ledger.run("routerapi:probe",{now:2000}),{ok:false,result:null,retryAfter:299});
  assert.deepEqual(await ledger.run("routerapi:probe:finish",{now:2500,attempt:1000,result:{status:"provider_unavailable",reason:"payment_required",httpStatus:402,secret:"not retained"}}),{ok:true});
  assert.deepEqual(await ledger.run("routerapi:probe",{now:3000}),{ok:false,result:{status:"provider_unavailable",reason:"payment_required",httpStatus:402,checkedAt:2500,attempt:1000},retryAfter:298});
  assert.deepEqual(await ledger.run("routerapi:probe",{now:301000}),{ok:true,attempt:301000});
  assert.equal((await ledger.run("routerapi:probe:finish",{now:301001,attempt:1000,result:{status:"connected",reason:"ok",httpStatus:200}})).ok,false);
});
test("probe reports HTTP/redirect/timeout without exposing response content or following redirects",async()=>{
  const {default:worker}=await import("../worker.js"),old=globalThis.fetch;
  const env={PREVIEW_MODE:"1",ROUTERAPI_API_KEY:"fake-key",LEDGER:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json({ok:true})})}};
  const req=()=>new Request("https://preview.invalid/api/routerapi-status");
  try{
    for(const [code,reason] of [[302,"redirect"],[401,"rejected"],[402,"payment_required"],[429,"rate_limited"],[503,"upstream_http"],[200,"unexpected_response"]]){
      globalThis.fetch=async()=>new Response("secret",{status:code,headers:{Location:"https://other.invalid/private"}});
      const r=await worker.fetch(req(),env,{});assert.equal(r.status,503);const d=await r.json();assert.equal(d.httpStatus,code);assert.equal(d.reason,reason);assert(!JSON.stringify(d).includes("secret"));assert(!JSON.stringify(d).includes("other.invalid"));
    }
    globalThis.fetch=async()=>{throw new DOMException("private detail","TimeoutError");};
    const d=await (await worker.fetch(req(),env,{})).json();assert.equal(d.reason,"timeout");assert(!JSON.stringify(d).includes("private detail"));
  }finally{globalThis.fetch=old;}
});
