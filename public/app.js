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

  var pg = document.createElement("div"); pg.className = "pg"; pg.hidden = true; document.body.appendChild(pg);
  function show(title, html) { pg.innerHTML = '<div class="pgh">' + title + "</div>" + html; pg.hidden = false; pg.scrollTop = 0; }
  function closePg() { pg.hidden = true; }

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
  function put(it) {
    return idb().then(function (d) {
      if (!d) return;
      d.transaction("w", "readwrite").objectStore("w").put(it);
      return all().then(function (l) { l.slice(20).forEach(function (x) { d.transaction("w", "readwrite").objectStore("w").delete(x.id); }); });
    });
  }
  function del(id) { return idb().then(function (d) { if (d) d.transaction("w", "readwrite").objectStore("w").delete(id); }); }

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
  new MutationObserver(function () { if (!$("#studio").hidden) me().then(showLeft); })
    .observe($("#studio"), { attributes: true, attributeFilter: ["hidden"] });

  /* --- перехват результатов: сохраняем в галерею, обновляем счётчик --- */
  var f1 = window.fetch;
  window.fetch = function (u) {
    var isGen = u === "/api/generate";
    var pr = isGen ? $("#prompt").value : "";
    var tpl = isGen && window.__tpl && pr.indexOf(window.__tpl.label.trim()) >= 0 ? window.__tpl : null;
    return f1.apply(this, arguments).then(function (r) {
      if (isGen && r.ok) {
        r.clone().json().then(function (a) {
          if (!a.image) return;
          var b = atob(a.image), u8 = new Uint8Array(b.length);
          for (var i = 0; i < b.length; i++) u8[i] = b.charCodeAt(i);
          put({ id: Date.now(), prompt: pr, tpl: tpl, blob: new Blob([u8], { type: "image/png" }) });
          if (a.left != null) left.textContent = "Осталось: " + a.left;
        }).catch(function () {});
      }
      return r;
    });
  };

  /* --- экраны --- */
  function dl(blob) {
    if (window.__saveToChat) return window.__saveToChat(blob);
    var l = document.createElement("a"); l.href = URL.createObjectURL(blob); l.download = "AI-Bratishka.png";
    document.body.appendChild(l); l.click(); l.remove();
  }
  function shareBlob(blob) {
    var f = new File([blob], "AI-Bratishka.png", { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [f] })) return navigator.share({ files: [f] }).catch(function () {});
    dl(blob);
  }
  function viewer(it, back) {
    back = back || gallery;
    var url = URL.createObjectURL(it.blob);
    show("Работа", '<img class="big" src="' + url + '" alt=""><div class="row2"><button class="pb main" id="vd">Сохранить</button><button class="pb" id="vs">Поделиться</button><button class="pb" id="vx">Удалить</button><button class="pb" id="vb">Назад</button></div>');
    $("#vd").onclick = function () { dl(it.blob); };
    $("#vs").onclick = function () { shareBlob(it.blob); };
    $("#vx").onclick = function () { del(it.id).then(back); };
    $("#vb").onclick = back;
  }
  function gallery() {
    all().then(function (l) {
      if (!l.length) return show("Галерея", '<div class="empty">Здесь появятся твои работы ✨<br>Создай первую в студии.</div>');
      show("Галерея", '<p class="pgd">Работы хранятся на этом устройстве (последние 20).</p><div class="gg">' +
        l.map(function (it, i) { return '<button class="gi" data-i="' + i + '"><img src="' + URL.createObjectURL(it.blob) + '" alt=""></button>'; }).join("") + "</div>");
      pg.querySelectorAll(".gi").forEach(function (b) { b.onclick = function () { viewer(l[Number(b.dataset.i)]); }; });
    });
  }
  async function serverHistory() {
    var target=pg.querySelector("#server-jobs"); if(!target)return;
    try {
      var r=await fetch("/api/history",{headers:H});
      if(!r.ok){target.textContent="Серверная история доступна при входе через Telegram.";return;}
      var a=await r.json();if(!target.isConnected)return;
      var jobs=a.jobs||[]; target.textContent="";
      if(!jobs.length){target.textContent="Серверных задач пока нет.";return;}
      jobs.forEach(function(j){
        var card=document.createElement("div");card.className="card";
        var title=document.createElement("b");title.textContent=(j.media==="video"?"Видео":"Фото")+" · "+({starting:"Принято",running:"В работе",succeeded:"Готово",failed:"Не удалось"}[j.status]||j.status);
        card.appendChild(title);
        var date=document.createElement("p");date.className="pgd";date.textContent=new Date(j.ts).toLocaleString("ru-RU");card.appendChild(date);
        if(j.status==="succeeded"){
          var btn=document.createElement("button");btn.className="pb main";btn.textContent="Открыть файл";
          btn.onclick=async function(){btn.disabled=true;try{
            var f=await fetch("/api/task?id="+encodeURIComponent(j.id),{headers:H});
            if(!f.ok||(f.headers.get("Content-Type")||"").includes("json"))throw Error("Файл пока недоступен");
            var blob=await f.blob(),url=URL.createObjectURL(blob),el=document.createElement(j.media==="video"?"video":"img");el.className="big";el.src=url;
            if(j.media==="video")el.controls=true;card.appendChild(el);
            var down=document.createElement("a");down.href=url;down.download=j.media==="video"?"AI-Bratishka.mp4":"AI-Bratishka.jpg";down.textContent="Скачать файл";card.appendChild(down);btn.remove();
          }catch(e){btn.textContent=e.message;btn.disabled=false;}};
          card.appendChild(btn);
        }
        target.appendChild(card);
      });
    }catch(e){if(target.isConnected)target.textContent="Не удалось загрузить серверную историю.";}
  }
  function history() {
    all().then(function (l) {
      if (!l.length) {show("История", '<div id="server-jobs" class="pgd">Загружаю задачи…</div><div class="empty">Локальных работ пока нет.</div>');serverHistory();return;}
      show("История", '<div id="server-jobs" class="pgd">Загружаю задачи…</div>' + l.map(function (it, i) {
        var d = new Date(it.id).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
        return '<div class="hr"><img src="' + URL.createObjectURL(it.blob) + '" alt=""><div><small>' + d + "</small><p>" + esc(it.prompt || "Без описания") + '</p></div><button class="pb" data-i="' + i + '">Повторить</button></div>';
      }).join(""));
      serverHistory();
      pg.querySelectorAll(".hr").forEach(function (row, i) {
        row.querySelectorAll("img, div").forEach(function (el) {
          el.style.cursor = "pointer";
          el.onclick = function () { viewer(l[i], history); };
        });
      });
      pg.querySelectorAll(".hr .pb").forEach(function (b) {
        b.onclick = function () {
          var it = l[Number(b.dataset.i)];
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
  function profile() {
    var u = (tg && tg.initDataUnsafe && tg.initDataUnsafe.user) || {};
    show("Профиль", '<div class="card"><b>' + esc(u.first_name || "Гость") + '</b><span class="pgd" id="bal">Загружаю баланс…</span></div><div class="card"><b>Пригласи друга</b><span class="pgd">За каждого нового друга, который запустит бота, ты получишь +1 бесплатную генерацию.</span><div class="lnk" id="lk"></div><div class="row2"><button class="pb main" id="cp">Скопировать</button><button class="pb" id="sh">Поделиться</button></div></div>');
    me().then(function (d) {
      $("#bal").textContent = d.admin ? "Безлимит" : d.free != null ? "Баланс: " + d.bal + " ₽ · бесплатных фото: " + d.free + " · Приглашено друзей: " + d.refs : "Не удалось загрузить баланс";
      if (!d.link) return;
      $("#lk").textContent = d.link;
      $("#cp").onclick = function () { (navigator.clipboard ? navigator.clipboard.writeText(d.link) : Promise.reject()).then(function () { $("#cp").textContent = "Скопировано ✓"; }).catch(function () { $("#cp").textContent = "Выдели ссылку вручную"; }); };
      $("#sh").onclick = function () {
        var s = "https://t.me/share/url?url=" + encodeURIComponent(d.link) + "&text=" + encodeURIComponent("Попробуй AI Bratishka: фото и AI-образы");
        if (tg && tg.openTelegramLink) tg.openTelegramLink(s); else window.open(s);
      };
    });
  }

  var navs = document.querySelectorAll("nav button");
  [closePg, gallery, history, video, profile].forEach(function (fn, i) { if (navs[i]) navs[i].addEventListener("click", fn); });
})();