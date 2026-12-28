const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),path=require("node:path");
const U=require("../public/upload-check.js");
const img=(data,type)=>new Blob([Uint8Array.from(data)],{type});
const jpeg=()=>img([255,216,255,1,2],"image/jpeg");
const png=()=>img([137,80,78,71,13,10,26,10],"image/png");
const webp=()=>img([82,73,70,70,0,0,0,0,87,69,66,80],"image/webp");
test("upload validation accepts matching JPEG PNG WebP and rejects HEIC, empty, spoof and oversize",async()=>{
 for(const b of [jpeg(),png(),webp()])assert.equal(await U.check(b),b);
 await assert.rejects(U.check(img([1,2],"image/heic")),/HEIC/);
 await assert.rejects(U.check(new Blob([],{type:"image/jpeg"})),/пустой/);
 await assert.rejects(U.check(img([255,216,255],"image/png")),/формату/);
 await assert.rejects(U.check(new Blob([new Uint8Array(10*1024*1024+1)],{type:"image/jpeg"})),/10 МБ/);
});
test("invalid or pending selection cannot become a text-only request; explicit clear restores empty state",async()=>{
 const s=U.selection(U.check),bad=img([0],"image/jpeg"),f=jpeg();
 const checking=s.choose(f);assert.throws(()=>s.requireReady(),/Дождись/);await checking;assert.equal(s.requireReady(),f);
 await s.choose(bad);assert.throws(()=>s.requireReady(),/Исправь/);assert.equal(s.get().file,null);
 s.clear();assert.equal(s.requireReady(),null);
});
test("late decode cannot restore discarded or replaced selection",async()=>{
 let finish;const s=U.selection(f=>f==="slow"?new Promise(r=>finish=r):Promise.resolve());
 const first=s.choose("slow");s.clear();await s.choose("new");finish();await first;assert.equal(s.requireReady(),"new");
});
test("bitmap preparation closes decoder, fits dimensions, rejects failed decode and oversized result",async()=>{
 let closed=0,canvas,failed=false,output=jpeg();
 global.createImageBitmap=async()=>{if(failed)throw Error();return {width:3000,height:1500,close(){closed++;}}};
 global.document={createElement(){return canvas={getContext:()=>({drawImage(){}}),toBlob:cb=>cb(output)}}};
 try{
  const f=jpeg();await U.inspect(f);const p=await U.prepare(f);
  assert.equal(closed,2);assert.equal(canvas.width,1536);assert.equal(canvas.height,768);assert.equal(p.w,1024);assert.equal(p.h,512);assert.equal(p.blob,output);
  output=null;await assert.rejects(U.prepare(f),/подготовить/);assert.equal(closed,3);
  failed=true;await assert.rejects(U.inspect(f),/открыть/);
 }finally{delete global.createImageBitmap;delete global.document;}
});
test("two-image payload bounded below Worker form limit; second alone forbidden",()=>{
 assert.throws(()=>U.checkPair(null,{size:10}),/первое/);
 assert.throws(()=>U.checkPair({size:5*1024*1024},{size:3*1024*1024}),/слишком/);
 assert.doesNotThrow(()=>U.checkPair({size:3*1024*1024},{size:3*1024*1024}));
});
function source(name){return fs.readFileSync(path.join(__dirname,"../public",name),"utf8");}
function providerFixture({preview=false,second=null,fail=false}={}){
 let calls=0,payload;
 const window={__previewSafe:preview,BrUpload:{selection:()=>({requireReady(){if(fail)throw Error("bad second");return second;}}),prepare:async()=>{throw Error("decode failed")},checkPair:U.checkPair},fetch:async(url,opt)=>{calls++;payload=opt.body;return Response.json({ok:true});}};
 const ctx={window,document:{querySelector:()=>null},Response,FormData,Blob,FileReader:class{},setTimeout};
 vm.runInNewContext(source("provider.js"),ctx);
 const submit=(prompt,first)=>{const body=new FormData();body.set("prompt",prompt);if(first)body.set("input_image_0",first,"image.jpg");return window.fetch("/api/generate",{body});};
 return {submit,calls:()=>calls,payload:()=>payload};
}
test("provider guard rejects preview, invalid second, missing mandatory second and failed preparation before network",async()=>{
 for(const [fixture,prompt,first] of [
  [providerFixture({preview:true}),"plain",jpeg()],
  [providerFixture({fail:true}),"plain",jpeg()],
  [providerFixture(),"[RAW] по двум загруженным фото",jpeg()],
  [providerFixture({second:jpeg()}),"plain",null],
  [providerFixture({second:jpeg()}),"plain",jpeg()]
 ]){assert.equal((await fixture.submit(prompt,first)).ok,false);assert.equal(fixture.calls(),0);}
 const good=providerFixture();assert.equal((await good.submit("normal",jpeg())).ok,true);assert.equal(good.calls(),1);
});
test("closing template clears stale prompt and selection before generic studio opens",()=>{
 const elements={"#studio":{hidden:false},"#prompt":{value:"old template"},"#clear-photo":{click(){cleared++;}}};
 let cleared=0,observer;
 const ctx={window:{__tpl:{photo:true},__previewSafe:true},document:{querySelector:s=>elements[s]||null},MutationObserver:class{constructor(f){observer=f}observe(){}},Event};
 vm.runInNewContext(source("studiofix.js"),ctx);
 elements["#studio"].hidden=true;observer();
 assert.equal(ctx.window.__tpl,null);assert.equal(elements["#prompt"].value,"");assert.equal(cleared,1);
});
test("template wishes remain linked when user edits or removes visible label; photo templates still require image",async()=>{
 const code=source("templates.js"),start=code.lastIndexOf("   var f0 = window.fetch;"),end=code.indexOf("  chips(); draw();",start);
 assert.ok(start>=0&&end>start);
 let forwarded=0,last;
 const window={__tpl:{photo:true,prompt:"Exact template scene",ratio:"9:16",label:"Шаблон «Тест». Пожелания: "},fetch:async(url,opt)=>{forwarded++;last=opt.body;return Response.json({ok:true});}};
 vm.runInNewContext(code.slice(start,end),{window,Response,FormData});
 const submit=(text,photo)=>{const body=new FormData();body.set("prompt",text);if(photo)body.set("input_image_0",jpeg(),"photo.jpg");return window.fetch("/api/generate",{body});};
 assert.equal((await submit("Синий пиджак",false)).status,400);assert.equal(forwarded,0);
 assert.equal((await submit("Синий пиджак",true)).ok,true);assert.match(last.get("prompt"),/^Exact template scene Additional wishes: Синий пиджак$/);assert.equal(last.get("ratio"),"9:16");
 assert.equal((await submit("Шаблон «Тест». Пожелания: ",true)).ok,true);assert.equal(last.get("prompt"),"Exact template scene");
});
