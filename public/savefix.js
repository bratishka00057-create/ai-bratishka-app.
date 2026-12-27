(function () {
  var tg = window.Telegram && Telegram.WebApp;
  function toast(t) {
    var d = document.createElement("div");
    d.textContent = t;
    d.style.cssText = "position:fixed;top:calc(env(safe-area-inset-top,0px) + 60px);left:50%;transform:translateX(-50%);z-index:200;max-width:90%;text-align:center;background:#0d0b08;color:#f0bd4a;border:1px solid rgba(240,189,74,.5);border-radius:18px;padding:10px 16px;font-size:13px";
    document.body.appendChild(d);
    setTimeout(function () { d.remove(); }, 3500);
  }
  async function saveToChat(blob) {
    var b=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    var eq=function(offset,seq){return seq.every(function(v,i){return b[offset+i]===v;});};
    var type=eq(0,[255,216,255])?"image/jpeg":eq(0,[137,80,78,71,13,10,26,10])?"image/png":eq(0,[82,73,70,70])&&eq(8,[87,69,66,80])?"image/webp":"";
    if(!type){toast("Неизвестный формат фотографии.");return;}
    if(blob.type!==type)blob=blob.slice(0,blob.size,type);
    var fd = new FormData();
    fd.append("file", blob, window.BrMedia.fileName(blob.type));
    toast("Отправляю в чат с ботом…");
    return fetch("/api/sendfile", { method: "POST", headers: { "X-Telegram-Init-Data": (tg && tg.initData) || "" }, body: fd })
      .then(function (r) { return r.json().catch(function () { return {}; }); })
      .then(function (a) { toast(a.ok ? "Готово ✓ Фото в чате с ботом: нажми на него и выбери «Сохранить»" : "Не получилось: " + (a.error || "ошибка")); })
      .catch(function () { toast("Не получилось отправить. Проверь интернет."); });
  }
  window.__saveToChat = saveToChat;

  var dl = document.getElementById("dl");
  if (dl) {
    var nd = dl.cloneNode(true);
    dl.parentNode.replaceChild(nd, dl);
    nd.textContent = "Сохранить";
    nd.addEventListener("click", async function () {
      var r = document.getElementById("result");
      if (!r || !r.src) return;
      try { saveToChat(await (await fetch(r.src)).blob()); } catch (e) { toast("Не получилось"); }
    });
  }
})();