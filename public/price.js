(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var me = null, q = "1K";

  var st = document.createElement("style");
  st.textContent = ".balbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 16px 0;padding:12px 14px;border:1px solid rgba(240,189,74,.4);border-radius:18px;background:#0d0b08;font-size:14px}.balbar b{color:#f0bd4a}" +
    ".balbar button,.short button{flex:none;padding:8px 14px;border-radius:99px;background:rgba(240,189,74,.15);border:1px solid rgba(240,189,74,.5);color:#f0bd4a;font-weight:700;font-size:13px}" +
    ".qbox{margin-top:16px}.qbox .lb{font-size:13px;color:#9d9584;margin-bottom:8px}.qseg{display:flex;gap:8px}" +
    ".qseg button{flex:1;padding:10px 6px;border-radius:14px;border:1px solid rgba(240,189,74,.3);background:#0d0b08;color:#9d9584;font-weight:700;font-size:15px;line-height:1.3}" +
    ".qseg button small{display:block;font-weight:600;font-size:12px}.qseg button.on{background:rgba(240,189,74,.18);border-color:#f0bd4a;color:#f6f1e7}" +
    ".short{display:none;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;font-size:13px;color:#cfc7b6}.short.on{display:flex}";
  document.head.appendChild(st);

  function topup() {
    if(window.__previewSafe)return;
    var u = "https://t.me/AI_Bratishka_AI_bot?start=buy";
    if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u);
  }
  function pp() { return (me && me.prices && me.prices.photo) || { "1K": 30, "2K": 36, "4K": 45 }; }
  function vp() { return (me && me.prices && me.prices.video) || 170; }
  function isFree() { return !!(me && me.free > 0 && q === "1K"); }
  function need(price) {
    if (!me || me.admin) return 0;
    return Math.max(0, price - (me.bal || 0));
  }

  /* баланс на главной */
  var hero = $(".hero"), bar = document.createElement("div");
  bar.className = "balbar";
  if (hero) hero.parentNode.insertBefore(bar, hero.nextSibling);

  /* выбор качества в студии */
  var go = $("#go"), qbox = document.createElement("div"), shortP = document.createElement("div");
  qbox.className = "qbox";
  shortP.className = "short";
  if (go) {
    var lf = go.previousElementSibling;
    go.parentNode.insertBefore(qbox, lf || go);
    go.parentNode.insertBefore(shortP, go);
  }

  function draw() {
    if (me && (me.admin || me.bal != null)) {
      bar.innerHTML = me.admin ? "<span>Режим админа: <b>безлимит</b></span>" :
        "<span>Баланс: <b>" + me.bal + " ₽</b>" + (me.free ? " · бесплатных фото: " + me.free : "") + '</span><button id="bbtop">Пополнить</button>';
      var b = $("#bbtop"); if (b) b.onclick = topup;
    } else { bar.innerHTML = ""; }

    var P = pp();
    qbox.innerHTML = '<div class="lb">Качество</div><div class="qseg">' +
      ["1K", "2K", "4K"].map(function (k) {
        var label = me && me.admin ? "" : (k === "1K" && me && me.free > 0 ? "бесплатно" : P[k] + " ₽");
        return '<button data-q="' + k + '" class="' + (q === k ? "on" : "") + '">' + k + (label ? "<small>" + label + "</small>" : "") + "</button>";
      }).join("") + "</div>";
    qbox.querySelectorAll("button").forEach(function (b) { b.onclick = function () { q = b.dataset.q; draw(); }; });

    if (go) {
      var price = P[q], free = isFree(), adm = me && me.admin;
      go.textContent = "✦ СОЗДАТЬ" + (adm ? "" : free ? " · бесплатно" : " · " + price + " ₽");
      var n = free || adm ? 0 : need(price);
      shortP.classList.toggle("on", n > 0);
      shortP.innerHTML = n > 0 ? "<span>Не хватает " + n + ' ₽</span><button id="shtop">Пополнить</button>' : "";
      var s = $("#shtop"); if (s) s.onclick = topup;
    }
    decorateVideo();
  }

  /* цена на вкладке «Видео» */
  function decorateVideo() {
    var b = $("#vgo");
    if (!b) return;
    var price = vp(), adm = me && me.admin;
    b.textContent = "СОЗДАТЬ ВИДЕО" + (adm ? "" : " · " + price + " ₽");
    var ex = $("#vshort");
    var n = adm || window.__previewSafe ? 0 : need(price);
    if (ex && n <= 0) ex.remove();
    if (ex && n > 0) { var label=ex.querySelector("span"); var value="Не хватает "+n+" ₽"; if(label.textContent!==value) label.textContent=value; }
    if (n > 0 && !ex) {
      var d = document.createElement("div");
      d.id = "vshort"; d.className = "short on";
      d.innerHTML = "<span>Не хватает " + n + ' ₽</span><button id="vtop">Пополнить</button>';
      b.parentNode.insertBefore(d, b.nextSibling);
      $("#vtop").onclick = topup;
    }
  }

  function refresh() {
    fetch("/api/me", { headers: { "X-Telegram-Init-Data": (tg && tg.initData) || "" } })
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d && !d.error) { me = d; draw(); } })
      .catch(function () {});
  }

  var studio = $("#studio"), pg = $(".pg");
  if (studio) new MutationObserver(function () { if (!studio.hidden) refresh(); }).observe(studio, { attributes: true, attributeFilter: ["hidden"] });
  if (pg) {
    new MutationObserver(function () { if (pg.hidden) refresh(); else decorateVideo(); }).observe(pg, { attributes: true, attributeFilter: ["hidden"] });
    new MutationObserver(decorateVideo).observe(pg, { childList: true });
  }

  var f0 = window.fetch;
  window.fetch = async function (u, o) {
    if (u === "/api/generate" && o && o.body instanceof FormData) {
      o.body.set("quality", q);
      if (isFree() && !me.admin) o.body.set("billing", "free");
    }
    var r = await f0.apply(this, arguments);
    if (u === "/api/generate" || u === "/api/video") setTimeout(refresh, 800);
    return r;
  };

  draw();
  refresh();
})();