const test=require("node:test");
const assert=require("node:assert/strict");
const M=require("../public/media-core.js");
test("legacy photos and local video entries are classified correctly",()=>{
  assert.equal(M.kind({blob:{type:"image/png"}}),"photo");
  assert.equal(M.kind({media:"video",blob:{type:"video/mp4"}}),"video");
  assert.equal(M.kind({blob:{type:"video/webm"}}),"video");
});
test("gallery filters favorite, media, and sorts without mutating source",()=>{
  const list=[{id:2,media:"photo",favorite:true},{id:4,media:"video",favorite:true},{id:1,media:"photo"},{id:3,media:"video"}];
  assert.deepEqual(M.select(list,"all",false,"new").map(x=>x.id),[4,3,2,1]);
  assert.deepEqual(M.select(list,"video",true,"old").map(x=>x.id),[4]);
  assert.deepEqual(M.select(list,"photo",false,"old").map(x=>x.id),[1,2]);
  assert.deepEqual(list.map(x=>x.id),[2,4,1,3]);
});
test("job state filter separates queued/running, succeeded, failed",()=>{
  const list=[{ts:1,media:"video",status:"starting"},{ts:2,media:"photo",status:"running"},{ts:3,media:"video",status:"succeeded"},{ts:4,media:"photo",status:"failed"}];
  assert.deepEqual(M.jobs(list,"all","active").map(x=>x.ts),[2,1]);
  assert.deepEqual(M.jobs(list,"video","succeeded").map(x=>x.ts),[3]);
  assert.deepEqual(M.jobs(list,"video","failed"),[]);
});
test("files whitelist and extensions prevent unsafe media masquerading as photo",()=>{
  assert.equal(M.validType("image/jpeg","photo"),true);
  assert.equal(M.validType("video/mp4","video"),true);
  assert.equal(M.validType("text/html","photo"),false);
  assert.equal(M.validType("image/svg+xml","photo"),false);
  assert.equal(M.validType("video/mp4","photo"),false);
  assert.equal(M.fileName("video/mp4"),"AI-Bratishka.mp4");
  assert.equal(M.fileName("image/jpeg"),"AI-Bratishka.jpg");
});
test("template favorites use consistent keys and category, gender and query filters",()=>{
  const a={c:"Автомобили",n:"Зимний лес",g:"m"},b={c:"Автомобили",n:"Зимний лес",g:"f"},c={c:"Портреты",n:"Свет",g:"u"};
  assert.notEqual(M.templateKey(a),M.templateKey(b));
  const favorites=new Set([M.templateKey(a)]);
  assert.deepEqual(M.templateList([a,b,c],{cat:"Все",gender:"Все",query:"автомобили",onlyFav:true,favorites}),[a]);
  assert.deepEqual(M.templateList([a,b,c],{cat:"Все",gender:"f",query:"ЗИМНИЙ",onlyFav:false,favorites}),[b]);
});
