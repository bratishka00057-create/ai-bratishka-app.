const assert=require('node:assert/strict');
const test=require('node:test');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(__dirname+'/../public/price.js','utf8');
function makeNode(){
  const nodes=new Map();
  return {innerHTML:'',textContent:'',disabled:false,hidden:false,classList:{toggle(){}},querySelector(s){if(!nodes.has(s))nodes.set(s,makeNode());return nodes.get(s)},querySelectorAll(){return []}};
}
async function run({preview=false,signed=false,response={bal:0,free:0,payments_enabled:true,topup_link:"https://t.me/IsolatedTest_bot?start=buy"},ok=true,fail=false}={}){
  const hero=makeNode();let bar,calls=0,opens=0,opened=null;
  hero.parentNode={insertBefore(n){bar=n}};
  const document={head:{appendChild(){}},createElement:makeNode,querySelector:s=>s==='.hero'?hero:null};
  const tg={initData:signed?'signed-mock':'',openTelegramLink(link){opens++;opened=link}};
  const window={__previewSafe:preview,Telegram:{WebApp:tg},open(){opens++}};
  window.fetch=async()=>{calls++;if(fail)throw Error('offline');return{ok,json:async()=>response};};
  const context={window,Telegram:window.Telegram,document,fetch:(...args)=>window.fetch(...args),MutationObserver:class{},Intl,FormData,setTimeout};
  vm.runInNewContext(source,context);await new Promise(resolve=>setImmediate(resolve));
  return {bar,calls,opens:()=>opens,opened:()=>opened};
}
const get=(r,s)=>r.bar.querySelector(s);
test('Preview always masks amounts and disables topup even signed',async()=>{const r=await run({preview:true,signed:true,response:{bal:900,free:5,admin:true}});assert.equal(r.calls,0);assert.equal(get(r,'.balsum').textContent,'— ₽');assert.equal(get(r,'.balfree').textContent,'Бесплатные фото: —');assert.equal(get(r,'#bbtop').disabled,true);get(r,'#bbtop').onclick();assert.equal(r.opens(),0);});
test('Guest sees placeholders and no API request',async()=>{const r=await run();assert.equal(r.calls,0);assert.equal(get(r,'.balnote').textContent,'Открой через Telegram');assert.equal(get(r,'#bbtop').disabled,true);});
test('Signed actual zero is not masked; no free photos is shown',async()=>{const r=await run({signed:true});assert.equal(r.calls,1);assert.equal(get(r,'.balsum').textContent,'0 ₽');assert.equal(get(r,'.balfree').textContent,'Бесплатные фото: 0');assert.equal(get(r,'#bbtop').disabled,false);});
test('Signed real balance and free photos shown',async()=>{const r=await run({signed:true,response:{bal:120,free:2}});assert.equal(get(r,'.balsum').textContent,'120 ₽');assert.equal(get(r,'.balfree').textContent,'Бесплатные фото: 2');});
test('Signed admin only shows unlimited',async()=>{const r=await run({signed:true,response:{admin:true,bal:0,free:0}});assert.equal(get(r,'.balsum').textContent,'Безлимит');assert.equal(get(r,'.balfree').hidden,true);assert.equal(get(r,'#bbtop').hidden,true);});
test('Unavailable/forged text never rendered as actual balance',async()=>{for(const opts of [{ok:false},{fail:true},{response:{bal:'<img>',free:3}}]){const r=await run({signed:true,...opts});assert.equal(get(r,'.balsum').textContent,'— ₽');assert.equal(get(r,'#bbtop').disabled,true);}});


test("Known balance cannot enable topup without explicit server capability",async()=>{
 for(const flag of [undefined,false,"true",1]){
  const r=await run({signed:true,response:{bal:120,free:2,payments_enabled:flag}});
  assert.equal(get(r,'.balsum').textContent,'120 ₽');
  assert.equal(get(r,'#bbtop').disabled,true);
  assert.match(get(r,'.balnote').textContent,/недоступно/);
  get(r,'#bbtop').onclick();assert.equal(r.opens(),0);
 }
 const r=await run({signed:true,response:{bal:0,free:0,payments_enabled:true,topup_link:"https://t.me/IsolatedTest_bot?start=buy"}});
 get(r,'#bbtop').onclick();assert.equal(r.opens(),1);
});

test("topup uses server-selected bot and refuses malformed links",async()=>{const r=await run({signed:true});get(r,"#bbtop").onclick();assert.equal(r.opened(),"https://t.me/IsolatedTest_bot?start=buy");for(const topup_link of [null,"https://wrong.invalid/bot?start=buy","https://t.me/fake_bot?start=other"]){const x=await run({signed:true,response:{bal:0,free:0,payments_enabled:true,topup_link}});assert.equal(get(x,"#bbtop").disabled,true);get(x,"#bbtop").onclick();assert.equal(x.opens(),0);}});
