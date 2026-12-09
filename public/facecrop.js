(function () {
  var f0 = window.fetch;
  var MP = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14";
  var MODEL = "https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite";
  var detP = null;

  function detector() {
    if (!detP) {
      detP = import(MP + "/vision_bundle.mjs").then(function (m) {
        return m.FilesetResolver.forVisionTasks(MP + "/wasm").then(function (v) {
          return m.FaceDetector.createFromOptions(v, { baseOptions: { modelAssetPath: MODEL }, runningMode: "IMAGE" });
        });
      }).catch(function () { return null; });
    }
    return detP;
  }

  function toast(t) {
    var d = document.createElement("div");
    d.textContent = t;
    d.style.cssText = "position:fixed;top:calc(env(safe-area-inset-top,0px) + 60px);left:50%;transform:translateX(-50%);z-index:200;background:#0d0b08;color:#f0bd4a;border:1px solid rgba(240,189,74,.5);border-radius:99px;padding:8px 16px;font-size:13px";
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 2500);
  }

  async function crop(blob) {
    var det = await Promise.race([detector(), new Promise(function (r) { setTimeout(function () { r(null); }, 9000); })]);
    if (!det) return null;
    var bmp = await createImageBitmap(blob);
    var cv = document.createElement("canvas");
    cv.width = bmp.width; cv.height = bmp.height;
    cv.getContext("2d").drawImage(bmp, 0, 0);
    var res = det.detect(cv);
    var faces = (res && res.detections) || [];
    if (!faces.length) return null;
    var b = faces.map(function (f) { return f.boundingBox; }).sort(function (a, c) { return c.width * c.height - a.width * a.height; })[0];
    var cx = b.originX + b.width / 2;
        var w = b.width * 2.1, h = b.height * 2.6;
    var left = Math.max(0, cx - w / 2), top = Math.max(0, b.originY - b.height * 0.65);
    var right = Math.min(cv.width, cx + w / 2), bottom = Math.min(cv.height, top + h);
    var cw = right - left, ch = bottom - top;
    if (cw < 120 || ch < 120) return null;
    var s = Math.min(1, 1280 / Math.max(cw, ch));
    var out = document.createElement("canvas");
    out.width = Math.round(cw * s); out.height = Math.round(ch * s);
    out.getContext("2d").drawImage(cv, left, top, cw, ch, 0, 0, out.width, out.height);
    return new Promise(function (r) { out.toBlob(r, "image/jpeg", 0.92); });
  }

  window.fetch = async function (u, o) {
    try {
      if (u === "/api/generate" && o && o.body instanceof FormData) {
        var p = String(o.body.get("prompt") || ""), ph = o.body.get("input_image_0");
        if (ph && ph.size && /identity reference/.test(p)) {
          var c = await crop(ph);
          if (c) { o.body.set("input_image_0", c, "face.jpg"); toast("Лицо выделено ✓"); }
        }
      }
    } catch (e) {}
    return f0.apply(this, arguments);
  };
})();