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

import {archiveEnabled,archiveResult,deleteArchived,MEDIA_RULES,objectKey} from "../media.js";
const id=n=>"test-media-request-"+String(n).padStart(6,"0");
class MockR2{
 objects=new Map();
 async head(k){const o=this.objects.get(k);return o?{size:o.bytes.length,httpMetadata:o.httpMetadata}:null;}
 async put(k,bytes,o){if(this.objects.has(k))return null;this.objects.set(k,{bytes:new Uint8Array(bytes),httpMetadata:o.httpMetadata});return this.head(k);}
 async get(k){const o=this.objects.get(k);return o?{...await this.head(k),body:new Response(o.bytes).body}:null;}
 async delete(k){this.objects.delete(k);}
}
function fixture(){
 const d=new GenerationLedger({storage:new MockStorage()},testBudget()),waits=[];
 const env={BOT_TOKEN:token,CYHUB_API_KEY:key,PREVIEW_MODE:"0",GENERATION_ENABLED:"1",MEDIA_STORAGE_ENABLED:"1",MEDIA_STORE:new MockR2(),LEDGER:{idFromName:()=>1,get:()=>({fetch:(url,opt)=>d.fetch(new Request(url,opt))})}};
 const call=(cmd,args={})=>d.run(cmd,args);
 const ctx={waitUntil:p=>waits.push(p)};
 async function api(path,uid=1,method="GET",body){return worker.fetch(new Request("https://mock.invalid"+path,{method,headers:{"X-Telegram-Init-Data":uid?auth(uid):"","Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}),env,ctx);}
 async function job(n,uid="1",media="photo"){
  const req={id:id(n),uid,price:30,media,now:Date.now()-100000+n*6000,seed:{free:0,bal:5000}};
  assert((await call("reserve",req)).ok);await call("enqueue",{id:req.id,uid,payload:{model:"banana_pro",settings:{prompt:"Synthetic"}}});
  const j=await call("claim");await call("attach",{id:j.id,attempt:j.attempt,remote:"remote-"+n});return {...j,status:"running"};
 }
 const photo=()=>new Response(new Uint8Array([255,216,255,217]),{headers:{"Content-Type":"image/jpeg"}});
 async function tick(){await worker.scheduled({},env,ctx);await Promise.all(waits.splice(0));}
 return {d,env,call,api,job,photo,tick};
}
test("private archive end-to-end scheduler, other user denied, favorite, delete and no provider fallback",async()=>{
 const f=fixture(),j=await f.job(1),old=globalThis.fetch;let calls=0;
 globalThis.fetch=async (url)=>{calls++;assert.equal(new URL(String(url)).hostname,"api.cyhub.ai");return String(url).includes("/artifacts/")?f.photo():Response.json({status:"succeeded",result:{artifacts:[{index:0}]}});};
 try{
  await f.tick();assert.equal(calls,2);assert.equal((await f.call("get",{id:j.id,uid:"1"})).archive,"ready");
  const list=await (await f.api("/api/media")).json();assert.equal(list.items.length,1);assert.equal(list.used.bytes,4);
  assert.equal((await f.api("/api/media",2)).status,200);assert.equal((await (await f.api("/api/media",2)).json()).items.length,0);
  assert.equal((await f.api("/api/media?id="+j.id,2)).status,404);assert.equal((await f.api("/api/media?id="+j.id,2,"DELETE")).status,404);
  assert.equal((await f.api("/api/media?id="+j.id,0)).status,401);
  const favorite=await f.api("/api/media/favorite?id="+j.id,1,"POST",{favorite:true});assert.equal((await favorite.json()).item.favorite,true);
  const file=await f.api("/api/task?id="+j.id);assert.equal(file.status,200);assert.equal(file.headers.get("cache-control"),"private, no-store");assert.equal((await file.arrayBuffer()).byteLength,4);assert.equal(calls,2);
  assert.equal((await f.api("/api/media?id="+j.id,1,"DELETE")).status,200);
  assert.equal((await f.api("/api/task?id="+j.id)).status,410);assert.equal(calls,2);assert.equal(f.env.MEDIA_STORE.objects.size,0);
  assert.equal((await (await f.api("/api/media")).json()).used.bytes,0);
  assert.equal((await f.api("/api/media?id="+j.id,1,"DELETE")).status,200);
 }finally{globalThis.fetch=old;}
});
test("duplicate concurrent archive is atomic; deletion retry releases quota exactly once",async()=>{
 const f=fixture(),j=await f.job(1);
 assert.deepEqual(await Promise.all([archiveResult(f.env,f.call,j,f.photo()),archiveResult(f.env,f.call,j,f.photo())]),["ready","ready"]);
 assert.equal((await f.call("media:list",{uid:"1"})).used.bytes,4);
 let original=f.env.MEDIA_STORE.delete;f.env.MEDIA_STORE.delete=async()=>{throw Error("temporary");};
 assert.equal((await f.api("/api/media?id="+j.id,1,"DELETE")).status,503);
 assert.equal((await f.call("media:list",{uid:"1"})).used.bytes,4);
 f.env.MEDIA_STORE.delete=original;
 assert.equal((await f.api("/api/media?id="+j.id,1,"DELETE")).status,200);
 assert.equal((await f.call("media:list",{uid:"1"})).used.bytes,0);
 assert.equal(await archiveResult(f.env,f.call,j,f.photo()),"removed");
});
test("size, format and user limits enforced before writing; preview remains off",async()=>{
 const f=fixture(),j=await f.job(1);
 assert.equal(await archiveResult(f.env,f.call,j,new Response("not a photo",{headers:{"Content-Type":"image/jpeg"}})),"unsupported");
 assert.equal(await archiveResult(f.env,f.call,j,new Response("x",{headers:{"Content-Type":"image/jpeg","Content-Length":String(MEDIA_RULES.maxBytes+1)}})),"unsupported");
 assert.equal(f.env.MEDIA_STORE.objects.size,0);
 for(let n=1;n<=5;n++){
  const cur=n===1?j:await f.job(n);
  const m=await f.call("media:reserve",{id:cur.id,uid:"1",bytes:MEDIA_RULES.maxBytes,type:"image/jpeg"});
  assert.equal(m.state,n===5?"limited":"writing");
  await f.call("settle",{id:cur.id,status:"succeeded",expectedStatus:"running"});
 }
 assert.equal((await f.call("media:list",{uid:"1"})).used.bytes,4*MEDIA_RULES.maxBytes);
 f.env.PREVIEW_MODE="1";assert.equal(archiveEnabled(f.env),false);assert.equal((await f.api("/api/media")).status,503);
});
test("expired archive is invisible and its quota released by cleanup",async()=>{
 const f=fixture(),j=await f.job(1),now=Date.now()-MEDIA_RULES.retentionMs-120000;
 const m=await f.call("media:reserve",{id:j.id,uid:"1",bytes:4,type:"image/jpeg",now});
 await f.env.MEDIA_STORE.put(objectKey(m),new Uint8Array([255,216,255,217]),{httpMetadata:{contentType:"image/jpeg"}});
 await f.call("media:ready",{id:j.id,uid:"1",now:now+1});
 assert.equal((await f.api("/api/media?id="+j.id)).status,410);
 assert.equal((await f.call("media:list",{uid:"1"})).items.length,0);
 f.env.GENERATION_ENABLED="0";await f.tick();
 assert.equal(f.env.MEDIA_STORE.objects.size,0);assert.equal((await f.call("media:list",{uid:"1"})).used.bytes,0);
});
