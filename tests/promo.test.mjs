import test from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import {GenerationLedger} from "../ledger.js";
import {promoConfig} from "../promo.js";
import {normalizeCampaign} from "../public/promo-rules.js";
import {createPromoDemo} from "../public/promo-demo.js";
import {testBudget} from "./budget-fixture.mjs";
import worker from "../worker.js";
class Storage {
 data=new Map(); chain=Promise.resolve();
 async get(k){return structuredClone(this.data.get(k));}
 async put(k,v){this.data.set(k,structuredClone(v));}
 async delete(k){this.data.delete(k);}
 async list({prefix="",limit=100,reverse=false}){let l=[...this.data.keys()].filter(k=>k.startsWith(prefix)).sort();if(reverse)l.reverse();return new Map(l.slice(0,limit).map(k=>[k,structuredClone(this.data.get(k))]));}
 transaction(fn){const run=this.chain.then(async()=>{let snapshot=structuredClone(this.data);try{return await fn(this);}catch(e){this.data=snapshot;throw e;}});this.chain=run.catch(()=>{});return run;}
}
const now=Date.UTC(2026,11,28), token="TEST_ONLY";
const input={code:"BLOG-TEST",label:"Блогер",reward:1,limit:10,days:2};
function setup(extra={}){
 const env={...testBudget(),PREVIEW_MODE:"0",PROMO_ENABLED:"1",PROMO_TOTAL_CREDIT_CAP:"10",ADMIN_ID:"17",BOT_TOKEN:token,...extra};
 const d=new GenerationLedger({storage:new Storage()},env);
 const run=(cmd,args={})=>d.run(cmd,{now,...args});
 const create=(args={})=>run("promo:create",{actor:"17",...input,...args});
 const redeem=(uid="1",args={})=>run("promo:redeem",{uid,code:input.code,...args});
 return {env,d,run,create,redeem};
}
test("promo requires explicit enable and bounded cap; Preview hard disabled",async()=>{
 for(const extra of [{PROMO_ENABLED:"0"},{PROMO_TOTAL_CREDIT_CAP:""},{PROMO_TOTAL_CREDIT_CAP:"10001"},{ADMIN_ID:""},{PREVIEW_MODE:"1"}]){
 const s=setup(extra);assert.equal(promoConfig(s.env),null);assert.equal((await s.create()).error,"disabled");assert.equal((await s.redeem()).error,"disabled");}
});
test("strict validation, admin authorization, immutable idempotent campaigns",async()=>{
 const s=setup();for(const extra of [{code:"КОД-1"},{reward:4},{limit:1001},{days:91},{reward:"1"},{label:""}])assert.equal(normalizeCampaign({...input,...extra}),null);
 assert.equal((await s.create({actor:"1"})).error,"forbidden");assert.equal((await s.run("promo:list",{actor:"1"})).error,"forbidden");
 assert((await s.create()).ok);assert((await s.create({code:"blog-test"})).duplicate);assert.equal((await s.create({reward:2})).error,"conflict");
 assert.equal((await s.redeem("17")).error,"forbidden");
});
test("concurrent duplicate credits only once, no rubles credited",async()=>{
 const s=setup();await s.run("user",{uid:"1",seed:{free:0,bal:81,refs:0}});await s.create();
 const r=await Promise.all(Array.from({length:20},()=>s.redeem()));
 assert.equal(r.filter(x=>x.ok&&!x.duplicate).length,1);assert.equal(r.filter(x=>x.duplicate).length,19);
 const u=(await s.run("user",{uid:"1"})).user;assert.equal(u.free,1);assert.equal(u.bal,81);
 const report=await s.run("promo:list",{actor:"17"});assert.equal(report.issued,1);assert.equal(report.campaigns[0].used,1);
});
test("atomic campaign and global caps during concurrent redemption",async()=>{
 const s=setup({PROMO_TOTAL_CREDIT_CAP:"5"});await s.create({limit:2,reward:2});
 const r=await Promise.all(Array.from({length:10},(_,i)=>s.redeem(String(i+1))));
 assert.equal(r.filter(x=>x.ok).length,2);
 await s.create({code:"NEXT-CODE",reward:2});
 assert.equal((await s.redeem("20",{code:"NEXT-CODE"})).error,"global_cap");
 const report=await s.run("promo:list",{actor:"17"});assert.equal(report.issued,4);
});
test("lifetime per-account cap, pause/resume, expiry and retry receipt",async()=>{
 const s=setup();await s.create({reward:3});await s.create({code:"NEXT-CODE"});
 assert((await s.redeem()).ok);assert.equal((await s.redeem("1",{code:"NEXT-CODE"})).error,"account_cap");
 const state=(active,t=now)=>s.run("promo:state",{actor:"17",code:input.code,active,now:t});
 assert((await state(false)).ok);assert.equal((await s.redeem("2")).error,"unavailable");assert((await s.redeem()).duplicate);
 assert((await state(true)).ok);assert((await s.redeem("2")).ok);
 assert.equal((await s.redeem("3",{now:now+2*86400000})).error,"unavailable");assert.equal((await state(true,now+2*86400000)).error,"unavailable");
});
test("demo only uses local storage; reload preserves receipt, demo seed can be activated",()=>{
 const data=new Map(),storage={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)};
 const d=createPromoDemo(storage,()=>now);assert(d.redeem("demo-start").ok);assert(d.redeem("DEMO-START").duplicate);assert.equal(d.report().issued,1);
 const d2=createPromoDemo(storage,()=>now);assert(d2.redeem("DEMO-START").duplicate);assert.equal(d2.report().campaigns[0].used,1);
 assert(d2.create(input).ok);assert(d2.state(input.code,false).ok);assert.equal(d2.redeem(input.code).error,"unavailable");assert(d2.state(input.code,true).ok);assert(d2.redeem(input.code).ok);
});
const hmac=(k,m)=>createHmac("sha256",k).update(m).digest();
function auth(uid){const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id:uid})});const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");p.set("hash",hmac(hmac("WebAppData",token),check).toString("hex"));return p.toString();}
test("HTTP authorization, identity cannot be spoofed, Preview denies routes",async()=>{
 const s=setup();const env=s.env;env.LEDGER={idFromName:()=>1,get:()=>({fetch:(url,opt)=>s.d.fetch(new Request(url,opt))})};env.LIMITS={get:async()=>null,put:async()=>{}};
 const req=(path,uid,body,method=body?"POST":"GET")=>worker.fetch(new Request("https://mock.invalid"+path,{method,headers:{"X-Telegram-Init-Data":uid?auth(uid):"","Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}),env,{});
 const a="/api/admin/promos",u="/api/promo";
 assert.equal((await req(a,0)).status,401);assert.equal((await req(a,1)).status,403);
 assert.equal((await req(a,17,{action:"create",actor:"1",...input})).status,200);
 assert.equal((await req(u,17,{code:input.code})).status,403);
 assert.equal((await req(u,1,{code:input.code,uid:"99"})).status,200);
 assert.equal((await s.run("user",{uid:"1"})).user.free,2);
 assert.equal((await s.run("user",{uid:"99"})).user.free,1);
 assert.equal((await req(u,1)).status,405);env.PREVIEW_MODE="1";
 assert.equal((await req(a,17)).status,503);assert.equal((await req(u,1,{code:input.code})).status,503);
});
test("blocked account cannot claim bonus; invalid or exhausted codes never credit",async()=>{
 const s=setup();await s.create({limit:1});await s.d.storage.put("admin:block:v1:2",{blocked:true});
 assert.equal((await s.redeem("2")).error,"unavailable");assert.equal((await s.redeem("3",{code:"UNKNOWN"})).error,"unavailable");
 assert((await s.redeem("1")).ok);assert.equal((await s.redeem("3")).error,"unavailable");assert.equal((await s.run("promo:list",{actor:"17"})).issued,1);
});
