import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {API_LIMITS, CSP, boundedBytes, boundedForm, checkedImage, boundedJson, rateCommand} from "../security.js";
import worker from "../worker.js";
const token="TEST_ONLY";
const hmac=(k,m)=>createHmac("sha256",k).update(m).digest();
function auth(uid){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid})});const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");p.set("hash",hmac(hmac("WebAppData",token),check).toString("hex"));return p.toString();}
const req=(path,init={})=>new Request("https://mock.invalid"+path,init);
const context={waitUntil(){throw Error("unexpected external action")}};
test("security headers on static pages, unknown API and forbidden setup",async()=>{
 const env={ASSETS:{fetch:async()=>new Response("<html></html>",{headers:{"Content-Type":"text/html"}})}};
 for(const path of ["/","/docs.html","/api/unknown","/setup?key=test"]){
  const r=await worker.fetch(req(path),env,context);
  assert.equal(r.headers.get("content-security-policy"),CSP);
  assert.equal(r.headers.get("x-content-type-options"),"nosniff");
  assert.equal(r.headers.get("referrer-policy"),"no-referrer");
  assert.match(r.headers.get("strict-transport-security"),/max-age/);
  if(path.startsWith("/api/")||path.startsWith("/setup"))assert.equal(r.headers.get("cache-control"),"private, no-store");
  if(path.startsWith("/setup"))assert.equal(r.status,403);
 }
 assert.equal((await worker.fetch(req("/setup",{method:"POST"}),{WEBHOOK_SECRET:"test"},context)).status,403);
});
test("streamed and falsified body lengths cannot bypass cap",async()=>{
 for(const headers of [{},{"Content-Length":"1"}]){
  const body=new ReadableStream({start(c){c.enqueue(new Uint8Array(8));c.enqueue(new Uint8Array(8));c.close();}});
  await assert.rejects(boundedBytes(req("/x",{method:"POST",body,headers,duplex:"half"}),10),e=>e.status===413);
 }
 await assert.rejects(boundedJson(req("/x",{method:"POST",body:"{}",headers:{"Content-Type":"text/plain"}})),e=>e.status===415);
 await assert.rejects(boundedForm(req("/x",{method:"POST",body:"foo"})),e=>e.status===415);
});
test("declared image MIME must match file signature",async()=>{
 await assert.rejects(checkedImage(new Blob(["<html>"],{type:"image/jpeg"}),100),e=>e.status===415);
 await assert.rejects(checkedImage(new Blob([new Uint8Array([255,216,255,217])],{type:"image/png"}),100),e=>e.status===415);
 assert.equal((await checkedImage(new Blob([new Uint8Array([255,216,255,217])],{type:"image/jpeg"}),100)).type,"image/jpeg");
});
test("per-account and global limits enforce fixed windows",async()=>{
 const map=new Map(),tx={get:async k=>map.get(k),put:async(k,v)=>map.set(k,v)},now=600001;
 for(let i=0;i<API_LIMITS.sendfile[0];i++)assert((await rateCommand(tx,{uid:"101",action:"sendfile"},now)).ok);
 assert.equal((await rateCommand(tx,{uid:"101",action:"sendfile"},now)).ok,false);
 for(let i=API_LIMITS.sendfile[0];i<API_LIMITS.sendfile[1];i++)assert((await rateCommand(tx,{uid:String(i+200),action:"sendfile"},now)).ok);
 assert.equal((await rateCommand(tx,{uid:"999",action:"sendfile"},now)).ok,false);
 assert((await rateCommand(tx,{uid:"101",action:"sendfile"},now+60000)).ok);
});
test("consent must be authenticated, valid and current; preview never writes",async()=>{
 let writes=0;const env={BOT_TOKEN:token,LIMITS:{put:async()=>{writes++;}}};
 const call=(body,extra={})=>worker.fetch(req("/api/consent",{method:"POST",headers:{"Content-Type":"application/json","X-Telegram-Init-Data":auth(5)},body}),{...env,...extra},context);
 assert.equal((await call("{}")).status,400);
 assert.equal((await call("[" )).status,400);
 assert.equal((await call(JSON.stringify({v:"2026-12-08"}),{PREVIEW_MODE:"1"})).status,503);
 assert.equal(writes,0);
 assert.equal((await call(JSON.stringify({v:"2026-12-08"}))).status,200);
 assert.equal(writes,1);
});
test("preview disables sensitive endpoints even if mistakenly supplied a token",async()=>{
 for(const [path,method] of [["/api/history","GET"],["/api/me","GET"],["/api/sendfile","POST"],["/api/generate","POST"],["/api/video","POST"],["/webhook","POST"]]){
  const r=await worker.fetch(req(path,{method,headers:{"X-Telegram-Init-Data":auth(1)}}),{PREVIEW_MODE:"1",BOT_TOKEN:token,GENERATION_ENABLED:"1"},context);
  assert([403,503].includes(r.status),path);
 }
});
test("webhook rejects oversized authenticated stream before scheduling processing",async()=>{
 const r=await worker.fetch(req("/webhook",{method:"POST",headers:{"X-Telegram-Bot-Api-Secret-Token":"test","Content-Type":"application/json"},body:"x".repeat(262145)}),{WEBHOOK_SECRET:"test"},context);
 assert.equal(r.status,413);
});
test("CSP excludes unsafe inline scripts and permits Telegram web framing",()=>{
 assert.match(CSP,/script-src 'self' https:\/\/telegram\.org;/);
 assert.match(CSP,/frame-ancestors 'self' https:\/\/web\.telegram\.org/);
 assert(!CSP.includes("'unsafe-eval'"));
});

