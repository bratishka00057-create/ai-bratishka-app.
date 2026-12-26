(function () {
  var tg = window.Telegram && Telegram.WebApp;
  if (!tg) return;
  var $ = function (s) { return document.querySelector(s); };

  var st = document.createElement("style");
  st.textContent = ":root{--top:calc(var(--tg-safe-area-inset-top,0px) + var(--tg-content-safe-area-inset-top,0px))}" +
    "body{padding-top:var(--top)!important}.pg{padding-top:calc(var(--top) + 8px)!important}#studio{padding-top:var(--top)!important}" +
    ".xbtn{position:fixed;z-index:60;top:calc(var(--top) + 8px);right:14px;width:40px;height:40px;border-radius:50%;background:rgba(30,26,18,.88);border:1px solid rgba(240,189,74,.45);color:#f6f1e7;font-size:20px;line-height:1;display:none;align-items:center;justify-content:center}.xbtn.on{display:flex}";
  document.head.appendChild(st);

  /* на весь экран */
  try {
    tg.ready();
    tg.expand();
    if (tg.requestFullscreen && (!tg.isVersionAtLeast || tg.isVersionAtLeast("8.0")) && !tg.isFullscreen) tg.requestFullscreen();
  } catch (e) {}

  /* кнопка закрытия справа сверху (в полноэкранном режиме) */
  var x = document.createElement("button");
  x.className = "xbtn"; x.setAttribute("aria-label", "Закрыть"); x.textContent = "✕";
  x.onclick = function () { tg.close(); };
  document.body.appendChild(x);
  function updX() { x.classList.toggle("on", !!tg.isFullscreen); }
  try { tg.onEvent("fullscreenChanged", updX); } catch (e) {}
  updX(); setTimeout(updX, 600);

  /* кнопка «Назад» слева сверху */
  var studio = $("#studio"), pg = $(".pg");
  function where() { if(window.BrTemplateDetail&&window.BrTemplateDetail.isOpen())return "detail"; return studio && !studio.hidden ? "studio" : (pg && !pg.hidden ? "pg" : ""); }
  function sync() {
    try { if (where()) tg.BackButton.show(); else tg.BackButton.hide(); } catch (e) {}
  }
  try {
    tg.BackButton.onClick(function () {
      var w = where();
      if (w === "detail") { window.BrTemplateDetail.close(); }
      else if (w === "studio") { var b = $("#sback"); if (b) b.click(); }
      else if (w === "pg") { var h = document.querySelector("nav button"); if (h) h.click(); }
      sync();
    });
  } catch (e) {}
  if (studio) new MutationObserver(sync).observe(studio, { attributes: true, attributeFilter: ["hidden"] });
  if (pg) new MutationObserver(sync).observe(pg, { attributes: true, attributeFilter: ["hidden"] });
  document.addEventListener("bratishka-template-detail",sync);
  sync();
})();