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
