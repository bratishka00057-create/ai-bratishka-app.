(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var pg = $(".pg");
  var navs = document.querySelectorAll("nav button");
  if (!pg || !navs[3]) return;
  var FX=[
    ["alive","Живое фото","Мягкое движение лица", "Портрет"],["laugh","Смеётся","Естественная улыбка","Портрет"],
    ["wind","Ветер в волосах","Лёгкое движение волос","Портрет"],["dolly","Кино-наезд","Плавное приближение камеры","Кино"],
    ["walk","Идёт на камеру","Движение вперёд","Движение"],["wave","Привет","Жест рукой","Движение"],
    ["snow","Метель","Снег в кадре","Кино"],["dance","Танец","Свободное движение","Движение"]
  ];
  var sel="alive",file=null,previewURL=null,category="Все",busy=false;
  function setFile(f){if(previewURL){URL.revokeObjectURL(previewURL);previewURL=null;}file=f;if(f)previewURL=URL.createObjectURL(f);}
  var source=window.BrUpload.selection();
  function clearSource(){source.clear();setFile(null);}
  function drawEffects(){
    var grid=pg.querySelector("#fx-grid");if(!grid)return;
    grid.innerHTML=FX.filter(function(x){return category==="Все"||x[3]===category;}).map(function(x){
      return '<button class="mdl fx'+(x[0]===sel?" on":"")+'" aria-pressed="'+(x[0]===sel)+'" data-k="'+x[0]+'"><span class="fx-kind">'+x[3]+'</span><span><b>'+x[1]+'</b><small>'+x[2]+'</small></span></button>';
    }).join("");
    grid.querySelectorAll("button").forEach(function(b){b.onclick=function(){previewEffect(b.dataset.k,false);};});
  }
  // Optional fifth entry: real video example URL; sixth entry: optional poster.
  function previewEffect(key,fromHome){
    var effect=FX.find(function(x){return x[0]===key;});
    if(!effect)return;
    sel=key;
    if(fromHome){category="Все";navs[3].click();}
    pg.dataset.screen="Видео · шаблон";
    pg.innerHTML='<div class="video-template-page"><div class="video-template-head"><button type="button" class="back-link" id="video-template-back">‹ Назад</button><h1 class="pgh"></h1></div><div id="video-template-preview"></div><div id="video-template-form"></div></div>';
    pg.querySelector("h1").textContent=effect[1];
    pg.querySelector("#video-template-preview").appendChild(window.BrTemplateDetail.create({
      title:effect[1],kind:"video",src:effect[4]||null,poster:effect[5]||null,
      description:effect[2]+". Загрузи фото для создания ролика."
    }));
    pg.querySelector("#video-template-form").innerHTML=formHTML();
    pg.querySelector("#video-template-back").onclick=function(){if(fromHome)navs[0].click();else render();};
    pg.hidden=false;pg.scrollTop=0;bindForm();
  }
  function drawFile(){
    var img=pg.querySelector("#video-source"),clear=pg.querySelector("#clear-vphoto");
    if(file!==source.get().file)setFile(source.get().file);
    if(file){img.src=previewURL;img.hidden=false;clear.hidden=false;pg.querySelector("#vfn").textContent="Заменить фото";}else{img.removeAttribute("src");img.hidden=true;clear.hidden=true;pg.querySelector("#vfn").textContent="Выбрать фото";}
  }

  function formHTML(){
    return "<div class=\"video-form\"><h2 class=\"section-title\">Исходное фото</h2><p class=\"pgd\">Выбран эффект: <strong id=\"selected-effect\"></strong></p><img id=\"video-source\" class=\"video-source\" alt=\"Исходная фотография\" hidden><label class=\"file video-upload\"><input type=\"file\" id=\"vph\" accept=\"image/jpeg,image/png,image/webp\"><span id=\"vfn\">Выбрать фото</span></label><button class=\"pb clear-photo\" id=\"clear-vphoto\" hidden>Удалить исходное фото</button><p class=\"pgd\" id=\"video-upload-feedback\" role=\"status\">JPEG, PNG или WebP · до 10 МБ.</p><button class=\"gobtn\" id=\"vgo\">СОЗДАТЬ ВИДЕО</button><p id=\"vst\" class=\"pgd\" role=\"status\" style=\"margin-top:12px;color:#f0bd4a\"></p></div>";
  }
  function bindForm(){
    pg.querySelector("#selected-effect").textContent=FX.find(function(x){return x[0]===sel;})[1];
    drawFile();
    function feedback(){
      var state=source.get(),note=pg.querySelector("#video-upload-feedback");
      if(note)note.textContent=state.error||(state.pending?"Проверяем фото…":"JPEG, PNG или WebP · до 10 МБ.");
      var clear=pg.querySelector("#clear-vphoto");
      if(clear)clear.hidden=!state.file&&!state.pending&&!state.error;
    }
    var input=pg.querySelector("#vph");
    input.onchange=async function(){
      var selected=this.files[0];var work=source.choose(selected);setFile(null);drawFile();feedback();
      await work;if(!pg.querySelector("#vph"))return;
      drawFile();feedback();
    };
    pg.querySelector("#clear-vphoto").onclick=function(){clearSource();input.value="";drawFile();feedback();};
    feedback();
    pg.querySelector("#vgo").onclick=go;
    if(window.__previewSafe||busy){pg.querySelector("#vgo").disabled=true;pg.querySelector("#vst").textContent=window.__previewSafe?"Тестовая версия: генерация отключена, списаний нет.":"Отправка уже выполняется.";}

  }

  function render() {
    pg.dataset.screen="Видео";
    pg.innerHTML='<h1 class="pgh">Видео</h1><div class="video-intro"><span class="video-symbol" aria-hidden="true">▶</span><h2>Оживи свою фотографию</h2><p>Выбери движение и загрузи портрет.</p><div class="video-spec"><span>5 секунд</span><span>Из фото</span></div></div><h2 class="section-title">Эффекты</h2><div class="filter-strip" id="fx-filters">'+["Все","Портрет","Кино","Движение"].map(function(k){return '<button class="filter-chip" data-cat="'+k+'" aria-pressed="'+(k===category)+'">'+k+'</button>';}).join("")+'</div><div class="fx-grid" id="fx-grid"></div>'+formHTML();
    pg.hidden=false;pg.scrollTop=0;drawEffects();
    pg.querySelectorAll("#fx-filters button").forEach(function(b){b.onclick=function(){category=b.dataset.cat;pg.querySelectorAll("#fx-filters button").forEach(function(x){x.setAttribute("aria-pressed",String(x===b));});drawEffects();};});
    bindForm();

  }

  async function go() {
    var st = $("#vst"), btn = $("#vgo");
    if(window.__previewSafe||busy)return;
    var ready;try{ready=source.requireReady();}catch(e){st.textContent=e.message;return;}
    if (!ready) { st.textContent = "Сначала выбери фото."; return; }
    if (!tg || !tg.initData) { st.textContent = "Открой студию через Telegram-бота."; return; }
    busy=true;btn.disabled = true; st.textContent = "Отправляю…";
    try {
      var d = new FormData();
      d.append("effect", sel);
      var prepared=(await window.BrUpload.prepare(ready)).blob;d.append("input_image_0",prepared,"photo.jpg");
      var r = await fetch("/api/video", { method: "POST", headers: { "X-Telegram-Init-Data": tg.initData, "X-Generation-Id": crypto.randomUUID() }, body: d });
      var a = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(a.error || "Ошибка");
      st.textContent = "Запрос принят в очередь! Следи за статусом в Истории.";
    } catch (e) {
      st.textContent = "Не получилось: " + e.message;
    }
    busy=false;btn.disabled = false;var live=pg.querySelector("#vgo");if(live&&!window.__previewSafe)live.disabled=false;
  }

  navs[3].addEventListener("click", render);
  navs.forEach(function(n,i){if(i!==3)n.addEventListener("click",clearSource);});
})();
