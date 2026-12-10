(function () {
  var f0 = window.fetch;
  var MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
  var MODEL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
  var detP = null, lastErr = "";

  function detector() {
    if (!detP) {
      detP = import(MP + "/vision_bundle.mjs").then(function (m) {
        return m.FilesetResolver.forVisionTasks(MP + "/wasm").then(function (v) {
          return m.FaceDetector.createFromOptions(v, { baseOptions: { modelAssetPath: MODEL }, runningMode: "IMAGE" });
        });
      }).catch(function (e) { lastErr = String(e && e.message || e).slice(0, 80); detP = null; return null; });
    }
    return detP;
  }

  /* возвращает { blob } или { why } */
  async function crop(blob) {
    var det = await Promise.race([detector(), new Promise(function (r) { setTimeout(function () { r(null); }, 12000); })]);
    if (!det) return { why: "Поиск лиц не загрузился" + (lastErr ? " (" + lastErr + ")" : "") };
    try {
      var bmp = await createImageBitmap(blob);
      var cv = document.createElement("canvas");
      cv.width = bmp.width; cv.height = bmp.height;
      cv.getContext("2d").drawImage(bmp, 0, 0);
      var res = det.detect(cv);
      var faces = (res && res.detections) || [];
      if (!faces.length) return { why: "Лицо на фото не найдено" };
      var b = faces.map(function (f) { return f.boundingBox; }).sort(function (a, c) { return c.width * c.height - a.width * a.height; })[0];
      var cx = b.originX + b.width / 2;
            var w = b.width * 1.7, h = b.height * 1.65;
      var left = Math.max(0, cx - w / 2), top = Math.max(0, b.originY - b.height * 0.55);
      var right = Math.min(cv.width, cx + w / 2), bottom = Math.min(cv.height, top + h);
      var cw = right - left, ch = bottom - top;
      if (cw < 120 || ch < 120) return { why: "Лицо на фото слишком маленькое" };
      var s = Math.min(1, 1280 / Math.max(cw, ch));
      var out = document.createElement("canvas");
      out.width = Math.round(cw * s); out.height = Math.round(ch * s);
      out.getContext("2d").drawImage(cv, left, top, cw, ch, 0, 0, out.width, out.height);
      var bl = await new Promise(function (r) { out.toBlob(r, "image/jpeg", 0.92); });
      return { blob: bl };
    } catch (e) {
      return { why: "Ошибка обработки: " + String(e && e.message || e).slice(0, 60) };
    }
  }

  /* бесплатная проверка сразу после выбора фото */
  function ui() {
    var ph = document.getElementById("photo"), pv = document.getElementById("prev");
    if (!ph || !pv) return;
    var s = document.createElement("p");
    s.id = "fcs"; s.style.cssText = "color:#f0bd4a;font-size:13px;text-align:center;margin-top:8px;display:none";
    var th = document.createElement("img");
    th.style.cssText = "display:none;margin:8px auto 0;max-height:120px;border-radius:12px;border:1px solid rgba(240,189,74,.5)";
    pv.parentNode.insertBefore(s, pv.nextSibling);
    s.parentNode.insertBefore(th, s.nextSibling);
    ph.addEventListener("change", async function () {
      var f = this.files && this.files[0];
      th.style.display = "none"; s.style.display = f ? "block" : "none";
      if (!f) return;
      s.textContent = "Проверяю лицо на фото…";
      var r = await crop(f);
      if (r.blob) {
        th.src = URL.createObjectURL(r.blob); th.style.display = "block";
        s.textContent = "Лицо найдено ✓ Для шаблонов с лицом будет использован этот фрагмент.";
      } else {
        s.textContent = r.why + ". Шаблоны отправят фото целиком.";
      }
    });
  }
  ui();

  window.fetch = async function (u, o) {
    try {
      if (u === "/api/generate" && o && o.body instanceof FormData) {
        var p = String(o.body.get("prompt") || ""), ph = o.body.get("input_image_0");
        if (ph && ph.size && /identity reference/.test(p)) {
          var c = await crop(ph);
          if (c.blob) o.body.set("input_image_0", c.blob, "face.jpg");
        }
      }
    } catch (e) {}
    return f0.apply(this, arguments);
  };
})();