/* Local-only upload checks, shared by photo and video forms. */
(function(root,factory){var api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BrUpload=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
  "use strict";
  var MB=1024*1024,MAX_SOURCE=10*MB,MAX_PREPARED=5*MB,MAX_PAIR=7*MB;
  var FORMATS=["image/jpeg","image/png","image/webp"];
  var formatError="Выбери JPEG, PNG или WebP. На iPhone сохрани HEIC как JPEG.";
  async function check(f){
    if(!f||!FORMATS.includes(f.type))throw Error(formatError);
    if(!Number.isFinite(f.size)||f.size<=0)throw Error("Файл пустой. Выбери другое фото.");
    if(f.size>MAX_SOURCE)throw Error("Фото больше 10 МБ. Уменьши его и попробуй снова.");
    var b=new Uint8Array(await f.slice(0,12).arrayBuffer()),eq=(i,a)=>a.every((v,n)=>b[i+n]===v);
    var valid=f.type==="image/jpeg"?eq(0,[255,216,255]):f.type==="image/png"?eq(0,[137,80,78,71,13,10,26,10]):eq(0,[82,73,70,70])&&eq(8,[87,69,66,80]);
    if(!valid)throw Error("Файл не соответствует формату JPEG, PNG или WebP.");
    return f;
  }
  async function bitmap(f){
    await check(f);
    var image;
    try{image=await createImageBitmap(f);}catch{throw Error("Не удалось открыть фото. Выбери другое изображение.");}
    if(!image.width||!image.height){if(image.close)image.close();throw Error("Изображение повреждено.");}
    return image;
  }
  async function inspect(f){var b=await bitmap(f);try{return f;}finally{if(b.close)b.close();}}
  async function prepare(f){
    var b=await bitmap(f);
    try{
      var s=Math.min(1,1536/Math.max(b.width,b.height)),c=document.createElement("canvas");
      c.width=Math.max(1,Math.round(b.width*s));c.height=Math.max(1,Math.round(b.height*s));
      c.getContext("2d").drawImage(b,0,0,c.width,c.height);
      var blob=await new Promise(function(resolve,reject){c.toBlob(function(x){x?resolve(x):reject(Error("Не удалось подготовить фото."));},"image/jpeg",.9);});
      if(blob.type!=="image/jpeg"||!blob.size||blob.size>MAX_PREPARED)throw Error("Подготовленное фото слишком большое или не удалось преобразовать.");
      var o=Math.min(1,1024/Math.max(b.width,b.height));
      return {blob:blob,w:Math.max(256,Math.round(b.width*o/16)*16),h:Math.max(256,Math.round(b.height*o/16)*16)};
    }finally{if(b.close)b.close();}
  }
  // Selection is invalidated on replace/clear. An old async decode must never restore a discarded file.
  function selection(validator){
    validator=validator||inspect;
    var seq=0,state={file:null,pending:false,error:""};
    function clear(){seq++;state={file:null,pending:false,error:""};return state;}
    async function choose(f){
      if(!f)return clear();
      var n=++seq;state={file:null,pending:true,error:""};
      try{await validator(f);if(n===seq)state={file:f,pending:false,error:""};}
      catch(e){if(n===seq)state={file:null,pending:false,error:e.message||"Не удалось открыть фото."};}
      return state;
    }
    function requireReady(){if(state.pending)throw Error("Дождись проверки фото.");if(state.error)throw Error("Исправь или удали неподходящее фото.");return state.file;}
    return {get:()=>state,clear:clear,choose:choose,requireReady:requireReady};
  }
  function checkPair(first,second){if(!first&&second)throw Error("Сначала выбери первое фото.");if((first?.size||0)+(second?.size||0)>MAX_PAIR)throw Error("Два фото вместе слишком большие. Уменьши их.");}
  return {check:check,inspect:inspect,prepare:prepare,selection:selection,checkPair:checkPair};
});
