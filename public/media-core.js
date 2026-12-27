/* Shared, dependency-free library rules (browser and Node tests). */
(function(root,factory){var api=factory();if(typeof module==="object"&&module.exports)module.exports=api;else root.BrMedia=api;})(typeof globalThis!=="undefined"?globalThis:this,function(){
  function kind(item){return item.media==="video"||(!item.media&&item.blob&&/^video\//.test(item.blob.type))?"video":"photo";}
  function validType(type,media){return media==="video"?/^(video\/(mp4|webm|quicktime))$/i.test(type):/^image\/(jpeg|png|webp)$/i.test(type);}
  function fileName(type){return "AI-Bratishka."+({"image/png":"png","image/jpeg":"jpg","image/webp":"webp","video/mp4":"mp4","video/webm":"webm","video/quicktime":"mov"}[type]||"bin");}
  function select(items,media,fav,sort){return items.filter(function(x){return (media==="all"||kind(x)===media)&&(!fav||x.favorite===true);}).sort(function(a,b){return sort==="old"?a.id-b.id:b.id-a.id;});}
  function jobs(items,media,status){return items.filter(function(x){return (media==="all"||x.media===media)&&(status==="all"||(status==="active"?["preparing","queued","starting","running","uncertain"].includes(x.status):x.status===status));}).sort(function(a,b){return b.ts-a.ts;});}
  function templateKey(t){return JSON.stringify([t.c,t.n,t.favoriteGender||t.g||"u"]);}
  function templateList(items,opts){var q=opts.query.trim().toLocaleLowerCase("ru");return items.filter(function(t){return (opts.cat==="Все"||t.c===opts.cat)&&(opts.gender==="Все"||(t.g||"u")===opts.gender)&&(!opts.onlyFav||opts.favorites.has(templateKey(t)))&&(!q||(t.n+" "+t.c).toLocaleLowerCase("ru").includes(q));});}
  return {kind:kind,validType:validType,fileName:fileName,select:select,jobs:jobs,templateKey:templateKey,templateList:templateList};
});
