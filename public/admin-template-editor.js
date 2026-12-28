(function(){
"use strict";
var session=null,coverDrafts=new Map(),G={m:"Мужские",f:"Женские",u:"Универсальные"};
function node(tag,cls,text){var el=document.createElement(tag);if(cls)el.className=cls;if(text!==undefined)el.textContent=text;return el;}
function screen(show,pg,back){
  if(!window.__previewSafe)return;
  var catalog=window.BrTemplateCatalog,engine=window.BrTemplateDrafts;
  if(!catalog||!engine){show("Шаблоны",'<button class="back-link" id="te-back">‹ Управление</button><p class="pgd">Каталог не загрузился. Обнови страницу.</p>');pg.querySelector("#te-back").onclick=back;return;}
  if(!session){var items=catalog.read(),cats=catalog.categories(),store;try{store=localStorage;}catch{}session={items,cats,drafts:engine.open(store,items,cats),query:"",category:"",gender:"",draftOnly:false,limit:24};}
  var st=session,D=st.drafts,q=id=>pg.querySelector("#"+id);
  function option(select,value,label){var o=node("option",null,label);o.value=value;select.append(o);}
  function cover(t,cls){var box=node("div",cls),src=coverDrafts.get(t.id)||t.cover;if(src){var img=node("img");img.alt="";img.src=src;img.loading="lazy";img.onerror=()=>{img.remove();box.textContent="Без обложки";};box.append(img);}else box.textContent="Без обложки";return box;}
  function list(){
    show("Фотошаблоны",'<button class="back-link" id="te-back">‹ Управление</button><p class="pgd">Изменения сохраняются только в этом браузере как черновики. Публичный каталог не меняется.</p><div class="card te-filters"><input type="search" id="te-query" aria-label="Поиск шаблонов" placeholder="Название или категория"><div class="te-two"><label>Категория<select id="te-category"></select></label><label>Пол<select id="te-gender"></select></label></div><label class="ac-toggle te-check"><span>Только черновики</span><input type="checkbox" id="te-draft-only"></label><p class="pgd" id="te-count" role="status"></p></div><div id="te-list"></div><button class="pb te-more" id="te-more" hidden>Показать ещё</button>');
    q("te-back").onclick=back;var search=q("te-query"),cat=q("te-category"),gender=q("te-gender"),draftCheck=q("te-draft-only"),out=q("te-list"),more=q("te-more");
    search.value=st.query;option(cat,"","Все категории");st.cats.forEach(c=>option(cat,c,c));cat.value=st.category;option(gender,"","Все");Object.keys(G).forEach(g=>option(gender,g,G[g]));gender.value=st.gender;draftCheck.checked=st.draftOnly;
    function draw(){
      var query=st.query.trim().toLocaleLowerCase("ru"),filtered=st.items.filter(t=>{var v=D.get(t.id);return (!st.category||v.category===st.category)&&(!st.gender||v.gender===st.gender)&&(!st.draftOnly||D.has(t.id)||coverDrafts.has(t.id))&&(!query||(v.title+" "+v.category+" "+t.title).toLocaleLowerCase("ru").includes(query));});
      q("te-count").textContent=filtered.length+" из "+st.items.length+" · черновиков: "+D.count()+(D.ignored?" · устаревшие черновики пропущены":"");
      out.replaceChildren();
      for(var t of filtered.slice(0,st.limit)){var v=D.get(t.id),b=node("button","menu-row te-item");b.type="button";var copy=node("div","te-item-copy");copy.append(node("b",null,v.title),node("small",null,v.category+" · "+G[v.gender]));var badge=node("span","te-state",D.has(t.id)||coverDrafts.has(t.id)?(v.visible?"Черновик":"Скрытие"):"");b.append(cover(t,"te-thumb"),copy,badge);(function(template){b.onclick=()=>edit(template);})(t);out.append(b);}
      if(!filtered.length)out.append(node("p","empty","Шаблоны не найдены."));
      more.hidden=filtered.length<=st.limit;more.textContent="Показать ещё ("+Math.max(0,filtered.length-st.limit)+")";
    }
    function change(){st.query=search.value;st.category=cat.value;st.gender=gender.value;st.draftOnly=draftCheck.checked;st.limit=24;draw();}
    search.oninput=change;cat.onchange=gender.onchange=draftCheck.onchange=change;more.onclick=()=>{st.limit+=24;draw();};draw();
  }
  function edit(t){
    var v=D.get(t.id);
    show("Редактор шаблона",'<button class="back-link" id="te-back">‹ Фотошаблоны</button><div class="card te-preview"><div id="te-cover"></div><div class="te-preview-copy"><span id="te-preview-category"></span><h2 id="te-preview-title"></h2><p id="te-preview-type"></p><span id="te-preview-state"></span></div></div><div class="card te-form"><form id="te-form"><label>Название<input id="te-title" maxlength="100" required></label><div class="te-two"><label>Категория<select id="te-cat"></select></label><label>Пол<select id="te-sex"></select></label></div><div class="te-two"><label>Формат<select id="te-ratio"></select></label><label>Режим<select id="te-photo"><option value="photo">Из фото</option><option value="text">По тексту</option></select></label></div><label>Промпт<textarea id="te-prompt" rows="9" maxlength="4500" required></textarea><small id="te-length"></small></label><label class="te-check"><span>Показывать шаблон</span><input type="checkbox" id="te-visible"></label><label>Обложка для предпросмотра<input type="file" id="te-file" accept="image/jpeg,image/png,image/webp"><small>Только локальный предпросмотр. Фото не отправляется и исчезнет после перезагрузки.</small></label><button type="button" class="pb" id="te-cover-reset">Вернуть исходную обложку</button><button type="submit" class="pb main">Сохранить черновик</button><button type="button" class="pb" id="te-reset">Вернуть исходный шаблон</button><p class="pgd" id="te-note" role="status"></p></form></div>');
    var title=q("te-title"),cat=q("te-cat"),sex=q("te-sex"),ratio=q("te-ratio"),photo=q("te-photo"),prompt=q("te-prompt"),visible=q("te-visible"),file=q("te-file"),note=q("te-note");
    st.cats.forEach(c=>option(cat,c,c));Object.keys(G).forEach(g=>option(sex,g,G[g]));engine.RATIOS.forEach(r=>option(ratio,r,r||"Авто"));
    function assign(x){title.value=x.title;cat.value=x.category;sex.value=x.gender;ratio.value=x.ratio;photo.value=x.photo?"photo":"text";prompt.value=x.prompt;visible.checked=x.visible;}
    function get(){return {title:title.value,category:cat.value,gender:sex.value,ratio:ratio.value,photo:photo.value==="photo",prompt:prompt.value,visible:visible.checked};}
    function paint(){var x=get();q("te-preview-title").textContent=x.title||"Название";q("te-preview-category").textContent=x.category+" · "+G[x.gender];q("te-preview-type").textContent=(x.photo?"Из фото":"По тексту")+" · "+(x.ratio||"Авто");q("te-preview-state").textContent=x.visible?"Предпросмотр карточки":"Будет скрыт в черновике";q("te-length").textContent=x.prompt.length+" / 4500";}
    function paintCover(){q("te-cover").replaceChildren(cover(t,"te-main-cover"));q("te-cover-reset").disabled=!coverDrafts.has(t.id);}
    function dropCover(){var old=coverDrafts.get(t.id);if(old){URL.revokeObjectURL(old);coverDrafts.delete(t.id);}file.value="";paintCover();}
    var saved=JSON.stringify(v);assign(v);paint();paintCover();
    q("te-back").onclick=()=>{if(JSON.stringify(get())!==saved&&!window.confirm("Выйти без сохранения изменений?"))return;list();};
    q("te-form").oninput=paint;
    file.onchange=()=>{var f=file.files?.[0];if(!f)return;if(!["image/jpeg","image/png","image/webp"].includes(f.type)||f.size>5*1024*1024){note.textContent="Выбери JPEG, PNG или WebP до 5 МБ.";file.value="";return;}var old=coverDrafts.get(t.id);if(old)URL.revokeObjectURL(old);coverDrafts.set(t.id,URL.createObjectURL(f));paintCover();note.textContent="Обложка показана только на этом устройстве.";};
    q("te-cover-reset").onclick=dropCover;
    q("te-form").onsubmit=e=>{e.preventDefault();var r=D.save(t.id,get());if(!r.ok){note.textContent="Проверь название, категорию, формат и промпт (до 4500 символов).";return;}var x=D.get(t.id);assign(x);saved=JSON.stringify(x);paint();note.textContent=r.persisted?"Черновик сохранён в этом браузере. На сайте ничего не изменилось.":"Черновик сохранён только до перезагрузки: браузер не разрешил постоянное хранение.";};
    q("te-reset").onclick=()=>{if(!window.confirm("Удалить локальный черновик и вернуть исходные данные?"))return;var r=D.reset(t.id);dropCover();var x=D.get(t.id);assign(x);saved=JSON.stringify(x);paint();note.textContent=r.persisted?"Исходный шаблон восстановлен.":"Исходные данные восстановлены в сеансе; браузер не сохранил сброс.";};
  }
  list();
}
window.BrTemplateEditor={screen};
})();
