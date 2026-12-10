(function () {
  /* 1 = шаблоны пишутся как «новое фото по лицу» (версия, давшая костюм)
     0 = как при первом подключении: запрос уходит без переделки */
  var MODE = 1;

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

  function rewrite(p) {
    if (!MODE) return p;
    if (!/identity reference|as the reference|product reference/.test(p)) return p;
    p = p.replace(/^Edit the supplied photograph\.[\s\S]*?User instruction:\s*/, "");
    var m;
    if ((m = p.match(/^Use the supplied photo as the identity reference:[^.]*\.\s*/))) {
          return "Edit this photo. Keep the person's face, hairstyle, beard and skin tone exactly as they are. Change everything else in two steps. Step 1: remove ALL clothing and jewelry the person is wearing in the photo (including the shirt, hoodie, jacket and any chain or necklace) and dress the person in the outfit described in the scene below; if the scene does not describe an outfit, choose clothing that fits the scene and is clearly different from the photo. Step 2: replace the background, pose and props with the scene. Scene: " + p.slice(m[0].length);
    }
    if ((m = p.match(/^Use the supplied photo of the car as the reference:[^.]*\.\s*/))) {
      return "Create a brand-new photograph of the exact same car from the reference (same model, body shape, color and wheels). Place it in a completely new setting. Scene: " + p.slice(m[0].length);
    }
    if ((m = p.match(/^Use the supplied photo as the product reference:[^.]*\.\s*/))) {
      return "Create a brand-new product photograph of the exact same product from the reference (same shape, color, material, labels and details). Everything else is new. Scene: " + p.slice(m[0].length);
    }
    if ((m = p.match(/^Use the supplied photo as the reference for every person:[^.]*\.\s*/))) {
      return "Create a brand-new photograph with all the people from the reference. Each person's face, hairstyle and skin tone must look exactly like in the reference. Clothing, poses, props and background are new. Scene: " + p.slice(m[0].length);
    }
    return p;
  }

  window.fetch = function (u, o) {
    if (u !== "/api/generate") return f0.apply(this, arguments);
    try {
      if (o && o.body instanceof FormData) o.body.set("prompt", rewrite(String(o.body.get("prompt") || "")));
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