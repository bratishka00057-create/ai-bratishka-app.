(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var me = null, q = "1K", refreshSeq=0, loading=false;

  var st = document.createElement("style");
  st.textContent = ".balbar{display:flex;align-items:center;justify-content:space-between;gap:10px;margin:10px 16px 0;padding:12px 14px;border:1px solid rgba(240,189,74,.4);border-radius:18px;background:#0d0b08;font-size:14px}.balbar b{color:#f0bd4a}" +
    ".balbar button,.short button{flex:none;padding:8px 14px;border-radius:99px;background:rgba(240,189,74,.15);border:1px solid rgba(240,189,74,.5);color:#f0bd4a;font-weight:700;font-size:13px}" +
    ".balbar .balinfo{min-width:0;flex:1;display:grid;gap:4px;text-align:left;line-height:1.35}.balbar .balname{font-size:12px;color:#d0ba93}.balbar .balsum{display:block;color:#f5d485;font-size:23px;font-weight:800;overflow-wrap:anywhere;font-variant-numeric:tabular-nums}.balbar .balfree{font-size:12px;color:#e5d6b7}.balbar button{min-height:44px;white-space:nowrap}.balbar button:disabled{opacity:.55;cursor:not-allowed}.balbar .balnote{font-size:11px;color:#b6a58b}.balbar [hidden]{display:none!important}@media(max-width:350px){.balbar{padding:10px;gap:6px}.balbar button{padding:7px 10px;font-size:12px}}"+
    ".qbox{margin-top:16px}.qbox .lb{font-size:13px;color:#9d9584;margin-bottom:8px}.qseg{display:flex;gap:8px}" +
    ".qseg button{flex:1;padding:10px 6px;border-radius:14px;border:1px solid rgba(240,189,74,.3);background:#0d0b08;color:#9d9584;font-weight:700;font-size:15px;line-height:1.3}" +
    ".qseg button small{display:block;font-weight:600;font-size:12px}.qseg button.on{background:rgba(240,189,74,.18);border-color:#f0bd4a;color:#f6f1e7}" +
    ".short{display:none;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;font-size:13px;color:#cfc7b6}.short.on{display:flex}";
  document.head.appendChild(st);

  function topup() {
    if(!canTopup())return;
    var u = me.topup_link;
    if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u);
  }
  function canTopup() { return !!(!loading&&!window.__previewSafe&&tg&&tg.initData&&me&&!me.admin&&typeof me.bal==="number"&&Number.isFinite(me.bal)&&me.bal>=0&&me.payments_enabled===true&&typeof me.topup_link==="string"&&/^https:\/\/t\.me\/[A-Za-z][A-Za-z0-9_]{4,31}\?start=buy$/.test(me.topup_link)); }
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
  bar.innerHTML = '<div class="balinfo"><span class="balname">Баланс</span><strong class="balsum" aria-live="polite">— ₽</strong><span class="balfree">Бесплатные фото: —</span><span class="balnote"></span></div><button id="bbtop" type="button" disabled>+ Пополнить</button>';
  if (hero) hero.parentNode.insertBefore(bar, hero.nextSibling);
  var balSum=bar.querySelector(".balsum"), balFree=bar.querySelector(".balfree"), balNote=bar.querySelector(".balnote"), balTop=bar.querySelector("#bbtop");
  balTop.onclick=topup;
  function drawHomeBalance(){
    var preview=!!window.__previewSafe, signed=!!(tg&&tg.initData);
    var admin=!preview&&signed&&me&&me.admin===true;
    var known=!preview&&signed&&me&&typeof me.bal==="number"&&Number.isFinite(me.bal)&&me.bal>=0;
    var free=known&&Number.isInteger(me.free)&&me.free>=0?String(me.free):"—";
    balSum.textContent=admin?"Безлимит":known?new Intl.NumberFormat("ru-RU",{maximumFractionDigits:2}).format(me.bal)+" ₽":"— ₽";
    balFree.textContent="Бесплатные фото: "+(admin?"—":free);
    balFree.hidden=!!admin;
    balNote.textContent=preview?"Оплата отключена в Preview":admin?"Режим администратора":!signed?"Открой через Telegram":!known?"Баланс недоступен":!canTopup()?"Пополнение пока недоступно":"";
    balNote.hidden=!balNote.textContent;
    balTop.hidden=!!admin;
    balTop.disabled=!canTopup();
  }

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
    drawHomeBalance();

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
      shortP.innerHTML = n > 0 ? "<span>Не хватает " + n + " ₽</span>"+(canTopup()?'<button id="shtop">Пополнить</button>':"<span>Пополнение недоступно</span>") : "";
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
    if (ex && n > 0) { var label=ex.querySelector("span"); var value="Не хватает "+n+" ₽"; if(label.textContent!==value) label.textContent=value; var existingTop=ex.querySelector("button"); if(existingTop)existingTop.disabled=!canTopup(); }
    if (n > 0 && !ex) {
      var d = document.createElement("div");
      d.id = "vshort"; d.className = "short on";
      d.innerHTML = "<span>Не хватает " + n + ' ₽</span><button id="vtop">Пополнить</button>';
      b.parentNode.insertBefore(d, b.nextSibling);
      $("#vtop").onclick = topup; $("#vtop").disabled=!canTopup();
    }
  }

  function refresh() {
    var seq=++refreshSeq;
    if(window.__previewSafe||!(tg&&tg.initData)){loading=false;me=null;draw();return;}
    loading=true;drawHomeBalance();
    fetch("/api/me", { headers: { "X-Telegram-Init-Data": tg.initData } })
      .then(function (r) { if(!r.ok)throw Error("balance unavailable");return r.json(); })
      .then(function (d) { if(seq!==refreshSeq)return;loading=false;me=d&&!d.error?d:null;draw(); })
      .catch(function () { if(seq!==refreshSeq)return;loading=false;me=null;draw(); });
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
