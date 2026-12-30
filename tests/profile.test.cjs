const test=require("node:test");
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../public/app.js"),"utf8");
const profile=source.slice(source.indexOf("  function profile()"),source.indexOf("\n  var navs ="));
function fixture({signed=false,preview=true,responses=[]}={}){
  const nodes=new Map();
  const navClicks=[];
  let markup="",calls=0,opened=null;
  function get(sel){
    if(!nodes.has(sel))nodes.set(sel,{textContent:"",disabled:false,hidden:false,isConnected:true,removeAttribute(k){delete this[k]}});
    return nodes.get(sel);
  }
  const shortcuts=[{dataset:{profileNav:"1"}},{dataset:{profileNav:"2"}}];
  const ctx={
    tg:signed?{initData:"signed-test",openTelegramLink(url){opened=url},initDataUnsafe:{user:{first_name:"<User>",last_name:"Test",username:"test"}}}:null,
    window:{__previewSafe:preview},
    navigator:{},Intl,
    esc:x=>String(x).replace(/</g,"&lt;").replace(/>/g,"&gt;"),
    pg:{querySelector:get,querySelectorAll:()=>shortcuts},
    show:(title,html)=>{assert.equal(title,"Профиль");markup=html;},
    document:{querySelectorAll:()=>Array.from({length:5},(_,i)=>({click(){navClicks.push(i)}}))},
    me:async()=>{calls++;return responses.shift()||{}}
  };
  vm.runInNewContext(profile+"\nprofile();",ctx);
  return {get,shortcuts,navClicks,markup:()=>markup,calls:()=>calls,opened:()=>opened,flush:()=>new Promise(r=>setImmediate(r))};
}
test("guest does not request balance, fabricate credits, or enable payment or referral",()=>{
  const f=fixture();
  assert.equal(f.calls(),0);
  assert.match(f.markup(),/Гость/);
  assert.match(f.markup(),/id="bal" aria-live="polite">—/);
  assert.match(f.markup(),/id="buybtn" disabled/);
  assert.match(f.markup(),/id="ref-share" disabled/);
  f.shortcuts.forEach(x=>x.onclick());
  assert.deepEqual(f.navClicks,[1,2]);
});
test("signed profile renders server balance and referral stats; Preview payment remains disabled",async()=>{
  const f=fixture({signed:true,responses:[{bal:407,free:2,refs:3,pending_refs:1,ref_max:10,link:"https://t.me/AI_Bratishka_AI_bot?start=ref_123"}]});
  await f.flush();
  assert.match(f.markup(),/&lt;User&gt;/);
  assert.match(f.get("#bal").textContent,/407/);
  assert.equal(f.get("#free-count").textContent,2);
  assert.equal(f.get("#invite-progress").value,3);
  assert.equal(f.get("#ref-note").textContent,"Ждут первой работы: 1");
  assert.equal(f.get("#buybtn").disabled,true);
  assert.equal(f.get("#ref-share").disabled,false);
});
test("refresh clears stale account details and reports failure, without enabling payment or referral",async()=>{
  const f=fixture({signed:true,responses:[{bal:3,free:1,refs:0,ref_max:10,link:"https://t.me/test"},{error:"auth"}]});
  await f.flush();
  await f.get("#wallet-refresh").onclick();
  assert.equal(f.calls(),2);
  assert.equal(f.get("#bal").textContent,"—");
  assert.match(f.get("#balance-note").textContent,/недоступен/);
  assert.equal(f.get("#lk").hidden,true);
  assert.equal(f.get("#ref-copy").disabled,true);
  assert.equal(f.get("#buybtn").disabled,true);
});
test("owner entry is hidden for ordinary users and enabled by server-confirmed admin only",async()=>{
 const user=fixture({signed:true,preview:false,responses:[{bal:10,free:1}]});
 await user.flush();assert.equal(user.get("#admin-entry").hidden,true);
 const owner=fixture({signed:true,preview:false,responses:[{admin:true,bal:0,free:0},{error:"auth"}]});
 await owner.flush();assert.equal(owner.get("#admin-entry").hidden,false);
 await owner.get("#wallet-refresh").onclick();assert.equal(owner.get("#admin-entry").hidden,true);
});


test("Only explicit server payment availability enables the profile topup outside Preview",async()=>{
 for(const flag of [undefined,false,"true",1,true]) {
   const f=fixture({signed:true,preview:false,responses:[{bal:10,free:1,payments_enabled:flag,topup_link:"https://t.me/IsolatedTest_bot?start=buy"},{error:"auth"}]});
   await f.flush();assert.equal(f.get("#buybtn").disabled,flag!==true);
   await f.get("#wallet-refresh").onclick();assert.equal(f.get("#buybtn").disabled,true);
 }
});

test("profile opens only the server-configured bot and clears stale handlers",async()=>{const f=fixture({signed:true,preview:false,responses:[{bal:10,free:1,payments_enabled:true,topup_link:"https://t.me/IsolatedTest_bot?start=buy"},{error:"auth"}]});await f.flush();f.get("#buybtn").onclick();assert.equal(f.opened(),"https://t.me/IsolatedTest_bot?start=buy");await f.get("#wallet-refresh").onclick();assert.equal(f.get("#buybtn").onclick,null);for(const topup_link of [null,"https://bad.invalid/buy"]){const x=fixture({signed:true,preview:false,responses:[{bal:1,free:0,payments_enabled:true,topup_link}]});await x.flush();assert.equal(x.get("#buybtn").disabled,true);}});
