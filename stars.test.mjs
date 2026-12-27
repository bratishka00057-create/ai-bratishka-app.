import {test} from "node:test";
import assert from "node:assert/strict";
import {createHmac} from "node:crypto";
import worker from "./worker.js";
import {GenerationLedger} from "./ledger.js";
import {starsPacks,parseInvoice,invoicePayload} from "./stars.js";
class Memory {
  data=new Map();
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async transaction(fn){return fn(this);}
  async list({prefix="",reverse=false,limit=100}={}){const keys=[...this.data.keys()].filter(k=>k.startsWith(prefix)).sort();if(reverse)keys.reverse();return new Map(keys.slice(0,limit).map(k=>[k,structuredClone(this.data.get(k))]));}
}
const make=()=>{
  const storage=new Memory();
  const env={PREVIEW_MODE:"0",STARS_PAYMENTS_ENABLED:"1",STARS_PACKS_JSON:'{"100":50}',BOT_TOKEN:"FAKE",WEBHOOK_SECRET:"FAKE_SECRET"};
  const ledger=new GenerationLedger({storage},env);
  env.LEDGER={idFromName:()=>1,get:()=>({fetch:(_,init)=>ledger.fetch(new Request("https://ledger.test",{...init}))})};
  return {storage,ledger,env};
};
const id="a".repeat(32), uid="123", now=Date.now();
const base={id,uid,stars:50,currency:"XTR"};
test("Preview and missing or malformed pricing always disable invoices",()=>{
  const {env}=make();
  assert.deepEqual(starsPacks(env),[{credit:100,stars:50}]);
  for(const x of [{PREVIEW_MODE:"1"},{STARS_PAYMENTS_ENABLED:"0"},{STARS_PACKS_JSON:""},{STARS_PACKS_JSON:'{"100":0}'},{STARS_PACKS_JSON:'{"100":2.5}'},{STARS_PACKS_JSON:'{"999":30}'},{WEBHOOK_SECRET:""}])
    assert.deepEqual(starsPacks({...env,...x}),[]);
  assert.equal(parseInvoice(invoicePayload(id)),id);
  assert.equal(parseInvoice("topup"),null);
});
test("ledger: rejects wrong amount, currency, payer, missing checkout; confirms once",async()=>{
  const {ledger}=make();
  assert.equal((await ledger.run("stars:create",{id,uid,credit:100,stars:50,now})).ok,true);
  for(const x of [{stars:1},{currency:"RUB"},{uid:"456"},{id:"b".repeat(32)}]) assert.equal((await ledger.run("stars:checkout",{...base,...x,query:"q1",now})).ok,false);
  assert.equal((await ledger.run("stars:paid",{...base,charge:"charge1",now})).ok,false);
  assert.equal((await ledger.run("stars:checkout",{...base,query:"q1",now})).ok,true);
  assert.equal((await ledger.run("stars:checkout",{...base,query:"q1",now})).ok,true);
  assert.equal((await ledger.run("stars:checkout",{...base,query:"q2",now})).ok,false);
  assert.equal((await ledger.run("user",{uid,now})).user.bal,0);
  assert.equal((await ledger.run("stars:paid",{...base,charge:"charge1",now:now+3600000})).balance,100);
  assert.equal((await ledger.run("stars:paid",{...base,charge:"charge1",now})).duplicate,true);
  assert.equal((await ledger.run("stars:paid",{...base,charge:"charge2",now})).ok,false);
  assert.equal((await ledger.run("user",{uid,now})).user.bal,100);
});
test("ledger: expired invoice and cross-order duplicate charge are rejected",async()=>{
  const {ledger}=make();
  await ledger.run("stars:create",{id,uid,credit:100,stars:50,now});
  assert.equal((await ledger.run("stars:checkout",{...base,query:"q",now:now+1800001})).ok,false);
  const a="b".repeat(32),b="c".repeat(32);
  for(const order of [a,b]){
    await ledger.run("stars:create",{id:order,uid,credit:100,stars:50,now});
    await ledger.run("stars:checkout",{...base,id:order,query:order,now});
  }
  assert.equal((await ledger.run("stars:paid",{...base,id:a,charge:"same",now})).ok,true);
  assert.equal((await ledger.run("stars:paid",{...base,id:b,charge:"same",now})).ok,false);
});
test("mocked webhook: secret, disabled preview, XTR invoice, checkout, receipt, duplicate",async()=>{
  const {ledger,env}=make();const calls=[];const original=globalThis.fetch;
  globalThis.fetch=async (url,opts)=>{
    assert.match(String(url),/^https:\/\/api\.telegram\.org\/botFAKE\//);
    calls.push({method:String(url).split("/").at(-1),body:JSON.parse(opts.body)});
    return Response.json({ok:true});
  };
  try{
    const pending=[];const ctx={waitUntil:p=>pending.push(p)};
    const request=(update,settings=env,secret="FAKE_SECRET")=>worker.fetch(new Request("https://example.test/webhook",{method:"POST",headers:{"Content-Type":"application/json","X-Telegram-Bot-Api-Secret-Token":secret},body:JSON.stringify(update)}),settings,ctx);
    const msg={message:{from:{id:123},chat:{id:123,type:"private"},text:"/pay 100"}};
    assert.equal((await request(msg,env,"WRONG")).status,403);
    assert.equal((await request(msg,{...env,PREVIEW_MODE:"1"})).status,403);
    assert.equal(calls.length,0);
    await request(msg);await Promise.all(pending);
    const invoice=calls.find(c=>c.method==="sendInvoice").body;
    assert.equal(invoice.currency,"XTR");
    assert.equal(invoice.prices[0].amount,50);
    assert.equal(Object.hasOwn(invoice,"provider_token"),false);
    const q={id:"checkout1",from:{id:123},invoice_payload:invoice.payload,currency:"XTR",total_amount:50};
    await request({pre_checkout_query:{...q,total_amount:49}});
    assert.equal(calls.at(-1).body.ok,false);
    await request({pre_checkout_query:q});
    assert.equal(calls.at(-1).body.ok,true);
    assert.equal((await ledger.run("user",{uid})).user.bal,0);
    const paid={message:{from:{id:123},chat:{id:123,type:"private"},successful_payment:{currency:"XTR",invoice_payload:invoice.payload,total_amount:50,telegram_payment_charge_id:"test-payment"}}};
    await request(paid,{...env,STARS_PAYMENTS_ENABLED:"0"});
    await request(paid);
    assert.equal((await ledger.run("user",{uid})).user.bal,100);
    assert.equal(calls.filter(c=>c.method==="sendMessage").length,1);
  }finally{globalThis.fetch=original;}
});
async function paidOrder(ledger,order=id,charge="charge-refund"){
  await ledger.run("stars:create",{id:order,uid,credit:100,stars:50,now});
  await ledger.run("stars:checkout",{...base,id:order,query:"q-"+order,now});
  assert.equal((await ledger.run("stars:paid",{...base,id:order,charge,now})).ok,true);
}
test("refund reserves exactly once, ambiguous outcome holds funds, receipt settles once",async()=>{
  const {ledger,storage}=make();await paidOrder(ledger);
  const a="d".repeat(32);
  assert.equal((await ledger.run("stars:refund_reserve",{id,attempt:a,now})).ok,true);
  assert.equal((await ledger.run("user",{uid})).user.bal,0);
  assert.equal((await ledger.run("stars:refund_reserve",{id,attempt:"e".repeat(32),now})).ok,false);
  assert.equal((await ledger.run("stars:refund_uncertain",{id,attempt:a,now})).status,"refund_uncertain");
  assert.equal((await ledger.run("user",{uid})).user.bal,0);
  assert.equal((await ledger.run("stars:refunded",{...base,charge:"wrong",now})).ok,false);
  assert.equal((await ledger.run("stars:refunded",{...base,charge:"charge-refund",now})).status,"refunded");
  assert.equal((await ledger.run("stars:refunded",{...base,charge:"charge-refund",now})).duplicate,true);
  assert.equal((await ledger.run("stars:refund_uncertain",{id,attempt:a,now})).status,"refunded");
  assert.equal((await ledger.run("user",{uid})).user.bal,0);
  const m=await storage.get("admin:metrics:v1");
  assert.equal(m.starsReceived,50);assert.equal(m.starsRefunded,50);assert.equal(m.starsBalanceReversedRub,100);assert.equal(m.starsRefunds,1);
  assert.equal((await ledger.run("stars:list",{})).orders[0].status,"refunded");
});
test("spent balance rejects owner refund; external receipt flags review once",async()=>{
  const {ledger,storage}=make();await paidOrder(ledger);
  const user=await storage.get("user:"+uid);user.bal=20;await storage.put("user:"+uid,user);
  assert.equal((await ledger.run("stars:refund_reserve",{id,attempt:"d".repeat(32),now})).reason,"spent_balance");
  assert.equal((await ledger.run("stars:refunded",{...base,charge:"charge-refund",now})).status,"external_review");
  assert.equal((await ledger.run("stars:refunded",{...base,charge:"charge-refund",now})).duplicate,true);
  const u=(await ledger.run("user",{uid})).user;assert.equal(u.bal,20);assert.equal(u.starsPaymentReview,true);
  const rows=await ledger.run("stars:list",{});assert.equal(rows.reviews.length,1);assert.equal(rows.reviews[0].reason,"spent_balance");
  const m=await storage.get("admin:metrics:v1");assert.equal(m.starsRefunded,50);assert.equal(m.starsBalanceReversedRub,0);
});
test("external refund with sufficient balance debits once; metrics migration is additive",async()=>{
  const {ledger,storage}=make();await storage.put("admin:metrics:v1",{since:now,payments:3,topupsRub:300});
  await paidOrder(ledger);
  assert.equal((await ledger.run("stars:refunded",{...base,charge:"charge-refund",now})).status,"refunded");
  assert.equal((await ledger.run("user",{uid})).user.bal,0);
  assert.equal((await storage.get("admin:metrics:v1")).payments,4);
  assert.equal((await storage.get("admin:metrics:v1")).starsRefunded,50);
});
function initData(id){
  const p=new URLSearchParams({auth_date:String(Math.floor(Date.now()/1000)),user:JSON.stringify({id})});
  const check=[...p.entries()].sort(([a],[b])=>a.localeCompare(b)).map(([k,v])=>k+"="+v).join("\n");
  const key=createHmac("sha256","WebAppData").update("FAKE").digest();
  p.set("hash",createHmac("sha256",key).update(check).digest("hex"));return p.toString();
}
test("admin route: owner-only, preview and flags closed, confirmation required, one refund and read-only recheck",async()=>{
  const {env,ledger}=make();env.ADMIN_ID="99";env.STARS_REFUNDS_ENABLED="1";await paidOrder(ledger);
  const original=globalThis.fetch,calls=[];
  globalThis.fetch=async (url,options)=>{
    assert.match(String(url),/^https:\/\/api\.telegram\.org\/botFAKE\//);
    const method=String(url).split("/").at(-1);calls.push({method,body:JSON.parse(options.body)});
    if(method==="refundStarPayment")throw Error("simulated network uncertainty");
    if(method==="getStarTransactions")return Response.json({ok:true,result:{transactions:[{id:"charge-refund",amount:50,receiver:{type:"user",user:{id:123}}}]}});
    throw Error("unexpected method");
  };
  try{
    const req=(user,body,settings=env)=>worker.fetch(new Request("https://example.test/api/admin/payments",{method:body?"POST":"GET",headers:{"X-Telegram-Init-Data":initData(user),"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})}),settings,{waitUntil(){}});
    assert.equal((await req(123)).status,403);
    assert.equal((await req(99,null,{...env,PREVIEW_MODE:"1"})).status,503);
    assert.equal((await req(99,{action:"refund",id,confirm:id},{...env,STARS_REFUNDS_ENABLED:"0"})).status,503);
    assert.equal((await req(99,{action:"refund",id})).status,400);
    assert.equal(calls.length,0);
    const r=await req(99,{action:"refund",id,confirm:id});assert.equal(r.status,200);assert.equal((await r.json()).status,"refund_uncertain");
    assert.equal((await req(99,{action:"refund",id,confirm:id})).status,409);
    assert.equal(calls.filter(c=>c.method==="refundStarPayment").length,1);
    const q=await req(99,{action:"recheck",id});assert.equal((await q.json()).status,"refunded");
    assert.equal(calls.filter(c=>c.method==="getStarTransactions").length,1);
    assert.equal((await ledger.run("user",{uid})).user.bal,0);
    const data=await (await req(99)).json();assert.equal(data.orders[0].status,"refunded");
  }finally{globalThis.fetch=original;}
});
test("confirmed external refund can be reconciled later without another Stars transfer",async()=>{
  const {ledger,storage}=make();await paidOrder(ledger);
  const u=await storage.get("user:"+uid);u.bal=20;await storage.put("user:"+uid,u);
  await ledger.run("stars:refunded",{...base,charge:"charge-refund",now});
  assert.equal((await ledger.run("stars:resolve_external",{id,now})).ok,false);
  await ledger.run("credit",{uid,amount:100,key:"grant:test",now});
  assert.equal((await ledger.run("stars:resolve_external",{id,now})).status,"refunded");
  assert.equal((await ledger.run("stars:resolve_external",{id,now})).ok,false);
  const user=(await ledger.run("user",{uid})).user;
  assert.equal(user.bal,20);assert.equal(user.starsPaymentReview,false);
  assert.equal((await storage.get("admin:metrics:v1")).starsRefunded,50);
  assert.equal((await storage.get("admin:metrics:v1")).starsBalanceReversedRub,100);
});
