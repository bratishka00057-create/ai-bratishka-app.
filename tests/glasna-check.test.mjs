import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";
import {GenerationLedger} from "../ledger.js";
import {readGlasna} from "../glasna-check.js";
const cfg={PREVIEW_MODE:"1",GENERATION_ENABLED:"0",GLASNA_API_KEY:"fake-key"};
const request=(method="GET")=>new Request("https://preview.invalid/api/glasna-status?model=unsafe",{method});
function ledgerEnv(){
  const map=new Map(),storage={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v),transaction:async f=>f(storage)};
  const ledger=new GenerationLedger({storage},cfg);
  return {...cfg,LEDGER:{idFromName:()=>1,get:()=>({fetch:async(url,init)=>{const {cmd,...a}=JSON.parse(init.body);return Response.json(await ledger.run(cmd,a));}})}};
}
test("fixed free estimate and key probe only; no secret or balance output; globally cached",async()=>{
  const old=globalThis.fetch;let calls=0;
  globalThis.fetch=async(url,init)=>{
    ++calls;assert.equal(init.redirect,"manual");
    if(calls===1){assert.equal(url,"https://business.glasna.ru/v1/balance");assert.equal(init.method,"GET");assert.equal(init.headers.Authorization,"Bearer fake-key");return Response.json({balance_rub:123.45,key:"fake-key"});}
    assert.equal(url,"https://business.glasna.ru/v1/estimate");assert.equal(init.method,"POST");assert(!init.headers.Authorization);assert.deepEqual(JSON.parse(init.body),{model:"wan-3.0",kind:"video",duration:5,input_seconds:12,aspect_ratio:"9:16",resolution:"720p"});return Response.json({estimated_cost_rub:156.1,balance_rub:123.45,private:"secret"});
  };
  try{
    const env=ledgerEnv();
    for(const bad of [{PREVIEW_MODE:"0"},{GENERATION_ENABLED:"1"},{GENERATION_ENABLED:undefined},{GLASNA_API_KEY:""}])assert.notEqual((await worker.fetch(request(),{...env,...bad},{})).status,200);
    assert.equal((await worker.fetch(request("POST"),env,{})).status,405);assert.equal(calls,0);
    const r=await worker.fetch(request(),env,{}),d=await r.json();assert.equal(r.status,200);assert.equal(d.status,"connected");assert.equal(d.estimateRub,156.1);assert.equal(d.generationEnabled,false);assert(!/fake-key|balance_rub|123.45|secret/.test(JSON.stringify(d)));
    assert.equal((await (await worker.fetch(request(),env,{})).json()).cached,true);assert.equal(calls,2);
  }finally{globalThis.fetch=old;}
});
test("reject upstream redirects and never infer quote on invalid response",async()=>{
  const old=globalThis.fetch;
  try{
    globalThis.fetch=async()=>new Response("private",{status:302});
    assert.equal((await readGlasna(cfg)).status,"provider_unavailable");
    globalThis.fetch=async(url)=>url.endsWith("/balance")?Response.json({}):Response.json({estimated_cost_rub:"fake-key"});
    const d=await readGlasna(cfg);assert.equal(d.status,"connected");assert.equal(d.estimateRub,null);
  }finally{globalThis.fetch=old;}
});
