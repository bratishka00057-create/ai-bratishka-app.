(function(root,factory){
  if(typeof module==="object"&&module.exports)module.exports=factory();
  else root.BrTemplateDrafts=factory();
})(typeof window==="object"?window:globalThis,function(){
"use strict";
var KEY="bratishka-preview-template-drafts-v1";
var RATIOS=["","1:1","3:4","4:3","2:3","3:2","4:5","5:4","9:16","16:9"];
var GENDERS=["m","f","u"];
function normalize(value,categories){
  if(!value||typeof value!=="object")return null;
  var title=typeof value.title==="string"?value.title.trim():"",prompt=typeof value.prompt==="string"?value.prompt.trim():"";
  if(!title||title.length>100||!prompt||prompt.length>4500||!categories.includes(value.category)||!GENDERS.includes(value.gender)||!RATIOS.includes(value.ratio)||typeof value.photo!=="boolean"||typeof value.visible!=="boolean")return null;
  return {title,category:value.category,gender:value.gender,ratio:value.ratio,photo:value.photo,visible:value.visible,prompt};
}
function original(t){return {title:t.title,category:t.category,gender:t.gender,ratio:t.ratio,photo:t.photo,visible:true,prompt:t.prompt};}
function fingerprint(t){var s=JSON.stringify([original(t),t.cover]),h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619);}return (h>>>0).toString(16);}
function open(storage,items,categories){
  var rows=new Map(items.map(t=>[t.id,t])),drafts=new Map(),ignored=0;
  try{
    var raw=storage?.getItem(KEY);if(raw&&raw.length<=1000000){
      var parsed=JSON.parse(raw);
      if(Array.isArray(parsed))for(var row of parsed){
        var t=rows.get(row?.id),value=normalize(row?.value,categories);
        if(t&&value&&row.base===fingerprint(t))drafts.set(t.id,value);else ignored++;
      }
    }
  }catch{ignored++;}
  function persist(){
    try{
      if(!storage)return false;
      var raw=JSON.stringify([...drafts].map(([id,value])=>({id,base:fingerprint(rows.get(id)),value})));
      if(raw.length>1000000)return false;storage.setItem(KEY,raw);return true;
    }catch{return false;}
  }
  function save(id,value){
    var t=rows.get(id),v=normalize(value,categories);if(!t||!v)return {ok:false};
    if(JSON.stringify(v)===JSON.stringify(original(t)))drafts.delete(id);else drafts.set(id,v);
    return {ok:true,persisted:persist()};
  }
  function reset(id){if(!rows.has(id))return {ok:false};drafts.delete(id);return {ok:true,persisted:persist()};}
  function get(id){var t=rows.get(id);return t?{...original(t),...drafts.get(id)}:null;}
  return {get,save,reset,has:id=>drafts.has(id),count:()=>drafts.size,ignored};
}
return {normalize,original,fingerprint,open,RATIOS,GENDERS};
});
