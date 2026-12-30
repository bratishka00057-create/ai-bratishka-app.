(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var H = { "X-Telegram-Init-Data": (tg && tg.initData) || "" };
  var $ = function (s) { return document.querySelector(s); };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  var st = document.createElement("style");
  st.textContent = ".pg{position:fixed;inset:0;z-index:15;background:#050505;overflow:auto;padding:calc(env(safe-area-inset-top,0px) + 8px) 16px calc(110px + env(safe-area-inset-bottom,0px))}.pg[hidden]{display:none}" +
    ".pgh{padding:14px 0;font-size:26px;color:#f0bd4a;font-family:'Barlow Condensed','Arial Narrow',sans-serif;font-style:italic;font-weight:800}" +
    ".pgd{color:#9d9584;font-size:13px;margin-bottom:12px;line-height:1.5}.pg .empty{text-align:center;color:#9d9584;padding:40px 10px;border:1px dashed rgba(240,189,74,.3);border-radius:18px}" +
    ".gg{display:grid;grid-template-columns:1fr 1fr;gap:10px}.gi{aspect-ratio:1;border-radius:16px;overflow:hidden;border:1px solid rgba(240,189,74,.4);padding:0;background:#000}.gi img{width:100%;height:100%;object-fit:cover;display:block}" +
    ".hr{display:flex;gap:12px;align-items:center;padding:10px;border:1px solid rgba(240,189,74,.25);border-radius:16px;margin-bottom:10px;background:#0d0b08}.hr img{width:64px;height:64px;border-radius:12px;object-fit:cover;flex:none}" +
    ".hr div{flex:1;min-width:0;font-size:13px}.hr small{color:#9d9584;display:block;margin-bottom:2px}.hr p{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
    ".pb{padding:11px 16px;border-radius:99px;border:1px solid rgba(240,189,74,.45);color:#f0bd4a;font-weight:700;font-size:14px}.pb.main{background:linear-gradient(180deg,#fadc8a,#d9a02a);color:#1a1204;border-color:transparent}" +
    ".row2{display:flex;gap:10px;margin-top:12px;flex-wrap:wrap}.big{width:100%;border-radius:18px;border:1px solid rgba(240,189,74,.4)}" +
    ".card{border:1px solid rgba(240,189,74,.4);border-radius:20px;padding:16px;background:#0d0b08;margin-bottom:12px}.card b{font-size:20px;display:block;margin-bottom:6px}.lnk{word-break:break-all;color:#f0bd4a;font-size:13px;margin:8px 0}";
  document.head.appendChild(st);

  var route = 0, M=window.BrMedia, objectUrls=[];
  function objectURL(blob){var u=URL.createObjectURL(blob);objectUrls.push(u);return u;}
  function clearURLs(){objectUrls.forEach(function(u){URL.revokeObjectURL(u);});objectUrls=[];}
  var pg = document.createElement("div"); pg.className = "pg"; pg.hidden = true; document.body.appendChild(pg);
  function show(title, html) { pg.dataset.screen=title; pg.innerHTML = '<h1 class="pgh">' + title + "</h1>" + html; pg.hidden = false; pg.scrollTop = 0; }
  function closePg() { pg.hidden = true;clearURLs(); }
  function createPhoto(){document.querySelector("nav button").click(); var hit=document.querySelector('.hit[aria-label="Создать вау"]');if(hit)hit.click();}
  function empty(icon,title,detail,action){return '<div class="premium-empty"><div class="empty-icon" aria-hidden="true">'+icon+'</div><h2>'+title+'</h2><p>'+detail+'</p>'+(action?'<button class="pb main" id="new-work">Создать фото</button>':"")+'</div>';}

  /* --- хранилище работ на устройстве --- */
  var db = null;
  function idb() {
    return new Promise(function (res) {
      if (db) return res(db);
      try {
        var r = indexedDB.open("bratishka", 1);
        r.onupgradeneeded = function () { r.result.createObjectStore("w", { keyPath: "id" }); };
        r.onsuccess = function () { db = r.result; res(db); };
        r.onerror = function () { res(null); };
      } catch (e) { res(null); }
    });
  }
  function all() {
    return idb().then(function (d) {
      if (!d) return [];
      return new Promise(function (res) {
        var q = d.transaction("w").objectStore("w").getAll();
        q.onsuccess = function () { res(q.result.sort(function (a, b) { return b.id - a.id; })); };
        q.onerror = function () { res([]); };
      });
    });
  }
  function transaction(d,work) {
    return new Promise(function(resolve,reject){
      var tx=d.transaction("w","readwrite");tx.oncomplete=function(){resolve();};tx.onabort=tx.onerror=function(){reject(tx.error||Error("Не удалось сохранить работу"));};
      try{work(tx.objectStore("w"));}catch(e){try{tx.abort();}catch(_){}reject(e);}
    });
  }
  function put(it) {
    return idb().then(function(d){
      if(!d)throw Error("Хранилище недоступно");
      return transaction(d,function(store){
        var r=store.getAll();r.onsuccess=function(){
          var list=r.result.filter(function(x){return x.id!==it.id&&(!it.jobId||x.jobId!==it.jobId);});
          // Retain original local gallery policy: latest twenty results, favorites included.
          r.result.filter(function(x){return it.jobId&&x.jobId===it.jobId&&x.id!==it.id;}).forEach(function(x){store.delete(x.id);});
          store.put(it);
          list.concat([it]).sort(function(a,b){return b.id-a.id;}).slice(20).forEach(function(x){store.delete(x.id);});
        };
      });
    });
  }
  function update(it){return idb().then(function(d){if(!d)throw Error("Хранилище недоступно");return transaction(d,function(store){store.put(it);});});}
  function del(id){return idb().then(function(d){if(!d)throw Error("Хранилище недоступно");return transaction(d,function(store){store.delete(id);});});}

  /* --- баланс --- */
  function me() { return fetch("/api/me", { headers: H }).then(function (r) { return r.json(); }).catch(function () { return {}; }); }
  var go = document.getElementById("go");
  var left = document.createElement("p");
  left.style.cssText = "color:#9d9584;font-size:13px;text-align:center;margin-top:12px";
  go.parentNode.insertBefore(left, go);
  function showLeft(d) {
    if (d.admin) left.textContent = "Безлимит";
    else if (d.free != null) left.textContent = "Баланс: " + d.bal + " ₽" + (d.free ? " · бесплатных фото: " + d.free : "") + ". Фото " + d.price_photo + " ₽, видео " + d.price_video + " ₽.";
  }
  new MutationObserver(function () { if (!$("#studio").hidden && !window.__previewSafe && tg && tg.initData) me().then(showLeft); })
    .observe($("#studio"), { attributes: true, attributeFilter: ["hidden"] });

  /* --- перехват результатов: сохраняем в галерею, обновляем счётчик --- */
  var f1 = window.fetch;
  window.fetch = function (u) {
    var isGen = u === "/api/generate";
    var pr = isGen ? $("#prompt").value : "";
    var tpl = isGen && window.__tpl ? window.__tpl : null;
    return f1.apply(this, arguments).then(function (r) {
      if (isGen && r.ok) {
        r.clone().json().then(function (a) {
          if (!a.image) return;
          var b = atob(a.image), u8 = new Uint8Array(b.length);
          for (var i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i);
          put({ id: Date.now(), prompt: pr, tpl: tpl, media:"photo", blob: new Blob([u8], { type: M.validType(a.type,"photo")?a.type:"image/png" }) }).catch(function(){});
          if (a.left != null) left.textContent = "Осталось: " + a.left;
        }).catch(function () {});
      }
      return r;
    });
  };

  /* --- экраны --- */
  function dl(blob) {
    var l=document.createElement("a"),url=URL.createObjectURL(blob);l.href=url;l.download=M.fileName(blob.type);
    document.body.appendChild(l);l.click();l.remove();setTimeout(function(){URL.revokeObjectURL(url);},30000);
  }
  function shareBlob(blob) {
    var f=new File([blob],M.fileName(blob.type),{type:blob.type});
    if(navigator.canShare&&navigator.canShare({files:[f]}))return navigator.share({files:[f]}).catch(function(e){if(e.name!=="AbortError")dl(blob);});
    dl(blob);
  }
  var galleryMedia="all",galleryFav=false,gallerySort="new";
  function viewer(it,back) {
    back=back||gallery;clearURLs();
    var video=M.kind(it)==="video",url=objectURL(it.blob);
    show("Работа",'<button class="back-link" id="vb">‹ Назад</button><div class="work-media">'+(video?'<video class="big" controls playsinline preload="metadata" src="'+url+'"></video>':'<img class="big" src="'+url+'" alt="Сохранённая работа">')+'</div><p class="work-date">'+new Date(it.id).toLocaleString("ru-RU")+' · '+(video?"Видео":"Фото")+'</p>'+(it.prompt?'<details class="work-prompt"><summary>Описание генерации</summary><p>'+esc(it.prompt)+'</p></details>':'')+'<div class="work-actions"><button class="pb main" id="vd">Скачать</button><button class="pb" id="vs">Поделиться</button><button class="pb" id="vf" aria-pressed="'+!!it.favorite+'">'+(it.favorite?"★ В избранном":"☆ В избранное")+'</button><button class="pb danger" id="vx">Удалить</button>'+(!video&&tg&&tg.initData&&!window.__previewSafe&&window.__saveToChat?'<button class="pb" id="send-work">В чат с ботом</button>':"")+'</div><p class="pgd" role="status" id="work-note"></p>');
    var note=pg.querySelector("#work-note"),fav=pg.querySelector("#vf");
    pg.querySelector("#vd").onclick=function(){dl(it.blob);};var chat=pg.querySelector("#send-work");if(chat)chat.onclick=function(){window.__saveToChat(it.blob);};
    pg.querySelector("#vs").onclick=function(){shareBlob(it.blob);};
    fav.onclick=async function(){fav.disabled=true;var next=Object.assign({},it,{favorite:!it.favorite});try{await update(next);it.favorite=next.favorite;fav.textContent=it.favorite?"★ В избранном":"☆ В избранное";fav.setAttribute("aria-pressed",String(it.favorite));}catch(e){note.textContent="Не удалось изменить избранное.";}finally{fav.disabled=false;}};
    pg.querySelector("#vx").onclick=async function(){if(!confirm("Удалить эту работу с устройства?"))return;try{await del(it.id);if(note.isConnected)back();}catch(e){note.textContent="Не удалось удалить работу.";}};
    pg.querySelector("#vb").onclick=back;
  }
  function filters(choices,selected,attr){
    return choices.map(function(x){return '<button class="filter-chip" data-'+attr+'="'+x[0]+'" aria-pressed="'+(x[0]===selected)+'">'+x[1]+'</button>';}).join("");
  }
  var galleryMode="local",cloudSeq=0;
  function storageTabs(){return '<div class="filter-strip" aria-label="Хранилище">'+filters([["local","На устройстве"],["cloud","В облаке"]],galleryMode,"storage")+'</div>';}
  function wireStorage(){pg.querySelectorAll("[data-storage]").forEach(function(b){b.onclick=function(){galleryMode=b.dataset.storage;gallery();};});}
  async function cloudGallery(){
    var current=route,seq=++cloudSeq;clearURLs();
    show("Галерея",storageTabs()+'<div class="card"><b>Облачная медиатека</b><p class="pgd" id="cloud-state" role="status">Загружаем работы…</p><div id="cloud-items"></div></div>');wireStorage();
    var state=pg.querySelector("#cloud-state"),target=pg.querySelector("#cloud-items");
    if(window.__previewSafe){state.textContent="Облачное хранилище пока не подключено в Preview. Твои локальные работы остаются на устройстве.";return;}
    if(!H["X-Telegram-Init-Data"]){state.textContent="Открой студию через Telegram, чтобы увидеть свои работы.";return;}
    try{
      var r=await fetch("/api/media",{headers:H});
      if(!r.ok)throw Error(r.status===503?"Облачное хранилище пока недоступно.":"Не удалось загрузить медиатеку.");
      var a=await r.json();if(current!==route||seq!==cloudSeq||!target.isConnected)return;
      state.textContent=a.used.items+" / "+a.limits.items+" работ · "+(a.used.bytes/1e6).toFixed(1)+" / "+a.limits.bytes/1e6+" МБ · хранение до "+a.limits.retentionDays+" дней";
      if(!a.items.length){target.innerHTML=empty("▧","Твоё облако пока пустое","Здесь будут новые сохранённые результаты. Старые локальные работы автоматически не переносятся.",false);return;}
      var grid=document.createElement("div");grid.className="gg";target.appendChild(grid);
      a.items.forEach(function(it){
        var b=document.createElement("button");b.className="gi cloud-tile";
        var kind=document.createElement("strong");kind.textContent=(it.media==="video"?"▶ Видео":"▧ Фото")+(it.favorite?" · ★":"");
        var date=document.createElement("small");date.textContent=new Date(it.created).toLocaleDateString("ru-RU");
        b.append(kind,date);grid.appendChild(b);
        b.onclick=async function(){b.disabled=true;state.textContent="Открываем работу…";try{
          var f=await fetch("/api/media?id="+encodeURIComponent(it.id),{headers:H});if(!f.ok)throw Error("Работа сейчас недоступна.");
          var blob=await f.blob();if(!M.validType(blob.type,it.media))throw Error("Формат не поддерживается.");
          if(b.isConnected&&route===current&&seq===cloudSeq)cloudViewer(it,blob);
        }catch(e){if(state.isConnected)state.textContent=e.message;}finally{b.disabled=false;}};
      });
    }catch(e){if(state.isConnected)state.textContent=e.message;}
  }
  function cloudViewer(it,blob){
    clearURLs();var url=objectURL(blob),video=it.media==="video",q="?id="+encodeURIComponent(it.id);
    show("Работа",'<button class="back-link" id="vb">‹ Назад</button><div class="work-media">'+(video?'<video class="big" controls playsinline src="'+url+'"></video>':'<img class="big" src="'+url+'" alt="Облачная работа">')+'</div><p class="work-date">В облаке до '+new Date(it.expires).toLocaleDateString("ru-RU")+'</p><div class="work-actions"><button class="pb main" id="vd">Скачать</button><button class="pb" id="vs">Поделиться</button><button class="pb" id="vf">'+(it.favorite?"★ В избранном":"☆ В избранное")+'</button><button class="pb danger" id="vx">Удалить из облака</button></div><p class="pgd" role="status" id="work-note"></p>');
    var note=pg.querySelector("#work-note"),fav=pg.querySelector("#vf"),remove=pg.querySelector("#vx");
    pg.querySelector("#vb").onclick=gallery;pg.querySelector("#vd").onclick=function(){dl(blob);};pg.querySelector("#vs").onclick=function(){shareBlob(blob);};
    fav.onclick=async function(){fav.disabled=true;try{var r=await fetch("/api/media/favorite"+q,{method:"POST",headers:Object.assign({},H,{"Content-Type":"application/json"}),body:JSON.stringify({favorite:!it.favorite})});if(!r.ok)throw Error();it.favorite=(await r.json()).item.favorite;fav.textContent=it.favorite?"★ В избранном":"☆ В избранное";}catch{note.textContent="Не удалось обновить избранное.";}finally{fav.disabled=false;}};
    remove.onclick=async function(){if(!confirm("Удалить работу из облака? Локальные копии останутся."))return;remove.disabled=true;try{var r=await fetch("/api/media"+q,{method:"DELETE",headers:H});if(!r.ok)throw Error();if(note.isConnected)gallery();}catch{note.textContent="Не удалось удалить работу. Попробуй снова.";}finally{remove.disabled=false;}};
  }
  function gallery(){
    if(galleryMode==="cloud"){cloudGallery();return;}
    var current=route,seq=++cloudSeq;all().then(function(l){
      if(current!==route||seq!==cloudSeq)return;clearURLs();
      var list=M.select(l,galleryMedia,galleryFav,gallerySort);
      var controls='<div class="page-intro"><p>На этом устройстве</p><span class="count">'+l.length+' / 20</span></div><div class="filter-strip" aria-label="Тип работы">'+filters([["all","Все"],["photo","Фото"],["video","Видео"]],galleryMedia,"gm")+'</div><div class="library-tools"><button class="filter-chip" id="gfav" aria-pressed="'+galleryFav+'">☆ Избранное</button><label class="sort-label">Сортировка <select id="gsort" aria-label="Сортировка"><option value="new"'+(gallerySort==="new"?" selected":"")+'>Новые</option><option value="old"'+(gallerySort==="old"?" selected":"")+'>Старые</option></select></label></div>';
      var body=list.length?'<div class="gg">'+list.map(function(it,i){var url=objectURL(it.blob),video=M.kind(it)==="video";return '<button class="gi media-tile" aria-label="Открыть '+(video?"видео":"фото")+' '+(i+1)+'" data-i="'+i+'">'+(video?'<video src="'+url+'" preload="metadata" muted playsinline></video>':'<img src="'+url+'" alt="">')+'<span class="tile-meta">'+(video?"▶ Видео":"Фото")+(it.favorite?" · ★":"")+'</span></button>';}).join("")+'</div>':empty("▧",galleryFav?"Нет избранных работ":galleryMedia==="video"?"Нет сохранённых видео":l.length?"Нет работ в этой категории":"Твоя галерея пока пуста",galleryMedia==="video"?"Готовые видео можно сохранить из Истории.":galleryFav?"Добавляй работы в избранное при просмотре.":"Создай первую работу — она сохранится на этом устройстве.",!galleryFav&&galleryMedia!=="video");
      show("Галерея",storageTabs()+controls+body+'<p class="storage-note">Хранятся последние 20 работ, включая избранные. Скачай важные файлы — очистка данных браузера удалит локальную галерею.</p>');
      wireStorage();
      pg.querySelectorAll("[data-gm]").forEach(function(b){b.onclick=function(){galleryMedia=b.dataset.gm;gallery();};});
      pg.querySelector("#gfav").onclick=function(){galleryFav=!galleryFav;gallery();};
      pg.querySelector("#gsort").onchange=function(){gallerySort=this.value;gallery();};
      var newWork=pg.querySelector("#new-work");if(newWork)newWork.onclick=createPhoto;
      pg.querySelectorAll(".gi").forEach(function(b){b.onclick=function(){viewer(list[Number(b.dataset.i)]);};});
    });
  }
  var historyMedia="all",historyStatus="all";
  async function serverHistory() {
    var target=pg.querySelector("#server-jobs"); if(!target)return;
    try {
      var r=await fetch("/api/history",{headers:H});
      if(!r.ok){target.textContent=r.status===401?"Серверная история доступна при входе через Telegram.":"Серверная история сейчас недоступна. Попробуй обновить.";return;}
      var a=await r.json();if(!target.isConnected)return;
      var jobs=M.jobs(a.jobs||[],historyMedia,historyStatus); target.textContent="";
      if(!jobs.length){target.textContent="Нет задач по выбранным фильтрам.";return;}
      jobs.forEach(function(j){
        var card=document.createElement("div");card.className="card job-card";card.dataset.status=j.status;
        var title=document.createElement("b");title.textContent=(j.media==="video"?"Видео":"Фото")+" · "+({preparing:"Подготовка",queued:"В очереди",starting:"Запуск",running:"В работе",uncertain:"Требует проверки",succeeded:"Готово",failed:"Не удалось"}[j.status]||j.status);
        card.appendChild(title);
        var date=document.createElement("p");date.className="pgd";date.textContent=new Date(j.ts).toLocaleString("ru-RU");card.appendChild(date);
        if(j.status==="uncertain"){var note=document.createElement("p");note.className="pgd";note.textContent="Не запускай повторно: задача требует сверки с поставщиком. Напиши в поддержку.";card.appendChild(note);}
        if(j.status==="succeeded"){
          if(j.archive==="limited"||j.archive==="unsupported"){var warning=document.createElement("p");warning.className="pgd";warning.textContent="Облачная копия не сохранена. Скачай файл, пока он доступен.";card.appendChild(warning);}
          var btn=document.createElement("button");btn.className="pb main";btn.textContent="Открыть файл";
          btn.onclick=async function(){btn.disabled=true;try{
            var f=await fetch("/api/task?id="+encodeURIComponent(j.id),{headers:H});
            if(!f.ok||(f.headers.get("Content-Type")||"").includes("json"))throw Error("Файл пока недоступен");
            var blob=await f.blob();if(!M.validType(blob.type,j.media))throw Error("Формат файла не поддерживается");
            if(!card.isConnected)return;
            var url=objectURL(blob),el=document.createElement(j.media==="video"?"video":"img");el.className="big";el.src=url;
            if(j.media==="video"){el.controls=true;el.playsInline=true;}card.appendChild(el);
            var actions=document.createElement("div");actions.className="row2";
            var down=document.createElement("button");down.className="pb main";down.textContent="Скачать";down.onclick=function(){dl(blob);};actions.appendChild(down);
            var save=document.createElement("button");save.className="pb";save.textContent="В галерею";save.onclick=async function(){
              save.disabled=true;try{if(blob.size>30*1024*1024)throw Error("Файл больше 30 МБ — скачай его напрямую");var existing=(await all()).find(function(x){return x.jobId===j.id;});if(!existing)await put({id:Date.now(),jobId:j.id,media:j.media,blob:blob});save.textContent="В галерее ✓";}catch(e){save.textContent=e.message;save.disabled=false;}
            };actions.appendChild(save);card.appendChild(actions);btn.remove();
          }catch(e){btn.textContent=e.message;btn.disabled=false;}};
          card.appendChild(btn);
        }
        target.appendChild(card);
      });
    }catch(e){if(target.isConnected)target.textContent="Не удалось загрузить серверную историю.";}
  }
  function history() {
    var current=route;
    all().then(function (l) {
      if(current!==route)return;
      clearURLs();
      var head='<div class="page-intro"><p>Статус и результаты генераций</p><button class="pb" id="refresh-jobs">Обновить</button></div><div class="filter-strip" aria-label="Тип задачи">'+filters([["all","Все"],["photo","Фото"],["video","Видео"]],historyMedia,"hm")+'</div><div class="filter-strip" aria-label="Статус задачи">'+filters([["all","Любой статус"],["active","В работе"],["succeeded","Готово"],["failed","Ошибка"]],historyStatus,"hs")+'</div><h2 class="section-title">Задачи</h2><div id="server-jobs" class="history-status">Загружаю задачи…</div><h2 class="section-title">На этом устройстве</h2>';
      l=M.select(l,historyMedia,false,"new");if(historyStatus!=="all"&&historyStatus!=="succeeded")l=[];
      function wire(){pg.querySelector("#refresh-jobs").onclick=history;pg.querySelectorAll("[data-hm]").forEach(function(b){b.onclick=function(){historyMedia=b.dataset.hm;history();};});pg.querySelectorAll("[data-hs]").forEach(function(b){b.onclick=function(){historyStatus=b.dataset.hs;history();};});serverHistory();}
      if(!l.length){show("История",head+empty("◷","Здесь пока нет работ","Работы появятся после генерации или сохранения из истории.",false));wire();return;}

      show("История", head + l.map(function (it, i) {
        var d = new Date(it.id).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
        var video=M.kind(it)==="video",url=objectURL(it.blob);
        return '<div class="hr"><button class="history-thumb" aria-label="Открыть работу '+(i+1)+'">'+(video?'<video src="'+url+'" muted playsinline preload="metadata"></video>':'<img src="'+url+'" alt="">')+'</button><div><small>'+d+' · '+(video?"Видео":"Фото")+'</small><p>'+esc(it.prompt||"Сохранённая работа")+'</p></div><button class="pb" data-i="'+i+'">'+(video||!it.prompt?"Открыть":"Повторить")+'</button></div>';
      }).join(""));
      wire();
      pg.querySelectorAll(".hr").forEach(function (row, i) {
        row.querySelectorAll(".history-thumb, div").forEach(function (el) {
          el.style.cursor = "pointer";
          el.onclick = function () { viewer(l[i], history); };
        });
      });
      pg.querySelectorAll(".hr .pb").forEach(function (b) {
        b.onclick = function () {
          var it = l[Number(b.dataset.i)];
          if(M.kind(it)==="video"||!it.prompt){viewer(it,history);return;}
          closePg();
          window.__tpl = it.tpl || null;
          $("#prompt").value = it.prompt;
          var hit = document.querySelector('.hit[aria-label="Создать вау"]'); if (hit) hit.click();
        };
      });
    });
  }
  function video() {
    show("Видео", '<div class="empty">Раздел видео скоро появится: оживление фото и ролики по тексту.</div>');
  }
  function helpId(){return window.crypto&&crypto.randomUUID?crypto.randomUUID():Date.now()+"-"+Math.random().toString(36).slice(2)+"-support";}
  var helpStatus={open:"Ожидает ответа",answered:"Ответ отправлен",closed:"Закрыто"};
  async function helpRequest(path,body){
    var r=await fetch(path,{headers:Object.assign({},H,body?{"Content-Type":"application/json"}:{}),...(body?{method:"POST",body:JSON.stringify(body)}:{})});
    var d=await r.json();if(!r.ok)throw Error(r.status===401?"Войди через Telegram.":r.status===403?"Доступ только владельцу.":d.error||"Сервис недоступен.");return d;
  }
  function adminSupport(status){
    status=status||"open";var preview=!!window.__previewSafe;
    show("Обращения",'<button class="back-link" id="help-back">‹ Управление</button><div class="filter-strip">'+filters([["open","Новые"],["answered","С ответом"],["closed","Закрытые"],["all","Все"]],status,"help-status")+'</div><div class="help-actions"><input id="help-uid" inputmode="numeric" maxlength="20" placeholder="Telegram ID" aria-label="Telegram ID пользователя"><button class="pb" id="help-find">Найти</button><button class="pb" id="help-refresh">↻</button></div><p class="pgd" id="help-note" role="status">'+(preview?"Preview: реальные обращения скрыты.":"Последние 50 обращений по статусу.")+'</p><div id="help-items"></div>');
    var note=pg.querySelector("#help-note"),items=pg.querySelector("#help-items"),refresh=pg.querySelector("#help-refresh"),find=pg.querySelector("#help-find");
    pg.querySelector("#help-back").onclick=adminPanel;
    pg.querySelectorAll("[data-help-status]").forEach(function(b){b.onclick=function(){adminSupport(b.dataset.helpStatus);};});
    find.disabled=refresh.disabled=preview;
    find.onclick=function(){var uid=pg.querySelector("#help-uid").value.trim();if(!/^\d{1,20}$/.test(uid)){note.textContent="Введи Telegram ID.";return;}adminThread(uid,status);};
    async function load(){
      refresh.disabled=true;note.textContent="Загружаем…";items.textContent="";
      try{var d=await helpRequest("/api/admin/support?status="+encodeURIComponent(status));if(!note.isConnected)return;
        note.textContent="Последние 50 обращений по статусу.";
        items.innerHTML=d.items.map(function(t){return '<button class="help-item" data-help-uid="'+esc(t.uid)+'"><span><strong>Пользователь '+esc(t.uid)+'</strong><small>'+esc(new Date(t.updated).toLocaleString("ru-RU"))+'</small></span><span class="help-state">'+esc(helpStatus[t.status]||t.status)+' ›</span></button>';}).join("")||'<div class="empty">Обращений нет</div>';
        items.querySelectorAll("[data-help-uid]").forEach(function(b){b.onclick=function(){adminThread(b.dataset.helpUid,status);};});
      }catch(e){if(note.isConnected)note.textContent=e.message;}finally{if(refresh.isConnected)refresh.disabled=false;}
    }
    refresh.onclick=load;if(!preview)load();else items.innerHTML='<div class="empty">Диалоги доступны владельцу в рабочем боте.</div>';
  }
  function adminThread(uid,filter){
    show("Диалог",'<button class="back-link" id="thread-back">‹ Обращения</button><div class="card"><h2>Пользователь '+esc(uid)+'</h2><p class="pgd" id="thread-state"></p><div class="help-chat" id="thread-list"></div><textarea class="help-text" id="thread-text" maxlength="1000" placeholder="Ответ пользователю" aria-label="Ответ пользователю" disabled></textarea><p class="pgd" id="thread-note" role="status">Загружаем…</p><div class="row2"><button class="pb main" id="thread-send" disabled>Отправить</button><button class="pb" id="thread-toggle" disabled>Закрыть обращение</button><button class="pb" id="thread-refresh">↻</button></div></div>');
    var note=pg.querySelector("#thread-note"),list=pg.querySelector("#thread-list"),state=pg.querySelector("#thread-state"),send=pg.querySelector("#thread-send"),toggle=pg.querySelector("#thread-toggle"),input=pg.querySelector("#thread-text"),refresh=pg.querySelector("#thread-refresh"),current=null,attempt=null,busy=false;
    pg.querySelector("#thread-back").onclick=function(){adminSupport(filter);};
    function controls(){send.disabled=input.disabled=busy||!current||current==="closed";toggle.disabled=busy||!current;refresh.disabled=busy;toggle.textContent=current==="closed"?"Открыть обращение":"Закрыть обращение";}
    async function load(message){
      busy=true;controls();try{
        var d=await helpRequest("/api/admin/support?uid="+encodeURIComponent(uid));if(!note.isConnected)return;
        current=d.status;state.textContent=helpStatus[current]||"Обращение не найдено";
        list.innerHTML=d.list.map(function(m){return '<div class="help-msg '+(m.f==="admin"?"owner":"")+'">'+esc(m.t)+'<small>'+esc((m.f==="admin"?"Поддержка":"Пользователь")+" · "+new Date(m.ts).toLocaleString("ru-RU")+(m.delivery?" · "+({sent:"Telegram принял",failed:"Telegram не подтвердил",pending:"Доставка не подтверждена"}[m.delivery]||""):""))+'</small></div>';}).join("");list.scrollTop=list.scrollHeight;note.textContent=message||"";
      }catch(e){if(note.isConnected){current=null;note.textContent=e.message;}}finally{busy=false;if(note.isConnected)controls();}
    }
    refresh.onclick=function(){load();};
    send.onclick=async function(){var t=input.value.trim();if(!t||busy)return;if(!attempt||attempt.text!==t)attempt={text:t,id:helpId()};busy=true;controls();note.textContent="Отправляем…";
      try{var d=await helpRequest("/api/admin/support",{action:"reply",uid:uid,text:t,id:attempt.id});if(!note.isConnected)return;attempt=null;input.value="";await load(d.delivery==="sent"?"Ответ сохранён, Telegram принял сообщение.":"Ответ сохранён. Доставка в Telegram не подтверждена.");}
      catch(e){if(note.isConnected)note.textContent=e.message;}finally{busy=false;if(note.isConnected)controls();}
    };
    toggle.onclick=async function(){if(busy)return;busy=true;controls();try{await helpRequest("/api/admin/support",{action:current==="closed"?"reopen":"close",uid:uid});if(note.isConnected)await load();}catch(e){if(note.isConnected)note.textContent=e.message;}finally{busy=false;if(note.isConnected)controls();}};
    load();
  }
  function adminJobs(){
    var preview=!!window.__previewSafe,labels={preparing:"Подготовка",queued:"В очереди",starting:"Запуск",running:"В работе",uncertain:"Нужна сверка",failed:"Не удалось",succeeded:"Готово"};
    show("Генерации",'<button class="back-link" id="jobs-back">‹ Управление</button><div class="help-actions"><button class="pb" id="jobs-refresh" '+(preview?"disabled":"")+'>↻ Обновить</button></div><p class="pgd" id="jobs-note" role="status">'+(preview?"Preview: реальные задачи скрыты.":"Сверка не запускает новую генерацию.")+'</p><div id="jobs-list"></div>');
    var note=pg.querySelector("#jobs-note"),list=pg.querySelector("#jobs-list"),refresh=pg.querySelector("#jobs-refresh"),busy=false;
    pg.querySelector("#jobs-back").onclick=adminPanel;
    async function load(message){
      busy=true;refresh.disabled=true;list.textContent="";try{var d=await helpRequest("/api/admin/jobs");if(!note.isConnected)return;
        note.textContent=message||"Активных задач: "+d.jobs.length+". Сверка не запускает новую генерацию.";
        list.innerHTML=d.jobs.map(function(j){var check=j.hasRemote&&["running","uncertain"].includes(j.status);return '<div class="card help-job"><div class="help-actions"><strong>'+esc(j.media==="video"?"Видео":"Фото")+'</strong><span class="help-state">'+esc(labels[j.status]||j.status)+'</span></div><p>Пользователь '+esc(j.uid)+'</p><small>'+esc(j.id)+'</small><small>'+esc(new Date(j.ts).toLocaleString("ru-RU"))+' · '+esc(j.cost||0)+' ₽ зарезервировано</small>'+(check?'<button class="pb" data-job-check="'+esc(j.id)+'">Сверить статус</button>':j.status==="uncertain"?'<p class="pgd">Нет ID поставщика. Нужна ручная сверка, не запускай повторно.</p>':"")+'<button class="back-link" data-job-user="'+esc(j.uid)+'">Открыть диалог пользователя ›</button></div>';}).join("")||'<div class="empty">Активных задач нет</div>';
        list.querySelectorAll("[data-job-user]").forEach(function(b){b.onclick=function(){adminThread(b.dataset.jobUser,"open");};});
        list.querySelectorAll("[data-job-check]").forEach(function(b){b.onclick=async function(){if(busy)return;busy=true;b.disabled=refresh.disabled=true;note.textContent="Сверяем статус…";try{var r=await helpRequest("/api/admin/jobs",{action:"recheck",id:b.dataset.jobCheck});if(note.isConnected)await load("После сверки: "+(labels[r.job.status]||r.job.status));}catch(e){if(note.isConnected)note.textContent=e.message;}finally{busy=false;if(note.isConnected){b.disabled=refresh.disabled=false;}}};});
      }catch(e){if(note.isConnected)note.textContent=e.message;}finally{busy=false;if(note.isConnected)refresh.disabled=false;}
    }
    refresh.onclick=function(){load();};if(!preview)load();else list.innerHTML='<div class="empty">Сверка доступна только в рабочей версии.</div>';
  }
  function adminPayments(){
    var preview=!!window.__previewSafe,busy=false,selected="";
    var states={created:"Счёт создан",checkout:"Ожидает платежа",paid:"Оплачен",refund_pending:"Возврат начат",refund_uncertain:"Нужна сверка возврата",refunded:"Возвращён",external_review:"Внешний возврат · нужна сверка"};
    show("Платежи",'<button class="back-link" id="payments-back">‹ Управление</button><div class="help-actions"><input id="payments-id" maxlength="32" placeholder="ID счёта" aria-label="ID счёта"><button class="pb" id="payments-find">Найти</button><button class="pb" id="payments-refresh">↻ Все</button></div><p id="payments-note" class="pgd" role="status">'+(preview?"Preview: реальные платежи и возвраты отключены.":"Последние 50 платежей.")+'</p><div id="payments-list"></div><h2 class="section-title">Требуют проверки</h2><div id="payments-review"></div>');
    var note=pg.querySelector("#payments-note"),list=pg.querySelector("#payments-list"),review=pg.querySelector("#payments-review"),input=pg.querySelector("#payments-id"),find=pg.querySelector("#payments-find"),refresh=pg.querySelector("#payments-refresh");
    pg.querySelector("#payments-back").onclick=adminPanel;
    function control(){find.disabled=refresh.disabled=preview||busy;input.disabled=preview||busy;list.querySelectorAll("button").forEach(function(b){b.disabled=busy;});}
    async function load(message){
      if(preview)return;busy=true;control();note.textContent="Загружаем…";
      try{
        var d=await helpRequest("/api/admin/payments"+(selected?"?id="+encodeURIComponent(selected):""));if(!note.isConnected)return;
        var orders=selected?[d.order]:d.orders;
        note.textContent=message||((selected?"Счёт найден.":"Последние 50 платежей.")+(d.refundsEnabled?"":" Возвраты отключены."));
        list.innerHTML=orders.map(function(o){
          var refund=d.refundsEnabled&&o.status==="paid",check=d.refundsEnabled&&["refund_pending","refund_uncertain"].includes(o.status),resolve=d.refundsEnabled&&o.status==="external_review";
          return '<div class="card help-job"><div class="help-actions"><strong>'+esc(o.stars)+' ⭐</strong><span class="help-state">'+esc(states[o.status]||o.status)+'</span></div><p>Пользователь '+esc(o.uid)+' · '+esc(o.credit)+' ₽ на баланс</p><small>'+esc(o.id)+'</small>'+(o.paidAt?'<small>'+esc(new Date(o.paidAt).toLocaleString("ru-RU"))+'</small>':'')+(o.refundHeld?'<p class="pgd">Удержано на время возврата: '+esc(o.refundHeld)+' ₽</p>':'')+(refund?'<button class="pb" data-refund="'+esc(o.id)+'">Вернуть '+esc(o.stars)+' ⭐</button>':'')+(resolve?'<button class="pb" data-resolve="'+esc(o.id)+'">Сверить внутренний баланс</button>':'')+(check?'<button class="pb" data-recheck="'+esc(o.id)+'">Сверить с Telegram</button><p class="pgd">Не повторяй возврат до подтверждения.</p>':'')+'<button class="back-link" data-payment-user="'+esc(o.uid)+'">Диалог пользователя ›</button></div>';
        }).join("")||'<div class="empty">Платежей пока нет</div>';
        review.innerHTML=selected?'<p class="pgd">Для списка спорных операций нажми «Все».</p>':(d.reviews||[]).map(function(o){return '<div class="card help-job"><strong>'+esc(o.kind==="refunded"?"Возврат":"Платёж")+' · '+esc(o.stars)+' ⭐</strong><small>Пользователь '+esc(o.uid)+'</small><small>'+esc(o.id||"Неизвестный счёт")+'</small><small>Причина: '+esc(o.reason)+(o.resolvedAt?" (решено)":"")+'</small><small>Чек: '+esc(o.charge)+'</small></div>';}).join("")||'<div class="empty">Спорных операций нет</div>';
        list.querySelectorAll("[data-payment-user]").forEach(function(b){b.onclick=function(){adminThread(b.dataset.paymentUser,"open");};});
        async function action(type,id){if(busy)return;busy=true;control();note.textContent="Проверяем…";try{var r=await helpRequest("/api/admin/payments",{action:type,id:id,...(["refund","resolve_external"].includes(type)?{confirm:id}:{})});if(note.isConnected)await load("Статус: "+(states[r.status]||r.status));}catch(e){if(note.isConnected)note.textContent=e.message+" Не повторяй операцию без сверки.";}finally{busy=false;if(note.isConnected)control();}}
        list.querySelectorAll("[data-refund]").forEach(function(b){b.onclick=function(){if(window.confirm("Вернуть Stars по этому платежу? Сумма будет удержана с внутреннего баланса. Не повторяй возврат, если ответ неясен."))action("refund",b.dataset.refund);};});
        list.querySelectorAll("[data-resolve]").forEach(function(b){b.onclick=function(){if(window.confirm("Telegram уже подтвердил возврат. Скорректировать внутренний баланс без нового возврата Stars?"))action("resolve_external",b.dataset.resolve);};});
        list.querySelectorAll("[data-recheck]").forEach(function(b){b.onclick=function(){action("recheck",b.dataset.recheck);};});
      }catch(e){if(note.isConnected)note.textContent=e.message;}finally{busy=false;if(note.isConnected)control();}
    }
    find.onclick=function(){var id=input.value.trim();if(!/^[a-f0-9]{32}$/.test(id)){note.textContent="Введи полный ID счёта.";return;}selected=id;load();};
    refresh.onclick=function(){selected="";input.value="";load();};
    control();if(!preview)load();else{list.innerHTML='<div class="empty">Журнал платежей появится после подключения Stars.</div>';review.innerHTML='<div class="empty">Реальные данные закрыты.</div>';}
  }
  function adminPanel(){
    clearURLs();
    var preview=!!window.__previewSafe,period="daily",snapshot=null,inFlight=false;
    var metrics=[["users","Учтённые аккаунты"],["accepted","Запросы приняты"],["succeeded","Готовые работы"],["failed","Не удалось"],["photo","Запросы фото"],["video","Запросы видео"],["freeSucceeded","Бесплатных работ"],["paidSucceeded","Платных работ"],["adminSucceeded","Работ владельца"],["referralBonuses","Бонусы за друзей"]];
    var finance=[["topupsRub","Подтверждённые пополнения"],["starsReceived","Получено Stars"],["starsRefunded","Возвращено Stars"],["starsBalanceReversedRub","Отменено пополнений"],["paidUsedRub","Потрачено с баланса за готовые работы"],["refundRub","Возвращено на баланс"],["grantsRub","Ручные начисления"],["manualDebitsRub","Ручные корректировки вниз"],["providerExpensesRub","Расходы на AI API"],["netProfitRub","Чистая прибыль"]];
    function cards(items){return '<div class="admin-grid">'+items.map(function(x){return '<div class="admin-metric"><span>'+x[1]+'</span><strong data-stat="'+x[0]+'">—</strong></div>';}).join("")+'</div>';}
    show("Управление",'<button class="back-link" id="admin-back">‹ Профиль</button><div class="admin-hero"><div><p class="pgd">AI Bratishka · владелец</p><h2>Панель управления</h2><p id="admin-note" role="status">'+(preview?"Preview: реальные данные закрыты.":"Загружаем статистику…")+'</p></div><button class="pb" id="admin-refresh" '+(preview?"disabled":"")+'>↻ Обновить</button></div>'+
      '<div class="help-actions admin-links"><button class="pb main" id="admin-support">Обращения</button><button class="pb" id="admin-jobs">Генерации</button><button class="pb" id="admin-payments">Платежи</button></div><div class="help-actions admin-links"><button class="pb" id="admin-users">Пользователи</button><button class="pb" id="admin-promos" '+(preview?'':'hidden')+'>Промокоды</button>'+(preview?'<button class="pb" id="admin-settings">Настройки студии</button><button class="pb" id="admin-templates">Фотошаблоны</button>':'')+'</div><div class="filter-strip" aria-label="Период">'+filters([["daily","Сегодня (UTC)"],["total","С начала учёта"]],period,"admin-period")+'</div>'+
      '<p class="pgd" id="admin-period-note">Статистика начнёт накапливаться после запуска учёта.</p><h2 class="section-title">Пользователи и генерации</h2>'+cards(metrics)+
      '<h2 class="section-title">Баланс и экономика</h2>'+cards(finance)+'<p class="pgd">Пополнения и списания внутреннего баланса не равны прибыли. Расходы поставщика и чистая прибыль пока не подключены.</p>'+
      '<h2 class="section-title">Защита бюджета</h2><div class="card admin-health admin-budget"><div><span>Защита</span><strong id="budget-state">—</strong></div><div><span>Резерв сегодня / лимит</span><strong id="budget-daily">—</strong></div><progress id="budget-daily-bar" max="100" aria-label="Дневной резерв бюджета"></progress><div><span>Резерв всего / лимит</span><strong id="budget-total">—</strong></div><progress id="budget-total-bar" max="100" aria-label="Общий резерв бюджета"></progress><p class="pgd" id="budget-note">Резерв — верхняя оценка, а не реальные списания поставщика.</p><div><span>Telegram-уведомления</span><strong id="budget-alerts">—</strong></div><div><span>Последняя попытка доставки</span><strong id="budget-alert-last">—</strong></div></div>'+
      '<h2 class="section-title">Резервные копии</h2><div class="card admin-health"><div><span>Автокопирование</span><strong id="backup-state">—</strong></div><div><span>Последняя проверенная копия</span><strong id="backup-last">—</strong></div><div><span>Объём копии</span><strong id="backup-size">—</strong></div><div><span>Последняя попытка</span><strong id="backup-attempt">—</strong></div><p class="pgd" id="backup-note">Копии данных закрыты; восстановление только в отдельное хранилище.</p></div><h2 class="section-title">Защита бонусов</h2><div class="card admin-health"><div><span>Бесплатные запуски / лимит</span><strong id="abuse-attempts">—</strong></div><div><span>На аккаунт в сутки</span><strong id="abuse-user-limit">—</strong></div><div><span>Аккаунты с защитным ограничением</span><strong id="abuse-blocked">—</strong></div><div><span>Новые приглашения сегодня</span><strong id="abuse-referrals">—</strong></div><div><span>Пригласили много друзей за сутки</span><strong id="abuse-burst">—</strong></div><p class="pgd">Сигнал высокой активности не означает мошенничество. Лимиты сбрасываются в 00:00 UTC; бонусы не сгорают.</p></div><h2 class="section-title">Нагрузка сейчас</h2><div class="card admin-health"><div><span>Занято мест / лимит</span><strong id="admin-queue">—</strong></div><progress id="admin-queue-bar" max="100" aria-label="Занято мест очереди"></progress><div><span>Занято слотов генерации</span><strong id="admin-active">—</strong></div><div><span>Требуют проверки</span><strong id="admin-uncertain">—</strong></div><div><span>Запросы за сегодня</span><strong id="admin-today">—</strong></div><div><span>Бесплатные пробы (без возвратов)</span><strong id="admin-free">—</strong></div><div><span>Облачное хранилище</span><strong id="admin-archive">—</strong></div><div><span>Генерация</span><strong id="admin-gen">—</strong></div><div><span>Поставщик (настройка)</span><strong id="admin-provider">—</strong></div><div><span>Последний цикл очереди</span><strong id="admin-heartbeat">—</strong></div><p class="pgd">Последний цикл — не измерение доступности AI API или скорости генераций.</p></div>');
    var note=pg.querySelector("#admin-note"),refresh=pg.querySelector("#admin-refresh");pg.querySelector("#admin-back").onclick=profile;pg.querySelector("#admin-support").onclick=function(){adminSupport();};pg.querySelector("#admin-jobs").onclick=function(){adminJobs();};pg.querySelector("#admin-payments").onclick=adminPayments;pg.querySelector("#admin-users").onclick=function(){window.BrAdminControls.usersScreen(show,pg,adminPanel,helpRequest,preview);};if(preview)pg.querySelector("#admin-settings").onclick=function(){window.BrAdminControls.settingsScreen(show,pg,adminPanel);};if(preview)pg.querySelector("#admin-templates").onclick=function(){window.BrTemplateEditor.screen(show,pg,adminPanel);};pg.querySelector("#admin-promos").onclick=function(){window.BrPromo.admin(show,pg,adminPanel,helpRequest,preview);};
    function set(id,value){var node=pg.querySelector(id);if(node)node.textContent=value;}
    function n(v){return Number.isFinite(v)?new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(v):"—";}
    function paint(){
      if(!snapshot||!note.isConnected)return;
      var d=snapshot[period];
      pg.querySelectorAll("[data-stat]").forEach(function(el){var k=el.dataset.stat,v=d[k];el.textContent=Number.isFinite(v)?n(v)+(k.endsWith("Rub")?" ₽":(k==="starsReceived"||k==="starsRefunded"?" ⭐":"")):"—";});
      var q=snapshot.queue,c=snapshot.config;
      var pending=q.preparing+q.queued+q.starting+q.running+q.uncertain;
      set("#admin-queue",n(pending)+" / "+n(snapshot.pendingLimit));var bar=pg.querySelector("#admin-queue-bar");bar.max=snapshot.pendingLimit;bar.value=pending;
      set("#admin-active",n(q.starting+q.running+q.uncertain)+" / "+n(c.concurrent));set("#admin-uncertain",n(q.uncertain));
      set("#admin-today",n(snapshot.acceptedToday)+" / "+n(snapshot.dailyLimit));set("#admin-free",n(snapshot.freeUsedToday)+" / "+n(snapshot.freeDailyLimit));
      set("#admin-archive",c.archiveEnabled?n(snapshot.archiveBytes/1e6)+" МБ":"Выключено");
      set("#admin-gen",c.generationEnabled?"Включена":"Выключена");set("#admin-provider",c.providerConfigured?"Настроен":"Не настроен");
      var h=snapshot.scheduler;set("#admin-heartbeat",h?new Date(h.ts).toLocaleString("ru-RU")+(h.completed?" · завершён":" · ошибка"):"Нет данных");
      var backup=snapshot.backup;
      if(backup){
        set("#backup-state",!backup.enabled?"Выключено":backup.configured?"Настроено":"Требуется настройка");
        set("#backup-last",backup.lastSuccess?new Date(backup.lastSuccess).toLocaleString("ru-RU"):"Нет проверенной копии");
        set("#backup-size",Number.isFinite(backup.bytes)?n(backup.bytes/1e6)+" МБ":"—");
        set("#backup-attempt",backup.lastAttempt?new Date(backup.lastAttempt).toLocaleString("ru-RU"):"Нет попыток");
        var backupErrors={capacity:"Превышен размер копии",unsupported:"Неподдерживаемые данные",invalid:"Проверка копии не пройдена",missing:"Копия не найдена",storage:"Ошибка хранилища"};
        set("#backup-note",backup.inProgress?"Проверка копии выполняется.":backup.lastError?(backupErrors[backup.lastError]||"Ошибка копирования")+". Требуется проверка.":"Копии данных закрыты; восстановление только в отдельное хранилище.");
      }
      var abuse=snapshot.antiAbuse;
      if(abuse){
        set("#abuse-attempts",n(abuse.freeAttempts)+" / "+n(abuse.freeAttemptsLimit));
        set("#abuse-user-limit",n(abuse.freeAttemptsPerUser));
        set("#abuse-blocked",n(abuse.freeBlockedAccounts));
        set("#abuse-referrals",n(abuse.referralLinks));
        set("#abuse-burst",n(abuse.referralBurstInviters)+" ("+n(abuse.referralBurstThreshold)+" и более)");
      }
      var b=snapshot.budget;
      if(b){
        var reasons={provider_funds:"Недостаточно средств у поставщика",provider_auth:"Ошибка авторизации поставщика",submission_unknown:"Нужно сверить неизвестную отправку"};
        var status=!b.configured?"Не настроена":b.paused?"Приостановлена":b.totalLimit===0||b.dailyLimit===0?"Лимит нулевой":b.canAdmit===false?"Лимит достигнут":"Активна";
        set("#budget-state",status);
        set("#budget-daily",b.configured?n(b.dailyAllocated/100)+" / "+n(b.dailyLimit/100)+" ₽":"—");
        set("#budget-total",b.configured?n(b.totalAllocated/100)+" / "+n(b.totalLimit/100)+" ₽":"—");
        [["daily",b.dailyAllocated,b.dailyLimit],["total",b.totalAllocated,b.totalLimit]].forEach(function(x){var bar=pg.querySelector("#budget-"+x[0]+"-bar");if(b.configured){bar.max=Math.max(1,x[2]);bar.value=Math.min(x[1],x[2]);}else bar.removeAttribute("value");});
        set("#budget-note",b.paused?(reasons[b.pauseReason]||"Нужна проверка владельцем")+". Автовозобновление отключено.":!b.configured?"Новые генерации заблокированы до настройки лимитов.":"Резерв — верхняя оценка, а не реальные списания поставщика. Возврат пользователю не освобождает резерв.");
      }
      set("#budget-alerts",c.alertsEnabled?"Включены":"Выключены");
      var alert=snapshot.alert;set("#budget-alert-last",alert?new Date(alert.attemptedAt).toLocaleString("ru-RU")+(alert.delivered===true?" · доставлено":alert.delivered===false?" · не доставлено":" · статус неизвестен"):"Нет попыток");
      set("#admin-period-note",snapshot.since?"Учёт с "+new Date(snapshot.since).toLocaleString("ru-RU")+". Аккаунты — впервые учтённые, не все регистрации.":"Учёт ещё не начат.");
    }
    pg.querySelectorAll("[data-admin-period]").forEach(function(b){b.onclick=function(){period=b.dataset.adminPeriod;pg.querySelectorAll("[data-admin-period]").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});paint();};});
    async function load(){
      if(inFlight||preview||!note.isConnected)return;inFlight=true;refresh.disabled=true;note.textContent="Загружаем статистику…";
      snapshot=null;pg.querySelector("#admin-promos").hidden=!preview;pg.querySelectorAll("[data-stat],.admin-health strong").forEach(function(x){x.textContent="—";});["#admin-queue-bar","#budget-daily-bar","#budget-total-bar"].forEach(function(id){pg.querySelector(id).removeAttribute("value");});set("#budget-note","Резерв — верхняя оценка, а не реальные списания поставщика.");set("#admin-period-note","Статистика загружается…");
      try{
        var r=await fetch("/api/admin/status",{headers:H});
        if(!r.ok)throw Error(r.status===401?"Войди через Telegram.":r.status===403?"Доступ только владельцу.":"Статистика временно недоступна.");
        var data=await r.json();if(!note.isConnected)return;
        if(!data.total||!data.daily||!data.queue||!data.config)throw Error("Некорректный ответ сервера.");
        snapshot=data;pg.querySelector("#admin-promos").hidden=!(preview||data.config.promoEnabled===true);paint();note.textContent="Обновлено: "+new Date(snapshot.asOf).toLocaleString("ru-RU");
      }catch(e){if(note.isConnected){snapshot=null;note.textContent=e.message;set("#admin-period-note","Нет актуальных данных.");}}finally{inFlight=false;if(refresh.isConnected)refresh.disabled=false;}
    }
    refresh.onclick=load;if(!preview)load();
  }
  function profile() {
    var signed=!!(tg&&tg.initData);
    var u=signed&&tg.initDataUnsafe&&tg.initDataUnsafe.user||{};
    var name=[u.first_name,u.last_name].filter(Boolean).join(" ")||"Гость";
    var preview=!!window.__previewSafe;
    var state=preview?"Тестовая версия":signed?"Аккаунт Telegram":"Гостевой режим";
    show("Профиль", '<div class="account-head profile-identity"><div class="account-avatar" aria-hidden="true">'+esc(Array.from(name)[0].toUpperCase())+'</div><div class="identity-copy"><h2>'+esc(name)+'</h2><p>'+esc(u.username?"@"+u.username:signed?"Аккаунт Telegram":"Личный кабинет")+'</p><span class="profile-state">'+state+'</span></div></div>'+
      '<div class="balance-card profile-wallet"><div class="wallet-top"><span>Доступный баланс</span><button class="wallet-refresh" id="wallet-refresh" aria-label="Обновить баланс" '+(signed?'':'disabled')+'>↻</button></div><strong id="bal" aria-live="polite">—</strong><p id="balance-note">'+(signed?"Загружаем баланс…":"Войди через Telegram, чтобы увидеть баланс.")+'</p><button class="pb main" id="buybtn" disabled>Пополнить баланс</button><p class="wallet-caption" id="wallet-caption">'+(preview?"Оплата отключена в Preview.":signed?"":"Пополнение доступно в Telegram.")+'</p></div>'+
      '<div class="profile-benefits"><div class="benefit"><span>Бесплатные фото</span><strong id="free-count">—</strong><small>Доступно · 1K</small></div><div class="benefit"><span>Бонусы за друзей</span><strong id="ref-count">—</strong><small>Начислено</small></div></div>'+
      '<h2 class="section-title">Мои работы</h2><div class="profile-links"><button class="menu-row" data-profile-nav="1"><span class="menu-icon" aria-hidden="true">▧</span><span><b>Галерея</b><small>Сохранённые фото и видео</small></span><span class="chevron" aria-hidden="true">›</span></button><button class="menu-row" data-profile-nav="2"><span class="menu-icon" aria-hidden="true">◷</span><span><b>История генераций</b><small>Статус и результаты работ</small></span><span class="chevron" aria-hidden="true">›</span></button></div>'+
       '<div id="admin-entry" '+(preview?'':'hidden')+' class="profile-links"><button class="menu-row" id="admin-open"><span class="menu-icon" aria-hidden="true">◈</span><span><b>Панель управления</b><small>'+(preview?"Preview · демоуправление":"Статистика студии")+'</small></span><span class="chevron" aria-hidden="true">›</span></button></div>'+
      '<div id="promo-entry" '+(preview?'':'hidden')+' class="profile-links"><button class="menu-row" id="promo-open"><span class="menu-icon" aria-hidden="true">✦</span><span><b>Активировать промокод</b><small>'+(preview?'Демо · без начислений':'Бесплатные фото 1K')+'</small></span><span class="chevron" aria-hidden="true">›</span></button></div>'+
      '<h2 class="section-title">Пригласить друга</h2><div class="card referral-card profile-invite"><div class="invite-top"><span class="invite-symbol" aria-hidden="true">✦</span><div><h3>+1 бесплатное фото</h3><p>За каждого нового друга</p></div></div><p class="pgd">Друг запускает бота по твоей ссылке и успешно создаёт первую работу. Ты получаешь фото 1K в подарок. Бесплатные бонусы сохраняются при достижении дневных лимитов.</p><div class="invite-progress"><div><span>Бонусы начислены</span><strong id="invite-progress-label">— / 10</strong></div><progress id="invite-progress" max="10" aria-label="Начисленные бонусы"></progress></div><p class="pgd" id="ref-note">'+(signed?"Загружаем приглашения…":"Твоя ссылка доступна после входа через Telegram.")+'</p><div class="lnk" id="lk" hidden></div><div class="row2"><button class="pb main" id="ref-share" disabled>Пригласить</button><button class="pb" id="ref-copy" disabled>Копировать</button></div></div>');
    var target=pg.querySelector("#bal"), refresh=pg.querySelector("#wallet-refresh"), note=pg.querySelector("#ref-note");
    pg.querySelectorAll("[data-profile-nav]").forEach(function(b){b.onclick=function(){document.querySelectorAll("nav button")[Number(b.dataset.profileNav)].click();};});
    pg.querySelector("#admin-open").onclick=function(){adminPanel();};
    pg.querySelector("#promo-open").onclick=function(){window.BrPromo.client(show,pg,profile,helpRequest,preview);};
    if(!signed)return;
    var request=0;
    async function loadProfile(){
      var id=++request;
      refresh.disabled=true;
      pg.querySelector("#admin-entry").hidden=!preview;
      pg.querySelector("#promo-entry").hidden=!preview;
      pg.querySelector("#buybtn").disabled=true;
      pg.querySelector("#buybtn").onclick=null;
      pg.querySelector("#wallet-caption").textContent=preview?"Оплата отключена в Preview.":"Проверяем доступность пополнения…";
      pg.querySelector("#ref-copy").disabled=true;
      pg.querySelector("#ref-share").disabled=true;
      pg.querySelector("#lk").hidden=true;
      target.textContent="—";
      pg.querySelector("#free-count").textContent="—";
      pg.querySelector("#ref-count").textContent="—";
      pg.querySelector("#invite-progress-label").textContent="— / 10";
      pg.querySelector("#invite-progress").removeAttribute("value");
      pg.querySelector("#balance-note").textContent="Загружаем баланс…";
      note.textContent="Загружаем приглашения…";
      var d=await me();
      if(!target.isConnected||id!==request)return;
      refresh.disabled=false;
      if(!d||d.error||d.err||(!d.admin&&!Number.isFinite(d.bal))){
        pg.querySelector("#balance-note").textContent=preview?"Баланс недоступен в Preview.":"Не удалось загрузить баланс. Попробуй обновить.";
        pg.querySelector("#wallet-caption").textContent=preview?"Оплата отключена в Preview.":"Пополнение пока недоступно.";
        note.textContent="Приглашения пока недоступны.";
        return;
      }
      pg.querySelector("#admin-entry").hidden=!(preview||d.admin===true);
      pg.querySelector("#promo-entry").hidden=!(preview||(!d.admin&&d.promo_enabled===true));
      target.textContent=d.admin?"Безлимит":new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(d.bal)+" ₽";
      pg.querySelector("#balance-note").textContent=d.admin?"Режим администратора":"Доступно для генераций";
      if(Number.isFinite(d.free))pg.querySelector("#free-count").textContent=d.free;
      if(Number.isFinite(d.refs))pg.querySelector("#ref-count").textContent=d.refs;
      var canPay=!preview&&d.admin!==true&&d.payments_enabled===true&&typeof d.topup_link==="string"&&/^https:\/\/t\.me\/[A-Za-z][A-Za-z0-9_]{4,31}\?start=buy$/.test(d.topup_link);
      var buy=pg.querySelector("#buybtn");
      buy.disabled=!canPay;
      if(canPay)buy.onclick=function(){if(buy.disabled||window.__previewSafe)return;if(tg&&tg.openTelegramLink)tg.openTelegramLink(d.topup_link);else window.open(d.topup_link,"_blank","noopener");};
      pg.querySelector("#wallet-caption").textContent=preview?"Оплата отключена в Preview.":d.admin?"Пополнение владельцу не требуется.":canPay?"Оплата через Telegram Stars.":"Пополнение пока недоступно.";
      if(Number.isFinite(d.refs)&&Number.isFinite(d.ref_max)&&d.ref_max>0){
        pg.querySelector("#invite-progress-label").textContent=d.refs+" / "+d.ref_max;
        var bar=pg.querySelector("#invite-progress");bar.max=d.ref_max;bar.value=Math.min(d.refs,d.ref_max);
      }
      note.textContent=Number.isFinite(d.pending_refs)?"Ждут первой работы: "+d.pending_refs:"Ссылка доступна для приглашений.";
      if(Number.isFinite(d.free_attempts_today)&&Number.isFinite(d.free_attempts_limit))note.textContent+=" · Бесплатных запусков сегодня: "+d.free_attempts_today+" / "+d.free_attempts_limit+" (UTC).";
      if(typeof d.link!=="string"||!d.link.startsWith("https://t.me/"))return;
      var lk=pg.querySelector("#lk"),cp=pg.querySelector("#ref-copy"),sh=pg.querySelector("#ref-share");
      lk.hidden=false;lk.textContent=d.link;cp.disabled=false;sh.disabled=false;cp.textContent="Копировать";
      cp.onclick=function(){(navigator.clipboard?navigator.clipboard.writeText(d.link):Promise.reject()).then(function(){cp.textContent="Скопировано ✓";}).catch(function(){cp.textContent="Выдели ссылку вручную";});};
      sh.onclick=function(){var url="https://t.me/share/url?url="+encodeURIComponent(d.link)+"&text="+encodeURIComponent("Попробуй AI Bratishka");if(tg&&tg.openTelegramLink)tg.openTelegramLink(url);else window.open(url,"_blank","noopener");};
    }
    refresh.onclick=loadProfile;loadProfile();
  }

  var navs = document.querySelectorAll("nav button");
  navs.forEach(function(n){n.addEventListener("click",function(){route++;clearURLs();},true);});
  [closePg, gallery, history, video, profile].forEach(function (fn, i) { if (navs[i]) navs[i].addEventListener("click", fn); });
})();


