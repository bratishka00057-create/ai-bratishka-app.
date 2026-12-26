(function () {
  var studio=document.getElementById("studio"), body=studio.querySelector(".sbody"), heading=studio.querySelector(".sbar .disp");
  var originalTitle=heading.textContent, photoPreview=null, returnY=0;
  function empty(media,message){
    media.replaceChildren();
    var p=document.createElement("p");p.className="template-preview-empty";p.textContent=message;media.appendChild(p);
  }
  function create(options){
    var section=document.createElement("div");section.className="template-preview";
    var media=document.createElement("div");media.className="template-preview-media";section.appendChild(media);
    if(options.src){
      var el=document.createElement(options.kind==="video"?"video":"img");
      if(options.kind==="video"){
        el.controls=true;el.playsInline=true;el.preload="metadata";
        if(options.poster)el.poster=options.poster;
      }else{el.alt="Пример шаблона «"+options.title+"»";}
      el.addEventListener("error",function(){if(el.isConnected)empty(media,"Не удалось загрузить пример. Шаблон можно использовать.");},{once:true});
      el.src=options.src;media.appendChild(el);
    }else{
      empty(media,options.kind==="video"?"Видеопример пока не добавлен.":"Фотопример пока не добавлен.");
    }
    if(options.description){var p=document.createElement("p");p.className="template-preview-description";p.textContent=options.description;section.appendChild(p);}
    var label=document.createElement("h2");label.className="template-preview-studio-title";label.textContent="Создать по шаблону";section.appendChild(label);
    return section;
  }
  function clearPhoto(){
    if(!photoPreview)return;
    photoPreview.remove();photoPreview=null;heading.textContent=originalTitle;
    studio.classList.remove("template-studio");
    window.scrollTo({top:returnY,behavior:"instant"});
  }
  function mountPhoto(options){
    if(photoPreview)clearPhoto();
    returnY=window.scrollY;
    photoPreview=create(options);body.prepend(photoPreview);
    heading.textContent=options.title;studio.classList.add("template-studio");
    studio.scrollTop=0;
  }
  new MutationObserver(function(){if(studio.hidden)clearPhoto();else studio.scrollTop=0;}).observe(studio,{attributes:true,attributeFilter:["hidden"]});
  window.BrTemplateDetail={create:create,mountPhoto:mountPhoto};
})();
