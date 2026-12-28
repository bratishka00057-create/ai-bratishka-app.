import {test} from "node:test";
import assert from "node:assert/strict";
import {createRequire} from "node:module";
const E=createRequire(import.meta.url)("./public/admin-template-drafts.js");
const cats=["Тренды","Портреты"];
const item={id:"a",title:"Зима",category:"Тренды",gender:"m",ratio:"9:16",photo:true,prompt:"Original prompt",cover:"/template-covers/winter.jpg"};
const changed={...E.original(item),title:"Новый портрет",category:"Портреты",gender:"u",visible:false,prompt:"New prompt"};
function memory(){let val;return {getItem:()=>val,setItem:(_,v)=>{val=v;}};}
test("Save and reload draft; never modify original catalog",()=>{
  const storage=memory(),D=E.open(storage,[item],cats);
  assert.deepEqual(D.get("a"),E.original(item));assert.equal(D.save("a",changed).persisted,true);assert.equal(D.count(),1);
  assert.equal(item.title,"Зима");assert.equal(item.prompt,"Original prompt");assert.equal(item.cover,"/template-covers/winter.jpg");
  assert.deepEqual(E.open(storage,[item],cats).get("a"),changed);
});
test("Invalid inputs rejected; limits and input types checked",()=>{
  const D=E.open(memory(),[item],cats);
  for(const x of [{title:" "},{title:"x".repeat(101)},{category:"Неизвестно"},{gender:"wrong"},{ratio:"7:9"},{photo:"true"},{visible:0},{prompt:""},{prompt:"x".repeat(4501)}])assert.equal(D.save("a",{...changed,...x}).ok,false);
  assert.equal(D.save("bogus",changed).ok,false);assert.equal(D.count(),0);
});
test("Changed catalog baseline ignores stale draft",()=>{
  const storage=memory(),D=E.open(storage,[item],cats);D.save("a",changed);
  const updated={...item,prompt:"Updated original"};const D2=E.open(storage,[updated],cats);
  assert.equal(D2.ignored,1);assert.deepEqual(D2.get("a"),E.original(updated));
});
test("Reset removes draft; identical value does not create draft",()=>{
  const storage=memory(),D=E.open(storage,[item],cats);D.save("a",changed);D.reset("a");
  assert.equal(D.count(),0);assert.deepEqual(E.open(storage,[item],cats).get("a"),E.original(item));
  D.save("a",E.original(item));assert.equal(D.count(),0);
});
test("Unavailable or corrupt storage does not prevent safe in-memory edit",()=>{
  const broken={getItem:()=>"{",setItem:()=>{throw Error("quota");}};
  const D=E.open(broken,[item],cats);assert.equal(D.ignored,1);assert.equal(D.save("a",changed).persisted,false);assert.deepEqual(D.get("a"),changed);
});
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
test("Snapshot exports actual 178 photo templates, distinct IDs, copies; no export outside Preview",()=>{
  function load(preview){
    const context={window:{__previewSafe:preview}};
    for(const f of ["templates2","trends","gender","custom","rich","rich2"]){
      runInNewContext(readFileSync(new URL("./public/"+f+".js",import.meta.url),"utf8"),context);
    }
    const source=readFileSync(new URL("./public/templates.js",import.meta.url),"utf8");
    // Run original template construction, then the exact snapshot block
    // without unrelated DOM rendering. No external files or network.
    const build=source.slice(0,source.indexOf("  var css ="));
    const collect=source.slice(source.indexOf("  (window.TPL_EXTRA"),source.indexOf("    var sec = null;"));
    const mapping=source.slice(source.indexOf("  var TEMPLATE_COVERS"),source.indexOf("  function draw()"));
    runInNewContext(build+collect+mapping+"})();",context);
    return context.window.BrTemplateCatalog;
  }
  assert.equal(load(false),undefined);
  const c=load(true),all=c.read(),categories=Array.from(c.categories());assert.equal(all.length,178);
  assert.equal(new Set(all.map(x=>x.id)).size,178);
  for(const t of all){assert.ok(E.normalize(E.original(t),categories),t.title+" invalid original");assert.ok(!t.cover||/^\/template-covers\/[a-z0-9-]+\.jpg$/.test(t.cover));}
  all[0].title="Changed";assert.notEqual(c.read()[0].title,"Changed");
});
