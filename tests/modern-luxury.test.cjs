const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"../public",name),"utf8");
test("approved hero and existing app wiring remain present",()=>{
  const html=read("index.html");
  assert.match(html,/<header class="hero"><img src="\/approved-mockup.png"/);
  assert.match(html,/aria-label="Создать вау"/);
  assert.match(html,/class="home-photo-models"/);assert.match(html,/class="home-video-models"/);
  assert.equal((html.match(/class="mdl(?: on| )?"/g)||[]).length,7);
  for(const name of ["templates.js","app.js","video-trends.js","video.js","price.js","haptics.js"])assert(html.includes('src="/'+name+'"'));
  assert(html.includes('href="/modern-luxury-live.css?v=1"'));
  assert.match(read("templates.js"),/bratishka-template-favorites-v1/);
  assert.match(read("modern-luxury-live.css"),/--metal:linear-gradient/);
  assert(!read("modern-luxury-live.css").includes(".hero"));
});
function runHaptics({tg,vibrate}={}){
  let callback;const document={addEventListener(type,fn,capture){assert.equal(type,"click");assert.equal(capture,true);callback=fn;}};
  vm.runInNewContext(read("haptics.js"),{window:{Telegram:tg?{WebApp:tg}:undefined},document,navigator:vibrate?{vibrate}:{}});
  return (opts={})=>callback({isTrusted:opts.trusted!==false,target:{closest(){return opts.nonButton?null:{disabled:opts.disabled,getAttribute(){return opts.ariaDisabled?"true":null;},matches(){return !!opts.fieldsetDisabled;}};}}});
}
test("a real Telegram button click triggers a single light haptic; synthetic and disabled clicks do not",()=>{
  const impacts=[],fallback=[];const click=runHaptics({tg:{initData:"signed",isVersionAtLeast:()=>true,HapticFeedback:{impactOccurred(s){impacts.push(s);}}},vibrate:n=>fallback.push(n)});
  click();click({trusted:false});click({disabled:true});click({ariaDisabled:true});click({fieldsetDisabled:true});click({nonButton:true});
  assert.deepEqual(impacts,["light"]);assert.deepEqual(fallback,[]);
});
test("unsupported Telegram/browser safely falls back to one short vibration, or no-op",()=>{
  const impulses=[];runHaptics({vibrate:n=>impulses.push(n)})();runHaptics({tg:{initData:"signed",isVersionAtLeast:()=>true,HapticFeedback:{impactOccurred(){throw Error("unsupported");}}},vibrate:n=>impulses.push(n)})();runHaptics()();
  assert.deepEqual(impulses,[12,12]);
});