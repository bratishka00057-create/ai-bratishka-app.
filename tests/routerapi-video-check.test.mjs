import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import {GenerationLedger} from "../ledger.js";
import {VIDEO_CANDIDATES,readVideoCatalog} from "../routerapi-video-check.js";
const wan=VIDEO_CANDIDATES[0],cfg={PREVIEW_MODE:"1",GENERATION_ENABLED:"0",ROUTERAPI_API_KEY:"fake-key"};
const req=(method="GET")=>new Request("https://preview.invalid/api/routerapi-video-status",{method});
function ledgerEnv(){
  const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async f=>f(storage)};
  const ledger=new GenerationLedger({storage},cfg);
  return {...cfg,LEDGER:{idFromName:()=>1,get:()=>({fetch:async(url,init)=>{const {cmd,...a}=JSON.parse(init.body);return Response.json(await ledger.run(cmd,a));}})}};
}
test("fixed read-only model check, public output allowlisted and cache prevents repeat provider calls",async()=>{
  const old=globalThis.fetch;let calls=0;
  globalThis.fetch=async(url,init)=>{
    ++calls;assert.equal(init.method,"GET");assert.equal(init.redirect,"manual");assert.equal(init.headers.Authorization,"Bearer fake-key");assert(!init.body);
    if(calls===1){assert.equal(url,"https://routerapi.ru/api/v1/models");return Response.json({data:[{id:wan,private:"secret"},{id:VIDEO_CANDIDATES[1]},{id:"arbitrary-private-model"}],key:"fake-key"});}
    assert.equal(url,"https://routerapi.ru/api/v1/models/alibaba/wan-3.0/endpoints");
    return Response.json({model_id:wan,variants:[{tag:"alibaba",private:"secret"},{tag:"unknown-upstream"}]});
  };
  try{
    const env=ledgerEnv();
    for(const bad of [{PREVIEW_MODE:"0"},{GENERATION_ENABLED:"1"},{GENERATION_ENABLED:undefined},{ROUTERAPI_API_KEY:""}])assert.notEqual((await worker.fetch(req(),{...env,...bad},{})).status,200);
    assert.equal((await worker.fetch(req("POST"),env,{})).status,405);
    assert.equal(calls,0);
    const r=await worker.fetch(req(),env,{}),d=await r.json();assert.equal(r.status,200);assert.equal(d.status,"catalog_read");assert.equal(d.generationEnabled,false);assert.equal(d.models[0].listed,true);assert.equal(d.models[2].listed,false);assert.deepEqual(d.wan.tags,["alibaba"]);assert.equal(d.wan.status,"listed");assert(!/fake-key|secret|arbitrary-private|unknown-upstream/.test(JSON.stringify(d)));
    const again=await (await worker.fetch(req(),env,{})).json();assert.equal(again.cached,true);assert.equal(calls,2);
  }finally{globalThis.fetch=old;}
});
test("no inferred availability when provider returns 502, redirects or invalid data",async()=>{
  const old=globalThis.fetch;
  try{
    for(const status of [302,502]){globalThis.fetch=async()=>new Response("private",{status});const d=await readVideoCatalog(cfg);assert.equal(d.status,"catalog_error");assert.equal(d.httpStatus,status);assert(d.models.every(m=>m.listed===null));}
    globalThis.fetch=async()=>Response.json({not_data:[]});assert.equal((await readVideoCatalog(cfg)).status,"unexpected_response");
    globalThis.fetch=async()=>Response.json({data:[{id:wan}]});const d=await readVideoCatalog(cfg);assert.equal(d.wan.status,"unexpected_response");assert.deepEqual(d.wan.tags,[]);
  }finally{globalThis.fetch=old;}
});
