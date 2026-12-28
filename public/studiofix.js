(function () {
  var $ = function (s) { return document.querySelector(s); };
  var studio = $("#studio");
  if (!studio) return;
  var hit = document.querySelector('.hit[aria-label="Создать вау"]');
  var fresh = true;
  if (hit) hit.addEventListener("click", function (e) { fresh = e.isTrusted; }, true);

  new MutationObserver(function () {
    if (studio.hidden) { window.__tpl=null; var pr=$("#prompt");if(pr)pr.value="";var clear=$("#clear-photo");if(clear)clear.click();return; }
    var r = $("#result"), a = $("#acts"), s = $("#status"), p = $("#photo"), pr = $("#prompt");
    if (r) { r.style.display = "none"; r.removeAttribute("src"); }
    if (a) a.hidden = true;
    if (s) s.textContent = "";
    if (p) { p.value = ""; p.dispatchEvent(new Event("change")); }
    if (fresh) {
      if (pr) pr.value = "";
      window.__tpl = null;
    } else if (s && window.__tpl && window.__tpl.photo) {
      s.textContent = "Выбери фото и нажми «Создать».";
    } else if (s) {
      s.textContent = "Нажми «Создать», чтобы повторить, или измени описание.";
    }
    if(window.__previewSafe){var go=$("#go");if(go)go.disabled=true;if(s)s.textContent="Тестовая версия: генерация отключена, списаний нет.";}
    fresh = true;
  }).observe(studio, { attributes: true, attributeFilter: ["hidden"] });
})();
