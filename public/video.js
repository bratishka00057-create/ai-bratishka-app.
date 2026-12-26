(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var pg = $(".pg");
  var navs = document.querySelectorAll("nav button");
  if (!pg || !navs[3]) return;
  var FX = [
    ["alive", "🥰", "Живое фото"], ["laugh", "😄", "Смеётся"], ["wind", "🌬", "Ветер в волосах"],
    ["dolly", "🎬", "Кино-наезд"], ["walk", "🚶", "Идёт на камеру"], ["wave", "👋", "Привет"],
    ["snow", "❄️", "Метель"], ["dance", "🕺", "Танец"]
  ];
  var sel = "alive", file = null;

  function prep(f) {
    return createImageBitmap(f).then(function (b) {
      var s = Math.min(1, 1536 / Math.max(b.width, b.height)), c = document.createElement("canvas");
      c.width = Math.max(300, Math.round(b.width * s)); c.height = Math.max(300, Math.round(b.height * s));
      c.getContext("2d").drawImage(b, 0, 0, c.width, c.height);
      return new Promise(function (r) { c.toBlob(r, "image/jpeg", 0.9); });
    });
  }

  function render() {
    pg.innerHTML = '<div class="pgh">Видео</div>' +
      '<p class="pgd">Выбери эффект и загрузи фото с лицом. Ролик на 5 секунд стоит 170 ₽. Статус и результат появятся в Истории; студию можно закрыть.</p>' +
      FX.map(function (x) {
        return '<button class="mdl' + (x[0] === sel ? " on" : "") + '" data-k="' + x[0] + '"><span class="ic">' + x[1] + "</span><span><b>" + x[2] + "</b></span></button>";
      }).join("") +
      '<label class="file" style="margin-top:12px!important"><input type="file" id="vph" accept="image/jpeg,image/png,image/webp"><span id="vfn">' + (file ? "Фото выбрано ✓" : "＋ Выбрать фото") + "</span></label>" +
      '<button class="gobtn" id="vgo">🎥 СОЗДАТЬ ВИДЕО</button><p id="vst" class="pgd" style="margin-top:12px;color:#f0bd4a"></p>';
    pg.hidden = false; pg.scrollTop = 0;
    pg.querySelectorAll(".mdl").forEach(function (b) {
      b.onclick = function () { sel = b.dataset.k; pg.querySelectorAll(".mdl").forEach(function (x) { x.classList.toggle("on", x === b); }); };
    });
    $("#vph").onchange = function () { file = this.files[0] || null; $("#vfn").textContent = file ? "Фото выбрано ✓" : "＋ Выбрать фото"; };
    $("#vgo").onclick = go;
  }

  async function go() {
    var st = $("#vst"), btn = $("#vgo");
    if (!file) { st.textContent = "Сначала выбери фото."; return; }
    if (!tg || !tg.initData) { st.textContent = "Открой студию через Telegram-бота."; return; }
    btn.disabled = true; st.textContent = "Отправляю…";
    try {
      var d = new FormData();
      d.append("effect", sel);
      d.append("input_image_0", await prep(file), "photo.jpg");
      var r = await fetch("/api/video", { method: "POST", headers: { "X-Telegram-Init-Data": tg.initData, "X-Generation-Id": crypto.randomUUID() }, body: d });
      var a = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(a.error || "Ошибка");
      st.textContent = "Запрос принят! Следи за статусом в Истории.";
    } catch (e) {
      st.textContent = "Не получилось: " + e.message;
    }
    btn.disabled = false;
  }

  navs[3].addEventListener("click", render);
  document.querySelectorAll("main .vid[data-effect]").forEach(function(b){
    b.addEventListener("click",function(){sel=b.dataset.effect;navs[3].click();});
  });
  var all=$("#allVideo");if(all)all.addEventListener("click",function(){navs[3].click();});
})();