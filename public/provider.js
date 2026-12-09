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

  /* формат кадра по типу шаблона */
  function ratioFor(p) {
    if (/identity reference/.test(p)) return "3:4";
    if (/car as the reference/.test(p)) return "4:3";
    if (/product reference/.test(p)) return "1:1";
    if (/reference for every person/.test(p)) return "4:3";
    return "";
  }

  /* Шаблонные промты: убираем «сохрани одежду» от студии и пишем как новое фото по лицу */
  function rewrite(p) {
    var isTpl = /identity reference|as the reference|product reference/.test(p);
    if (!isTpl) return p;
    p = p.replace(/^Edit the supplied photograph\.[\s\S]*?User instruction:\s*/, "");
    var m;
    if ((m = p.match(/^Use the supplied photo as the identity reference:[^.]*\.\s*/))) {
      return "Create a brand-new vertical portrait photograph. Use the reference image ONLY for the person's face, facial features, skin tone and hairstyle, which must be an exact, photorealistic match to the person in the reference: same face shape, eyes, eyebrows, nose, lips, beard and hairline, with no beautifying, slimming or age change. The clothing, pose, props, background and lighting of the reference photo must NOT be kept: dress the person in the outfit that fits this scene. Composition: waist-up medium shot, the person large in the frame and clearly the main subject, natural proportions, no stretching or distortion. Scene: " + p.slice(m[0].length);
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
      if (o && o.body instanceof FormData) {
        var pp = String(o.body.get("prompt") || ""), rt = ratioFor(pp);
        o.body.set("prompt", rewrite(pp));
        if (rt) o.body.set("ratio", rt);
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