(function () {
  var f0 = window.fetch;
  var sleep = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };
  function json(o, status) { return new Response(JSON.stringify(o), { status: status || 200, headers: { "Content-Type": "application/json" } }); }
  function b64(blob) {
    return new Promise(function (res, rej) {
      var fr = new FileReader();
      fr.onload = function () { res(String(fr.result).split(",")[1]); };
      fr.onerror = rej;
      fr.readAsDataURL(blob);
    });
  }
  window.fetch = function (u, o) {
    if (u !== "/api/generate") return f0.apply(this, arguments);
    try {
      if (o && o.body instanceof FormData) {
        var pp = String(o.body.get("prompt") || "");
        if (pp.indexOf("identity reference") >= 0 && pp.indexOf("IMPORTANT") < 0) {
          o.body.set("prompt", pp + " IMPORTANT: fully transform the scene as described. Replace the original clothing, pose, accessories, props and background with the new ones. Only the person's face, hairstyle and skin tone must stay exactly the same.");
        }
      }
    } catch (err) {}
        var hdr = { "X-Telegram-Init-Data": (o && o.headers && o.headers["X-Telegram-Init-Data"]) || "" };
    return f0.apply(this, arguments).then(async function (r) {
      var a;
      try { a = await r.clone().json(); } catch (e) { return r; }
      if (!r.ok || !a.task) return r;
      var t0 = Date.now();
      while (Date.now() - t0 < 180000) {
        await sleep(3500);
        var s;
        try { s = await f0("/api/task?id=" + encodeURIComponent(a.task), { headers: hdr }); } catch (e) { continue; }
        var ct = s.headers.get("Content-Type") || "";
        if (ct.indexOf("application/json") === 0) {
          var j = await s.json().catch(function () { return {}; });
          if (j.status === "failed") return json({ error: j.error || "Не удалось создать изображение." }, 500);
          continue;
        }
        if (!s.ok) continue;
        var blob = await s.blob();
        return json({ image: await b64(blob), left: a.left });
      }
      return json({ error: "Создание заняло слишком долго. Проверь Историю чуть позже или попробуй снова." }, 504);
    });
  };
})();