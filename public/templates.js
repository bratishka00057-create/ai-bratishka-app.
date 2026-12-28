(function () {
  var CATS = [["Портреты","👤"],["Аватарки и соцсети","📱"],["Арт и стили","🎨"],["Автомобили","🚗"],["Путешествия и локации","🌍"],["Товары для маркетплейсов","🛍"],["Мода и журнальные обложки","👗"],["Праздники и открытки","🎁"],["Кино и постеры","🎬"],["Семейные","👨‍👩‍👧"]];
  var KEEP = "Use the supplied photo as the identity reference: keep the person's face, facial features, skin tone and hairstyle recognizable and unchanged. ";
  var END = " Blend the person naturally into the new scene: relight the person to match the environment, adjust the color temperature, shadows, reflections and depth of field so the person looks photographed in this place, not cut out and pasted. Photorealistic, high detail, no text, no watermark.";
  var T = [];
  function add(c, list) {
    list.forEach(function (x) { T.push({ c: c, e: x[0], n: x[1], p: KEEP + x[2] + END, photo: true }); });
  }

  add("Портреты", [
    ["💼","Деловой портрет","Professional corporate headshot, tailored dark suit, soft studio lighting, neutral grey background, confident friendly expression."],
    ["⚫","Классика ч/б","Timeless black and white studio portrait, rich contrast, soft side light, fine film grain."],
    ["🌅","Золотой час","Outdoor portrait at golden hour, warm backlight, glowing rim light in the hair, blurred sunset background."],
    ["🎭","Драматический свет","Dramatic Rembrandt lighting, deep shadows, dark moody background, one strong key light."],
    ["✨","Студия high-key","Bright high-key beauty portrait on a clean white background, soft even light, fresh look."],
    ["🎬","Кино-портрет","Cinematic portrait with teal and orange color grading, shallow depth of field, anamorphic bokeh."],
    ["🎞","Плёнка 35 мм","Analog 35mm film portrait, natural grain, slightly faded warm colors, candid mood."],
    ["🌿","Естественная красота","Natural soft portrait in daylight, minimal retouching, healthy skin texture, calm expression."],
    ["🌃","Неон ночью","Night city portrait lit by pink and blue neon signs, wet street reflections, cinematic mood."],
    ["🪟","Свет из окна","Moody portrait by a window, soft directional daylight, gentle shadows, quiet atmosphere."],
    ["📻","Ретро 70-х","1970s style portrait, warm film tones, vintage clothing, soft focus, retro color palette."],
    ["👑","Чёрное золото","Luxury portrait in black and gold, dark background with golden sparks and glow, premium editorial style."],
    ["☕","Уютное кафе","Lifestyle portrait in a cozy cafe, warm lights, cup of coffee, relaxed smile, shallow depth of field."],
    ["🌲","Портрет в лесу","Portrait in a misty forest, soft green light, natural atmosphere, bokeh leaves."],
    ["👁","Крупный план","Extreme close-up beauty portrait, sharp eyes, detailed skin texture, soft studio light."]
  ]);

  add("Кино и постеры", [
    ["🕵","Нуар","Film noir style, black and white, hard shadows from window blinds, cigarette smoke, trench coat and hat, 1940s detective mood."],
    ["🤠","Вестерн","Western movie scene, dusty desert town, wide hat, warm sunset, cinematic dust in the air."],
    ["🚀","Космоопера","Space opera hero in a sleek spacesuit on a starship bridge, glowing planets through the window, epic sci-fi lighting."],
    ["☢","Постапокалипсис","Post-apocalyptic survivor in worn practical clothing, ruined city, orange haze, gritty cinematic look."],
    ["🌧","Романтическая драма","Romantic drama scene, rainy evening street, warm shop lights, soft reflections, emotional mood."],
    ["🐉","Фэнтези-эпос","Epic fantasy hero with a cloak and armor, misty mountains and a distant castle, dramatic clouds, golden light."],
    ["💥","Боевик","Action blockbuster hero, explosions and sparks in the background, motion blur, intense teal and orange grading."],
    ["🎩","Голливуд 50-х","Classic 1950s Hollywood glamour portrait, soft glow, elegant retro styling, studio backdrop."],
    ["🕶","Шпионский триллер","Spy thriller scene, tuxedo, night city rooftop, cold blue light, tense mood."],
    ["⚔","Самурай","Samurai warrior in traditional armor, cherry blossoms, misty dawn, cinematic composition."],
    ["🏴‍☠","Пираты","Pirate captain on a wooden ship deck, stormy sea, tricorn hat, dramatic sky, adventure film look."],
    ["🎷","Гангстеры 20-х","1920s gangster era, pinstripe suit, smoky jazz club, art deco interior, warm sepia tones."],
    ["📼","Ретро 80-х","1980s movie style, neon grid and purple sunset, retro synth look, glossy film colors."],
    ["🌐","Киберпанк-триллер","Cyberpunk thriller, rainy neon megacity, holographic signs, dark futuristic jacket, cinematic."],
    ["🕯","Мистика","Mysterious gothic mystery scene, candlelight, old mansion interior, fog, moody and atmospheric, not graphic."]
  ]);

  var css = ".tsec{padding:22px 16px 0}.tsec .sh{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px}.tsec h2{font-size:22px}.tsec .cnt{color:#9d9584;font-size:13px}" +
    ".tsearch{width:100%;background:#0d0b08;border:1px solid rgba(240,189,74,.4);border-radius:99px;padding:12px 16px;color:#f6f1e7;font:inherit;font-size:16px;margin-bottom:12px}" +
    ".tchips{display:flex;gap:8px;overflow-x:auto;margin:0 -16px 12px;padding:0 16px;scrollbar-width:none}.tchips::-webkit-scrollbar{display:none}" +
    ".tchip{flex:none;padding:9px 14px;border-radius:99px;border:1px solid rgba(240,189,74,.4);color:#9d9584;font-size:14px;font-weight:600;white-space:nowrap}" +
    ".tchip.on{background:linear-gradient(180deg,#fadc8a,#d9a02a);color:#1a1204;border-color:transparent}" +
    ".tgrid{display:grid;grid-template-columns:1fr 1fr;gap:10px}" +
    ".tc{aspect-ratio:1/1;border-radius:18px;border:1px solid rgba(240,189,74,.4);position:relative;overflow:hidden;padding:12px;text-align:left;display:flex;flex-direction:column;justify-content:space-between}" +
    ".tc .em{font-size:38px;line-height:1}.tc b{display:block;font-size:15px;line-height:1.2}.tc small{color:#f0bd4a;font-size:11px;font-weight:600}" +
    ".tc:active{transform:scale(.98)}.tempty{grid-column:1/-1;text-align:center;color:#9d9584;padding:28px 8px;border:1px dashed rgba(240,189,74,.3);border-radius:18px}" +
    ".tmore{width:100%;margin-top:12px;padding:14px;border-radius:99px;border:1px solid rgba(240,189,74,.4);color:#f0bd4a;font-weight:700}";
  var st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);

  (window.TPL_EXTRA || []).forEach(function (x) { T.push(x); }); (window.TPL_TOP || []).slice().reverse().forEach(function (x) { T.unshift(x); }); (window.CATS_FIRST || []).forEach(function (c) { CATS.unshift(c); });
    T.forEach(function (t) { var r = (window.TPL_RICH || {})[t.n]; if (!r) return; var k = t.p.match(/^Use the supplied photo[^.]*\.\s*/), e = t.p.match(/ (Photorealistic|High detail)[^]*$/); t.p = (k ? k[0] : "") + r + (e ? e[0] : ""); });
    var sec = null;
  document.querySelectorAll("section").forEach(function (s) {
    var h = s.querySelector("h2"); if (h && h.textContent.indexOf("Шаблоны") === 0) sec = s;
  });
  if (!sec) return;
  sec.className = "tsec";
  sec.innerHTML = '<div class="sh"><h2>Шаблоны фото</h2><span class="cnt" id="tcnt"></span></div>' +
    '<input class="tsearch" id="tq" type="search" placeholder="Найти шаблон" aria-label="Поиск шаблонов">' +
    '<div class="tchips" id="tch"></div><div class="tgrid" id="tg"></div><div id="tm"></div>';

  var cat="Все",query="",limit=12,gen="Все",onlyFav=false,M=window.BrMedia;
  var favorites=new Set();try{var old=JSON.parse(localStorage.getItem("bratishka-template-favorites-v1")||"[]");if(Array.isArray(old))favorites=new Set(old.filter(function(x){return typeof x==="string";}));}catch(e){}
  function esc(value){return String(value).replace(/[&<>"']/g,function(c){return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c];});}
  function remember(){try{localStorage.setItem("bratishka-template-favorites-v1",JSON.stringify(Array.from(favorites)));return true;}catch(e){return false;}}
  var ch = document.getElementById("tch"), grid = document.getElementById("tg"), more = document.getElementById("tm");
    var gr = document.createElement("div");
  gr.className = "tchips";
  var GS = [["Все", "Все"], ["m", "Мужские"], ["f", "Женские"], ["u", "Универсальные"]];
  function gchips() {
    gr.innerHTML = GS.map(function (g) {
      return '<button class="tchip' + (g[0] === gen ? " on" : "") + '" data-g="' + g[0] + '">' + g[1] + "</button>";
    }).join("");
  }
  gr.addEventListener("click", function (e) {
    var b = e.target.closest(".tchip"); if (!b) return;
    gen = b.dataset.g; limit = 12; gchips(); draw();
  });
  ch.parentNode.insertBefore(gr, ch);
  gchips();
  var favoritesBar=document.createElement("div");favoritesBar.className="template-tools";favoritesBar.innerHTML='<button id="template-fav-filter" class="tchip" aria-pressed="false">☆ Избранное</button><span id="template-note" role="status"></span>';ch.parentNode.insertBefore(favoritesBar,gr);
  favoritesBar.querySelector("button").onclick=function(){onlyFav=!onlyFav;this.setAttribute("aria-pressed",String(onlyFav));this.classList.toggle("on",onlyFav);limit=12;draw();};
  function chips() {
    var all = [["Все", "✨"]].concat(CATS);
    ch.innerHTML = all.map(function (c) {
      return '<button class="tchip' + (c[0] === cat ? " on" : "") + '" data-c="' + c[0] + '">' + c[1] + " " + c[0] + "</button>";
    }).join("");
  }

  function list() {
    return M.templateList(T,{cat:cat,gender:gen,query:query,onlyFav:onlyFav,favorites:favorites});
  }

  var TEMPLATE_COVERS = {
    'Тренды|Зимняя Москва|m': 'winter-moscow.jpg',
    'Тренды|Багажник мандаринов|m': 'mandarin-trunk.jpg',
    'Тренды|Закат у мерса|m': 'mercedes-sunset.jpg',
    'Тренды|Гелик с ёлкой|m': 'g-wagon-christmas.jpg',
    'Мода и журнальные обложки|Красная дорожка|f': 'red-carpet.jpg',
    'Тренды|Мерседес у дома|m': 'mercedes-at-home.jpg',
    'Тренды|Свой самолет|m': 'private-jet.jpg',
    'Тренды|Уютный дом в горах|m': 'mountain-chalet.jpg',
    'Тренды|Селфи с Гринчем|m': 'grinch-selfie.jpg',
    'Мода и журнальные обложки|Теннисный клуб|f': 'tennis-club.jpg',
    'Мода и журнальные обложки|Конный клуб|f': 'equestrian-club.jpg',
    'Мода и журнальные обложки|Шопинг в городе|f': 'city-shopping.jpg',
    'Мода и журнальные обложки|Спа-день|f': 'spa-day.jpg',
    'Кино и постеры|Фея|f': 'forest-fairy.jpg',
    'Тренды|Вечером на гелике|m': 'evening-g-class.jpg',
    'Тренды|Зимняя роскошь|f': 'winter-luxury.jpg',
    'Тренды|За мной на каток|f': 'follow-me-ice-rink.jpg',
    'Тренды|Морозный шик|f': 'frosty-chic.jpg',
    'Тренды|Бургунди на снегу|f': 'burgundy-in-the-snow.jpg',
    'Тренды|Альпийская ночь|f': 'alpine-night.jpg',
    'Тренды|Зимняя нежность|f': 'winter-tenderness.jpg',
    'Тренды|Русская зима|f': 'russian-winter.jpg'
  };

  // Expose an independent, read-only snapshot only to the isolated Preview editor.
  // Never apply drafts to T, favorites, cover mapping, or generation prompts.
  if(window.__previewSafe){
    var ids=new Map();
    var snapshot=T.map(function(t){
      var key=JSON.stringify([t.c,t.n,t.g||"u"]),ordinal=(ids.get(key)||0)+1;ids.set(key,ordinal);
      var cover=TEMPLATE_COVERS[[t.c,t.n,t.g||"u"].join("|")];
      return Object.freeze({id:JSON.stringify([key,ordinal]),title:t.n,category:t.c,gender:t.g||"u",ratio:t.ratio||"",photo:!!t.photo,prompt:t.p,cover:cover?"/template-covers/"+cover:null});
    });
    window.BrTemplateCatalog=Object.freeze({read:function(){return snapshot.map(function(t){return {...t};});},categories:function(){return CATS.map(function(c){return c[0];});}});
  }

  function draw() {
    var l = list(), shown = l.slice(0, limit);
    document.getElementById("tcnt").textContent = l.length+" из "+T.length;
    if (!l.length) {
      grid.innerHTML = '<div class="tempty">' + (onlyFav?"Нет избранных по выбранным фильтрам":query?"Ничего не найдено":"Нет шаблонов в этой категории") + "</div>";
    } else {
      grid.innerHTML = shown.map(function (t) {
        var i = T.indexOf(t), h = 34 + (i * 11) % 24;
        var fav=favorites.has(M.templateKey(t));
        var cover=TEMPLATE_COVERS[[t.c,t.n,t.g||"u"].join("|")];
        var coverHtml=cover?'<img class="template-cover" src="/template-covers/'+cover+'" alt="" loading="lazy" decoding="async">':'';
        return '<article class="template-tile"><button class="tc'+(cover?" has-template-cover":"")+'" data-i="'+i+'" style="background:linear-gradient(155deg,hsl('+h+',38%,24%),#0b0906 85%)">'+coverHtml+'<span class="template-category">'+esc(t.c)+'</span><span class="template-title"><b>'+esc(t.n)+'</b><small>'+(t.photo?"Из фото":"По тексту")+'</small></span></button><button type="button" class="template-star" data-fav-i="'+i+'" aria-pressed="'+fav+'" aria-label="'+(fav?"Убрать из избранного: ":"В избранное: ")+esc(t.n)+'">'+(fav?"★":"☆")+'</button></article>';
      }).join("");
    }
    more.innerHTML = l.length > limit ? '<button class="tmore" id="tmb">Показать ещё (' + (l.length - limit) + ")</button>" : "";
  }

  ch.addEventListener("click", function (e) {
    var b = e.target.closest(".tchip"); if (!b) return;
    cat = b.dataset.c; limit = 12; chips(); draw();
  });
  document.getElementById("tq").addEventListener("input", function () {
    query = this.value.trim().toLowerCase(); limit = 12; draw();
  });
  more.addEventListener("click", function (e) { if (e.target.id === "tmb") { limit += 12; draw(); } });

  grid.addEventListener("error", function(e) {
    if(e.target.classList.contains("template-cover")){
      e.target.parentNode.classList.remove("has-template-cover");
      e.target.remove();
    }
  }, true);
  grid.addEventListener("click", function (e) {
    var star=e.target.closest("[data-fav-i]");if(star){var k=M.templateKey(T[Number(star.dataset.favI)]);if(favorites.has(k))favorites.delete(k);else favorites.add(k);if(!remember())favoritesBar.querySelector("#template-note").textContent="Избранное не сохранится после закрытия";draw();return;}
    var b = e.target.closest(".tc"); if (!b) return;
    var t = T[Number(b.dataset.i)];
    var cover=TEMPLATE_COVERS[[t.c,t.n,t.g||"u"].join("|")];
    window.BrTemplateDetail.mountPhoto({
      title:t.n,kind:"photo",src:cover?"/template-covers/"+cover:null,
      description:t.photo?"Загрузи свою фотографию, чтобы создать похожий кадр.":"Создай изображение по готовому описанию."
    });
    window.__tpl = { prompt: t.p, photo: t.photo, ratio: t.ratio, label: "Шаблон «" + t.n + "». Пожелания: " };
    document.getElementById("prompt").value = window.__tpl.label;
    var hit = document.querySelector('.hit[aria-label="Создать вау"]');
    if (hit) hit.click();
  });

   var f0 = window.fetch;
  window.fetch = function (u, o) {
    try {
      if (u === "/api/generate" && o && o.body instanceof FormData && window.__tpl) {
        var t = window.__tpl, p = String(o.body.get("prompt") || ""), lab = t.label.trim(), at = p.indexOf(lab);
        {
          if (t.photo && !o.body.get("input_image_0")) {
            return Promise.resolve(new Response(JSON.stringify({ error: "Для этого шаблона загрузи своё фото." }), { status: 400, headers: { "Content-Type": "application/json" } }));
          }
          var extra = at>=0?p.slice(at + lab.length).trim():p.replace(/^Edit the supplied photograph\.[\s\S]*?User instruction:\s*/,"").trim();
          o.body.set("prompt", t.prompt + (extra ? " Additional wishes: " + extra : ""));
          if (t.ratio) o.body.set("ratio", t.ratio);
        }
      }
    } catch (err) {return Promise.resolve(new Response(JSON.stringify({error:"Не удалось подготовить шаблон."}),{status:400,headers:{"Content-Type":"application/json"}}));}
    return f0.apply(this, arguments);
  };

  chips(); draw();
})();
