(function () {
  var VERSION = "2026-12-08";
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var DOC = [["offer", "Пользовательское соглашение"], ["privacy", "Политика конфиденциальности"], ["rules", "Правила использования"]];

  function openDoc(k) {
    var u = location.origin + "/docs.html#" + k;
    if (tg && tg.openLink) tg.openLink(u); else window.open(u, "_blank");
  }

  var st = document.createElement("style");
  st.textContent = ".lf{margin-top:44px;text-align:center;color:#6f685a;font-size:11px;line-height:2}.lf button{color:#8d8470;text-decoration:underline;margin:0 6px;font-size:11px}" +
    ".cm{position:fixed;inset:0;z-index:120;background:rgba(0,0,0,.82);display:flex;align-items:flex-end;justify-content:center}.cm[hidden]{display:none}" +
    ".cm .box{width:100%;max-width:480px;background:#0d0b08;border:1px solid rgba(240,189,74,.45);border-radius:24px 24px 0 0;padding:22px 18px calc(22px + env(safe-area-inset-bottom,0px))}" +
    ".cm h3{color:#f0bd4a;font-size:20px;margin-bottom:10px}.cm p{color:#cfc7b6;font-size:14px;line-height:1.55;margin-bottom:10px}.cm .lk{color:#f0bd4a;text-decoration:underline;font-size:13px;margin-right:12px}" +
    ".cm .ok{width:100%;margin-top:8px;padding:16px;border-radius:99px;background:linear-gradient(180deg,#fadc8a,#d9a02a);color:#1a1204;font-weight:800;font-size:16px}";
  document.head.appendChild(st);

  /* ссылки в самом низу вкладки «Профиль» */
  var pg = $(".pg");
  if (pg) {
    new MutationObserver(function () {
      if (pg.innerHTML.indexOf('id="bal"') >= 0 && !pg.querySelector(".lf")) {
        var f = document.createElement("div");
        f.className = "lf";
        f.innerHTML = '<h2 class="section-title">Документы</h2><div class="legal-list">' + DOC.map(function (d) { return '<button class="menu-row" data-d="' + d[0] + '"><span class="menu-icon">≡</span><span>' + d[1] + '</span><span class="chevron">›</span></button>'; }).join("") + '<button class="menu-row" data-d="data-request"><span class="menu-icon" aria-hidden="true">◎</span><span><b>Запрос по персональным данным</b><small>В том числе удаление аккаунта</small></span><span class="chevron" aria-hidden="true">›</span></button></div>';
        f.addEventListener("click", function (e) { var b = e.target.closest("button"); if(b&&b.dataset.d==="data-request"){location.href="mailto:jonni00057@yandex.ru?subject="+encodeURIComponent("AI Bratishka — запрос по персональным данным");}else if(b)openDoc(b.dataset.d); });
        pg.appendChild(f);
      }
    }).observe(pg, { childList: true });
  }

  /* короткое уведомление перед первой генерацией */
  var cm = document.createElement("div"); cm.className = "cm"; cm.hidden = true;
  cm.innerHTML = '<div class="box"><h3>Перед первой генерацией</h3>' +
    "<p>Твоё фото и запрос обрабатывают нейросети за рубежом (США, Сингапур, Китай), и некоторые из них могут использовать их для обучения. Мне есть 18 лет, я загружаю свои фото или фото людей, давших согласие.</p>" +
    "<p>" + DOC.map(function (d) { return '<button class="lk" data-d="' + d[0] + '">' + d[1] + "</button>"; }).join("") + "</p>" +
    '<button class="ok" id="cmo">Понятно, продолжить</button></div>';
  document.body.appendChild(cm);
  cm.addEventListener("click", function (e) { var b = e.target.closest("[data-d]"); if (b) openDoc(b.dataset.d); });

  function has() { try { return localStorage.getItem("brat_cons") === VERSION; } catch (e) { return false; } }
  $("#cmo").onclick = async function () {
    var button=this;button.disabled=true;
    try {
      var r=await fetch("/api/consent",{method:"POST",headers:{"X-Telegram-Init-Data":(tg&&tg.initData)||"","Content-Type":"application/json"},body:JSON.stringify({v:VERSION})});
      if(!r.ok) throw Error("Не удалось сохранить согласие. Открой студию через Telegram.");
      try {localStorage.setItem("brat_cons",VERSION);}catch(e){}
      cm.hidden=true;var st=$("#status"); if(st)st.textContent="Спасибо! Нажми «Создать» ещё раз.";
    } catch(e) {button.textContent=e.message;} finally {button.disabled=false;}
  };

  var f2 = window.fetch;
  window.fetch = function (u) {
      if ((u === "/api/generate" || u === "/api/video") && !has()) {
      cm.hidden = false;
      return Promise.resolve(new Response(JSON.stringify({ error: "Подтверди условия и нажми «Создать» ещё раз." }), { status: 400, headers: { "Content-Type": "application/json" } }));
    }
    var result=f2.apply(this, arguments);
    if(u==="/api/generate"||u==="/api/video")return result.then(async function(r){
      if(r.status===403){try{var b=await r.clone().json();if(b.code==="consent_required"){
        try{localStorage.removeItem("brat_cons");}catch(e){}
        cm.hidden=false;
      }}catch(e){}}
      return r;
    });
    return result;
  };
})();