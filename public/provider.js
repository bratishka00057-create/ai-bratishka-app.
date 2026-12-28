(function () {
  /* 1 = шаблоны пишутся как «новое фото по лицу»; 0 = запрос уходит без переделки */
  var MODE = 1;

  var f0 = window.fetch;
  var $ = function (s) { return document.querySelector(s); };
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
  /* Optional second reference. Invalid or pending selection cannot silently disappear. */
  var pv = $("#prev"), ph2 = null, lb2 = null, second = window.BrUpload.selection();
  if(pv){
    var box=document.createElement("div");
    box.innerHTML='<label class="file" style="margin-top:12px!important"><input type="file" id="photo2" accept="image/jpeg,image/png,image/webp"><span id="fname2">＋ Второе фото: в полный рост</span></label><button type="button" class="pb clear-photo" id="clear-photo2" hidden>Удалить второе фото</button><p class="pgd" id="photo2-feedback" role="status">Необязательно, если шаблон не требует два фото.</p>';
    pv.parentNode.insertBefore(box,$("#photo-feedback").nextSibling);
    ph2=$("#photo2");lb2=$("#fname2");
    function drawSecond(){
      var state=second.get();
      lb2.textContent=state.pending?"Проверяем второе фото…":state.file?"Второе фото выбрано ✓":"＋ Второе фото: в полный рост";
      $("#clear-photo2").hidden=!state.file&&!state.pending&&!state.error;
      $("#photo2-feedback").textContent=state.error|| (state.pending?"Проверяем файл…":"Необязательно, если шаблон не требует два фото.");
    }
    function clearSecond(){second.clear();ph2.value="";drawSecond();}
    ph2.addEventListener("change",async function(){var work=second.choose(ph2.files[0]);drawSecond();await work;drawSecond();});
    $("#clear-photo2").onclick=clearSecond;
    var studio=$("#studio");
    if(studio)new MutationObserver(function(){clearSecond();}).observe(studio,{attributes:true,attributeFilter:["hidden"]});
  }

  function ratioFor(p) {
    if (/\[RAW\]/.test(p)) return /3:4|вертикальн/i.test(p) ? "3:4" : /4:3/.test(p) ? "4:3" : "";
    if (/identity reference/.test(p)) return "3:4";
    if (/car as the reference/.test(p)) return "4:3";
    if (/product reference/.test(p)) return "1:1";
    if (/reference for every person/.test(p)) return "4:3";
    return "";
  }

  function rewrite(p) {
    if (p.indexOf("[RAW]") >= 0) {
      p = p.replace(/^Edit the supplied photograph\.[\s\S]*?User instruction:\s*/, "");
      return p.replace("[RAW]", "").trim();
    }
    if (!MODE) return p;
    if (!/identity reference|as the reference|product reference/.test(p)) return p;
    p = p.replace(/^Edit the supplied photograph\.[\s\S]*?User instruction:\s*/, "");
    var m;
    if ((m = p.match(/^Use the supplied photo as the identity reference:[^.]*\.\s*/))) {
      return "Создай реалистичную вертикальную фотографию человека с загруженных фотографий. Максимально точно сохрани его лицо: черты, пол, возраст, причёску, бороду, телосложение и естественную текстуру кожи, без подмены и ретуши. Одежда, поза, фон и предметы с загруженных фотографий не сохраняются: человек одет, расположен и освещён так, как описано в сцене. Кадр: средний план по пояс или в три четверти, человек занимает примерно половину высоты кадра, это не крупный план лица и не селфи. Одежда у человека должна быть новой и подходить сцене, никогда не одежда с загруженных фото. Реалистичная съёмка на камеру смартфона, естественный свет, реалистичные текстуры, без фильтров и ИИ-глянца. Сцена: " + p.slice(m[0].length);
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

  window.fetch = async function (u, o) {
    if (u !== "/api/generate") return f0.apply(this, arguments);
    if(window.__previewSafe)return json({error:"Генерация отключена в Preview."},503);
    try {
      if (o && o.body instanceof FormData) {
        var pp = String(o.body.get("prompt") || ""), rt = ratioFor(pp);
        var f2=second.requireReady();
        if (/\[RAW\]/.test(pp) && /двум загруженным/.test(pp) && !f2) {
          return json({ error: "Для этого шаблона нужны два фото: первое с лицом крупно, второе в полный рост. Добавь второе фото ниже." }, 400);
        }
        o.body.set("prompt", rewrite(pp));
        if (rt && !o.body.get("ratio")) o.body.set("ratio", rt);
        if(f2){if(!o.body.get("input_image_0"))throw Error("Сначала выбери первое фото.");var prepared=(await window.BrUpload.prepare(f2)).blob;window.BrUpload.checkPair(o.body.get("input_image_0"),prepared);o.body.set("input_image_1",prepared,"photo2.jpg");}
      }
    } catch (err) {return json({error:err.message||"Не удалось подготовить фото."},400);}
    var hdr = { "X-Telegram-Init-Data": (o && o.headers && o.headers["X-Telegram-Init-Data"]) || "" };
    var r = await f0.apply(this, arguments);
    var a;
    try { a = await r.clone().json(); } catch (e) { return r; }
    if (!r.ok || !a.task) return r;
    var initial=$("#status");if(initial&&a.status==="queued")initial.textContent="Запрос в очереди. Следи за статусом в Истории.";
    var t0 = Date.now();
    while (Date.now() - t0 < 180000) {
      await sleep(6000);
      var s;
      try { s = await f0("/api/task?id=" + encodeURIComponent(a.task), { headers: hdr }); } catch (e) { continue; }
      var ct = s.headers.get("Content-Type") || "";
      if (ct.indexOf("application/json") === 0) {
        var j = await s.json().catch(function () { return {}; });
        var status=$("#status");
        if(status&&["preparing","queued","starting","running"].includes(j.status))status.textContent=({preparing:"Подготовка фото…",queued:"Запрос в очереди. Следи за статусом в Истории.",starting:"Запускаем генерацию…",running:"Нейросеть создаёт фото…"})[j.status];
        if(j.status==="uncertain")return json({queued:true,message:"Задача требует сверки с поставщиком. Не запускай повторно — проверь Историю или напиши в поддержку."},202);
        if (j.status === "failed") return json({ error: j.error || "Не удалось создать изображение." }, 500);
        if (j.status === "succeeded" && j.error) return json({error:j.error+" Проверь Историю."}, 503);
        continue;
      }
      if (!s.ok) continue;
      var blob = await s.blob();
      return json({ image: await b64(blob), type:blob.type, left: a.left });
    }
    return json({queued:true,message:"Запрос принят и может ещё выполняться. Проверь Историю чуть позже, не запускай повторно."},202);
  };
})();
