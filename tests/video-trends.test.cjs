const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const read=name=>fs.readFileSync(path.join(__dirname,"../public",name),"utf8");
test("video trends are the first home catalogue section and effects stay in Video",()=>{
  const html=read("index.html"),main=html.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)[1];
  assert.match(main,/<header class="hero">/);
  assert.match(main.match(/<section\b[^>]*>/)[0],/id="video-trends"/);
  assert.match(main,/<h2 id="video-trends-title">🔥 Трендовые видео<\/h2>/);
  assert(!main.includes("Видеоэффекты"));
  assert(!main.includes("data-effect="));
  assert.match(main,/<h2>Шаблоны фото<\/h2>/);
  const video=read("video.js");
  assert.match(video,/id="fx-grid"/);
  assert.match(video,/navs\[3\]\.addEventListener\("click", render\)/);
  assert.match(video,/\["alive","Живое фото"/);
  assert(!video.includes("#allVideo"));
  assert.match(html,/<script src="\/video-trends\.js"><\/script>/);
});
function mockElement(){
  return {children:[],dataset:{},attrs:{},hidden:false,textContent:"",className:"",
    classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v;},addEventListener(k,fn){this[k]=fn;},
    appendChild(n){this.children.push(n);},append(...nodes){this.children.push(...nodes);},
    replaceChildren(){this.children=[];},querySelectorAll(){return this.children;}};
}
test("trends have working category filters, no fake media, and honest empty state",()=>{
  const elements=Object.fromEntries(["video-trend-filters","video-trend-list","video-trend-empty"].map(id=>[id,mockElement()]));
  const document={getElementById(id){return elements[id];},createElement(){return mockElement();}};
  vm.runInNewContext(read("video-trends.js"),{document});
  const filters=elements["video-trend-filters"],list=elements["video-trend-list"],empty=elements["video-trend-empty"];
  assert.deepEqual(filters.children.map(b=>b.textContent),["Все","Кино","Музыка","Reels","Реклама","AI-аватары"]);
  assert.equal(filters.children[0].attrs["aria-pressed"],"true");
  filters.children[3].click();assert.equal(filters.children[3].attrs["aria-pressed"],"true");assert.equal(filters.children[0].attrs["aria-pressed"],"false");
  assert.equal(list.hidden,true);assert.equal(list.children.length,0);assert.equal(empty.hidden,false);assert.equal(empty.textContent,"Видеопримеры пока не добавлены.");
});
test("approved example files can be filtered and opened in a native video player",()=>{
  const elements=Object.fromEntries(["video-trend-filters","video-trend-list","video-trend-empty"].map(id=>[id,mockElement()]));
  const document={getElementById(id){return elements[id];},createElement(tag){return Object.assign(mockElement(),{tag});}};
  const source=read("video-trends.js").replace("var trends=[];",'var trends=[{title:"Пример",category:"Кино",src:"/video-trends/example.mp4"}];');
  vm.runInNewContext(source,{document});
  const filters=elements["video-trend-filters"],list=elements["video-trend-list"],empty=elements["video-trend-empty"];
  assert.equal(list.hidden,false);assert.equal(empty.hidden,true);const player=list.children[0].children[0];assert.equal(player.tag,"video");assert.equal(player.controls,true);assert.equal(player.playsInline,true);assert.equal(player.preload,"none");
  filters.children[2].click();assert.equal(list.children.length,0);assert.equal(empty.hidden,false);
  filters.children[1].click();assert.equal(list.children.length,1);assert.equal(empty.hidden,true);
});
