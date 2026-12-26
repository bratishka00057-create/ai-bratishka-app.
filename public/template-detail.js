(function () {
  var dialog=document.createElement("dialog");
  dialog.className="template-detail";
  dialog.setAttribute("aria-labelledby","template-detail-title");
  dialog.innerHTML='<header class="template-detail-head"><div><p id="template-detail-kind"></p><h2 id="template-detail-title"></h2></div><button type="button" class="template-detail-close" aria-label="Закрыть шаблон" autofocus>×</button></header><div class="template-detail-body"><div class="template-detail-media"></div><p class="template-detail-description"></p></div><footer class="template-detail-footer"><button type="button" class="template-detail-use">Использовать шаблон</button></footer>';
  document.body.appendChild(dialog);
  var media=dialog.querySelector(".template-detail-media"), use=dialog.querySelector(".template-detail-use");
  var action=null, previousOverflow="", opener=null;
  function changed(){document.dispatchEvent(new Event("bratishka-template-detail"));}
  function empty(message){
    media.replaceChildren();
    var p=document.createElement("p");p.className="template-detail-empty";p.textContent=message;media.appendChild(p);
  }
  function stopMedia(){
    var video=media.querySelector("video");
    if(video){video.pause();video.removeAttribute("src");video.load();}
    media.replaceChildren();
  }
  function close(){
    if(!dialog.open)return;
    action=null;stopMedia();dialog.close();
    document.body.style.overflow=previousOverflow;
    if(opener&&opener.isConnected)opener.focus({preventScroll:true});
    opener=null;changed();
  }
  dialog.querySelector(".template-detail-close").onclick=close;
  dialog.addEventListener("cancel",function(e){e.preventDefault();close();});
  use.onclick=function(){var fn=action;close();if(fn)fn();};
  function open(options){
    if(dialog.open)close();
    opener=document.activeElement;action=options.onUse;
    dialog.querySelector("#template-detail-title").textContent=options.title;
    dialog.querySelector("#template-detail-kind").textContent=options.kind==="video"?"Видео · 5 сек":"Фото · шаблон";
    dialog.querySelector(".template-detail-description").textContent=options.description||"";
    stopMedia();
    if(options.src){
      var el=document.createElement(options.kind==="video"?"video":"img");
      if(options.kind==="video"){
        el.controls=true;el.playsInline=true;el.preload="metadata";
        if(options.poster)el.poster=options.poster;
      }else{el.alt="Пример шаблона «"+options.title+"»";}
      el.addEventListener("error",function(){if(el.isConnected)empty("Не удалось загрузить пример. Шаблон можно использовать.");},{once:true});
      el.src=options.src;media.appendChild(el);
    }else{
      empty(options.kind==="video"?"Видеопример пока не добавлен.":"Фотопример пока не добавлен.");
    }
    previousOverflow=document.body.style.overflow;document.body.style.overflow="hidden";
    dialog.showModal();
    dialog.querySelector(".template-detail-body").scrollTop=0;changed();
  }
  window.BrTemplateDetail={open:open,close:close,isOpen:function(){return dialog.open;}};
})();
