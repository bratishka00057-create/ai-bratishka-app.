(function () {
  var tg = window.Telegram && Telegram.WebApp;
  var $ = function (s) { return document.querySelector(s); };
  var pg = $(".pg");
  if (!pg) return;

  var m = document.createElement("div"); m.className = "cm"; m.hidden = true;
  m.innerHTML = '<div class="box"><h3>Техническая поддержка</h3>' +
    '<p>Опиши проблему: что ты делал и что пошло не так. Ответ придёт в чат с ботом.</p>' +
    '<textarea id="sut" maxlength="1000" style="width:100%;height:110px;background:#050505;color:#f6f1e7;border:1px solid rgba(240,189,74,.4);border-radius:14px;padding:12px;font:inherit;font-size:16px;resize:none"></textarea>' +
    '<p id="sus" style="margin-top:8px;color:#f0bd4a"></p>' +
    '<button class="ok" id="suo">Отправить</button>' +
    '<button class="lk" id="suc" style="width:100%;padding:12px;margin:6px 0 0">Закрыть</button>' +
    '<p style="margin-top:6px;font-size:12px">Или напиши на jonni00057@yandex.ru</p></div>';
  document.body.appendChild(m);
  $("#suc").onclick = function () { m.hidden = true; };
  $("#suo").onclick = async function () {
    var t = $("#sut").value.trim(), s = $("#sus"), b = this;
    if (t.length < 5) { s.textContent = "Напиши чуть подробнее."; return; }
    b.disabled = true; s.textContent = "Отправляю…";
    try {
      var r = await fetch("/api/support", { method: "POST", headers: { "X-Telegram-Init-Data": (tg && tg.initData) || "", "Content-Type": "application/json" }, body: JSON.stringify({ text: t }) });
      var a = await r.json().catch(function () { return {}; });
      if (!r.ok) throw new Error(a.error || "Ошибка");
      s.textContent = "Отправлено. Ответим в чате с ботом.";
      $("#sut").value = "";
    } catch (e) { s.textContent = "Не получилось: " + e.message; }
    b.disabled = false;
  };

  new MutationObserver(function () {
    if (pg.innerHTML.indexOf('id="bal"') >= 0 && !pg.querySelector("#supbtn")) {
      var c = document.createElement("div");
      c.className = "card";
      c.innerHTML = '<b>Техническая поддержка</b><span class="pgd">Что-то не работает или есть вопрос? Напиши нам, ответим в чате с ботом.</span><div class="row2"><button class="pb main" id="supbtn">Написать в поддержку</button></div>';
      pg.insertBefore(c, pg.querySelector(".lf"));
      $("#supbtn").onclick = function () { m.hidden = false; $("#sus").textContent = ""; };
    }
  }).observe(pg, { childList: true });
})();