test("wallet availability is server-controlled, requires complete Stars config; no external calls",async()=>{
 const env={BOT_TOKEN:token,ADMIN_ID:"17",LIMITS:{get:async()=>null},LEDGER:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json({user:{bal:100,free:2,refs:0},freeAttemptsToday:0,freeAttemptsLimit:5})})},WEBHOOK_SECRET:"synthetic"};
 const call=(uid,extra={})=>worker.fetch(req("/api/me",{headers:{"X-Telegram-Init-Data":auth(uid)}}),{...env,...extra},context);
 for(const extra of [{},{STARS_PAYMENTS_ENABLED:"1"},{STARS_PAYMENTS_ENABLED:"1",STARS_PACKS_JSON:'{"100":0}'},{STARS_PAYMENTS_ENABLED:"0",STARS_PACKS_JSON:'{"100":10}'},{STARS_PAYMENTS_ENABLED:"1",STARS_PACKS_JSON:'{"100":10}',WEBHOOK_SECRET:""}]){
  const r=await call(5,extra);assert.equal(r.status,200);const d=await r.json();assert.equal(d.bal,100);assert.equal(d.payments_enabled,false);
 }
 const configured={STARS_PAYMENTS_ENABLED:"1",STARS_PACKS_JSON:'{"100":10}'};
 assert.equal((await (await call(5,configured)).json()).payments_enabled,true);
 assert.equal((await (await call(17,configured)).json()).payments_enabled,false);
 assert.equal((await call(5,{...configured,PREVIEW_MODE:"1"})).status,503);
});

test("Telegram menu routes serve the same studio index",async()=>{const urls=[];const env={ASSETS:{fetch:async r=>{urls.push(new URL(r.url).pathname);return new Response("studio");}}};for(const path of ["/","/app","/app/"]){const res=await worker.fetch(req(path),env,context);assert.equal(res.status,200);assert.equal(await res.text(),"studio");}assert.deepEqual(urls,["/index.html","/index.html","/index.html"]);});
test("isolated bot balance response never points to production if configured",async()=>{const env={BOT_TOKEN:token,LIMITS:{get:async()=>null},LEDGER:{idFromName:()=>1,get:()=>({fetch:async()=>Response.json({user:{bal:100,free:2,refs:0}})})},WEBHOOK_SECRET:"synthetic",STARS_PAYMENTS_ENABLED:"1",STARS_PACKS_JSON:'{"100":10}'};const call=async BOT_USERNAME=>(await worker.fetch(req("/api/me",{headers:{"X-Telegram-Init-Data":auth(5)}}),{...env,BOT_USERNAME},context)).json();const x=await call("IsolatedTest_bot");assert.equal(x.link,"https://t.me/IsolatedTest_bot?start=ref_5");assert.equal(x.topup_link,"https://t.me/IsolatedTest_bot?start=buy");assert.equal(x.payments_enabled,true);const invalid=await call("bad/url");assert.equal(invalid.link,null);assert.equal(invalid.topup_link,null);assert.equal(invalid.payments_enabled,false);});
