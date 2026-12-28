const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../public/app.js"),"utf8");
const panel=source.slice(source.indexOf("  function adminPanel()"),source.indexOf("  function profile()"));
function fixture({preview=false,responses=[]}={}){
 const nodes=new Map(),stats=["users","accepted","succeeded","providerExpensesRub","netProfitRub","paidUsedRub"].map(stat=>({dataset:{stat},textContent:"—"}));
 const period=["daily","total"].map(adminPeriod=>({dataset:{adminPeriod},setAttribute(){}}));
 function get(sel){if(!nodes.has(sel))nodes.set(sel,{textContent:"—",disabled:false,isConnected:true,removeAttribute(k){delete this[k]}});return nodes.get(sel);}
 let calls=0,markup="";
 const ctx={window:{__previewSafe:preview},clearURLs(){},profile(){},adminPayments(){},H:{"X-Telegram-Init-Data":"synthetic"},filters(){return "";},Intl,Date,Number,
  show(title,html){assert.equal(title,"Управление");markup=html;},
  pg:{querySelector:get,querySelectorAll(sel){return sel==="[data-admin-period]"?period:stats;}},
  async fetch(url,opt){assert.equal(url,"/api/admin/status");assert.equal(opt.headers["X-Telegram-Init-Data"],"synthetic");calls++;const r=responses.shift();return {ok:r.ok,status:r.status,json:async()=>r.data};}};
 vm.runInNewContext(panel+"\nadminPanel();",ctx);
 return {get,stats,period,markup:()=>markup,calls:()=>calls,flush:()=>new Promise(r=>setImmediate(r))};
}
test("public Preview dashboard does not fetch privileged metrics or fabricate amounts",()=>{
 const f=fixture({preview:true});assert.equal(f.calls(),0);
 assert.match(f.markup(),/реальные данные закрыты/);assert.match(f.markup(),/id="admin-refresh" disabled/);
 assert.match(f.markup(),/data-stat="netProfitRub">—/);
 assert.match(f.markup(),/id="admin-support"/);assert.match(f.markup(),/id="admin-jobs"/);assert.match(f.markup(),/Защита бонусов/);assert.match(f.markup(),/Резервные копии/);
 f.period[1].onclick();assert.equal(f.calls(),0);
});
test("admin dashboard uses actual aggregate data, period toggles, unavailable expenses and clears stale data on error",async()=>{
 const data={daily:{users:2,accepted:3,succeeded:1,paidUsedRub:30},total:{users:12,accepted:35,succeeded:26,paidUsedRub:300},queue:{preparing:1,queued:2,starting:1,running:1,uncertain:1},config:{concurrent:3,generationEnabled:true,providerConfigured:true,archiveEnabled:false},since:Date.UTC(2026,11,26),asOf:Date.UTC(2026,11,27),acceptedToday:3,dailyLimit:100,freeUsedToday:2,freeDailyLimit:50,pendingLimit:100,scheduler:null,backup:{enabled:true,configured:true,lastSuccess:Date.UTC(2026,11,27),lastAttempt:Date.UTC(2026,11,27),bytes:250000,lastError:null},antiAbuse:{freeAttempts:12,freeAttemptsLimit:75,freeAttemptsPerUser:5,freeBlockedAccounts:2,referralLinks:13,referralBurstInviters:1,referralBurstThreshold:10},providerExpensesRub:null,netProfitRub:null,budget:{configured:true,canAdmit:false,paused:true,pauseReason:"provider_funds",dailyAllocated:2500,dailyLimit:3000,totalAllocated:5500,totalLimit:10000},alert:{attemptedAt:Date.UTC(2026,11,27),delivered:true}};
 const f=fixture({responses:[{ok:true,data},{ok:false,status:403}]});await f.flush();
 assert.equal(f.stats.find(x=>x.dataset.stat==="users").textContent,"2");
 assert.equal(f.stats.find(x=>x.dataset.stat==="providerExpensesRub").textContent,"—");
 assert.equal(f.get("#backup-state").textContent,"Настроено");assert.notEqual(f.get("#backup-last").textContent,"—");
 assert.equal(f.get("#abuse-attempts").textContent,"12 / 75");assert.equal(f.get("#abuse-burst").textContent,"1 (10 и более)");
 assert.equal(f.get("#budget-state").textContent,"Приостановлена");assert.equal(f.get("#budget-daily").textContent,"25 / 30 ₽");assert.match(f.get("#budget-alert-last").textContent,/доставлено/);
 assert.equal(f.get("#admin-active").textContent,"3 / 3");assert.equal(f.get("#admin-queue").textContent,"6 / 100");
 f.period[1].onclick();assert.equal(f.stats.find(x=>x.dataset.stat==="users").textContent,"12");
 await f.get("#admin-refresh").onclick();
 assert.equal(f.stats.find(x=>x.dataset.stat==="users").textContent,"—");
 assert.match(f.get("#admin-note").textContent,/владельцу/);
});

