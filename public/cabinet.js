(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var pg = $(".pg");
  if (!pg) return;
  var H = function () { return { "X-Telegram-Init-Data": (tg && tg.initData) || "" }; };
  var esc = function (s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };

  var st = document.createElement("style");
  st.textContent = ".sc{max-height:40vh;overflow:auto;margin:6px 0 10px;display:flex;flex-direction:column;gap:8px}" +
    ".sb{max-width:85%;padding:9px 12px;border-radius:14px;font-size:14px;line-height:1.45;white-space:pre-wrap;word-break:break-word}" +
    ".sb.u{align-self:flex-end;background:linear-gradient(180deg,#fadc8a,#d9a02a);color:#1a1204}" +
    ".sb.a{align-self:flex-start;background:#1b1812;border:1px solid rgba(240,189,74,.35);color:#f6f1e7}" +
    ".sb small{display:block;font-size:10px;opacity:.65;margin-top:3px}";
  document.head.appendChild(st);

  var m = document.createElement("div"); m.className = "cm"; m.hidden = true;
  m.innerHTML = '<div class="box"><h3>Техническая поддержка</h3>' +
    '<div class="sc" id="sct"></div>' +
    '<textarea id="sut" maxlength="1000" placeholder="Опиши проблему: что делал и что пошло не так" style="width:100%;height:84px;background:#050505;color:#f6f1e7;border:1px solid rgba(240,189,74,.4);border-radius:14px;padding:12px;font:inherit;font-size:16px;resize:none"></textarea>' +
    '<p id="sus" style="margin-top:8px;color:#f0bd4a;min-height:18px"></p>' +
    '<button class="ok" id="suo">Отправить</button>' +
    '<button class="lk" id="suc" style="width:100%;padding:12px;margin:6px 0 0">Закрыть</button>' +
    '<p style="margin-top:6px;font-size:12px">Или напиши на jonni00057@yandex.ru</p></div>';
  document.body.appendChild(m);

  var timer = null, last = "";
  function draw(list) {
    var box = $("#sct"), h = list.map(function (x) {
      var d = new Date(x.ts).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });
      return '<div class="sb ' + (x.f === "admin" ? "a" : "u") + '">' + esc(x.t) + "<small>" + (x.f === "admin" ? "Поддержка · " : "") + d + "</small></div>";
    }).join("") || '<p style="color:#9d9584;font-size:13px">Сообщений пока нет. Напиши нам, ответим здесь и в чате с ботом.</p>';
    if (h === last) return;
    last = h; box.innerHTML = h; box.scrollTop = box.scrollHeight;
  }
  function load() {
    fetch("/api/support", { headers: H() }).then(function (r) { return r.json(); }).then(function (a) { draw(a.list || []); }).catch(function () {});
  }
  function open() { m.hidden = false; last = ""; $("#sus").textContent = ""; load(); timer = setInterval(load, 8000); }
  function close() { m.hidden = true; if (timer) { clearInterval(timer); timer = null; } }

  $("#suc").onclick = close;
  $("#suo").onclick = async function () {
    var t = $("#sut").value.trim(), s = $("#sus"), b = this;
    if (t.length < 5) { s.textContent = "Напиши чуть подробнее."; return; }
    b.disabled = true; s.textContent = "Отправляю…";
    try {
      var h = H(); h["Content-Type"] = "application/json";
      var r = await fetch("/api/support", { method: "POST", headers: h, body: JSON.stringify({ text: t }) });
      var a = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(a.error || "Ошибка");
      s.textContent = "Отправлено. Ответ появится здесь и в чате с ботом.";
      $("#sut").value = ""; load();
    } catch (e) { s.textContent = "Не получилось: " + e.message; }
    b.disabled = false;
  };

  new MutationObserver(function () {
    if (pg.innerHTML.indexOf('id="bal"') >= 0 && !pg.querySelector("#supbtn")) {
      var c = document.createElement("div");
      c.className = "card";
      c.innerHTML = '<b>Техническая поддержка</b><span class="pgd">Что-то не работает или есть вопрос? Напиши нам, переписка сохраняется здесь.</span><div class="row2"><button class="pb main" id="supbtn">Открыть диалог</button></div>';
            var bc = document.createElement("div");
      bc.className = "card";
      bc.innerHTML = '<b>Пополнить баланс</b><span class="pgd">Фото 30 ₽, видео 170 ₽. Любая сумма, оплата в чате с ботом.</span><div class="row2"><button class="pb main" id="buybtn">Пополнить баланс</button></div>';
      pg.insertBefore(bc, pg.querySelector(".lf"));
      pg.insertBefore(c, pg.querySelector(".lf"));
      $("#buybtn").onclick = function () { var u = "https://t.me/AI_Bratishka_AI_bot?start=buy"; if (tg && tg.openTelegramLink) tg.openTelegramLink(u); else window.open(u); };
      $("#supbtn").onclick = open;
    }
  }).observe(pg, { childList: true });
})();