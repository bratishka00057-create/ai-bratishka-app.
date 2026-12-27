import {test} from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";
import {GenerationLedger} from "./ledger.js";
import {starsPacks,parseInvoice,invoicePayload} from "./stars.js";
class Memory {
  data=new Map();
  async get(k){return structuredClone(this.data.get(k));}
  async put(k,v){this.data.set(k,structuredClone(v));}
  async transaction(fn){return fn(this);}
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
