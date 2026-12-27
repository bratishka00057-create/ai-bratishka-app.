(function(){
  "use strict";
  var tg=window.Telegram&&window.Telegram.WebApp;
  if(tg&&tg.initData){try{tg.ready();}catch(e){}}
  // Only actual clicks; light Telegram haptic, or a supported browser fallback.
  function haptic(){
    try{
      if(tg&&tg.initData&&tg.HapticFeedback&&(!tg.isVersionAtLeast||tg.isVersionAtLeast("6.1"))){
        tg.HapticFeedback.impactOccurred("light");return;
      }
    }catch(e){}
    try{if(typeof navigator.vibrate==="function")navigator.vibrate(12);}catch(e){}
  }
  document.addEventListener("click",function(e){
    if(!e.isTrusted)return;
    var b=e.target.closest("button");
    if(b&&!b.disabled&&b.getAttribute("aria-disabled")!=="true")haptic();
  },true);
  var trends=[
    {name:"Альпийская ночь",category:"Кино",cover:"alpine-night.jpg"},
    {name:"Вечером на гелике",category:"Reels",cover:"evening-g-class.jpg"},
    {name:"За мной на каток",category:"Музыка",cover:"follow-me-ice-rink.jpg"},
    {name:"Свой самолёт",category:"Реклама",cover:"private-jet.jpg"},
    {name:"Зимняя нежность",category:"AI-аватары",cover:"winter-tenderness.jpg"}
  ];
  var photos=[
    {name:"Русская зима",g:"f",cover:"russian-winter.jpg"},
    {name:"Вечером на гелике",g:"m",cover:"evening-g-class.jpg"},
    {name:"Зимняя нежность",g:"f",cover:"winter-tenderness.jpg"},
    {name:"Мерседес у дома",g:"m",cover:"mercedes-at-home.jpg"},
    {name:"Альпийская ночь",g:"f",cover:"alpine-night.jpg"},
    {name:"Свой самолёт",g:"m",cover:"private-jet.jpg"},
    {name:"Морозный шик",g:"f",cover:"frosty-chic.jpg"},
    {name:"Уютный дом в горах",g:"m",cover:"mountain-chalet.jpg"},
    {name:"Бургунди на снегу",g:"f",cover:"burgundy-in-the-snow.jpg"},
    {name:"Зимняя Москва",g:"m",cover:"winter-moscow.jpg"}
  ];
  var trend="Все",gender="Все",limit=4,favOnly=false,favorites=new Set(),query="";
  var $=function(id){return document.getElementById(id);};
  function el(tag,cls,txt){var x=document.createElement(tag);if(cls)x.className=cls;if(txt)x.textContent=txt;return x;}
  function cover(file){var img=el("img");img.src="/template-covers/"+file;img.alt="";img.loading="lazy";return img;}
  function dialog(name,file,type){
    $("detail-title").textContent=name;
    $("detail-img").hidden=!file;if(file)$("detail-img").src="/template-covers/"+file;
    $("detail-text").textContent=type==="trend"?"Концепт оформления видеокарточки. Ролик ещё не добавлен.":"Это демонстрационный макет. Генерации и платежи не выполняются.";
    $("detail").showModal();
  }
  function drawTrends(){
    var list=$("trend-strip");list.replaceChildren();
    var items=trends.filter(function(t){return trend==="Все"||t.category===trend;});
    items.forEach(function(t){var b=el("button","trend-card");b.appendChild(cover(t.cover));var title=el("span","trend-bottom");title.append(el("strong","",t.name),el("span","",t.category));b.appendChild(title);b.onclick=function(){dialog(t.name,t.cover,"trend");};list.appendChild(b);});
  }
  function drawPhotos(){
    var list=$("photo-grid");list.replaceChildren();
    var items=photos.filter(function(t){return (gender==="Все"||t.g===gender)&&(!favOnly||favorites.has(t.name))&&t.name.toLowerCase().includes(query);});
    items.slice(0,limit).forEach(function(t){var tile=el("article","tile"),b=el("button","photo-card"),title=el("span","photo-title");b.appendChild(cover(t.cover));title.append(el("b","",t.name),el("small","","Из фото"));b.appendChild(title);b.onclick=function(){dialog(t.name,t.cover);};var star=el("button","star",favorites.has(t.name)?"★":"☆");star.setAttribute("aria-pressed",String(favorites.has(t.name)));star.setAttribute("aria-label","Избранное: "+t.name);star.onclick=function(){if(favorites.has(t.name))favorites.delete(t.name);else favorites.add(t.name);drawPhotos();};tile.append(b,star);list.appendChild(tile);});
    if(!items.length)list.appendChild(el("div","empty","В демонстрационном макете нет карточек по этим фильтрам."));
    $("more").hidden=items.length<=limit;
  }
  function bindFilters(selector,key,action){document.querySelectorAll(selector).forEach(function(button){button.onclick=function(){document.querySelectorAll(selector).forEach(function(x){x.classList.toggle("active",x===button);x.setAttribute("aria-pressed",String(x===button));});action(button.dataset[key]);};});}
  bindFilters("[data-trend]","trend",function(value){trend=value;drawTrends();});
  bindFilters("[data-gender]","gender",function(value){gender=value;limit=4;drawPhotos();});
  $("query").oninput=function(){query=this.value.trim().toLowerCase();limit=4;drawPhotos();};
  $("fav-filter").onclick=function(){favOnly=!favOnly;this.setAttribute("aria-pressed",String(favOnly));this.textContent=favOnly?"♥ Избранное":"♡ Избранное";drawPhotos();};
  $("more").onclick=function(){limit+=4;drawPhotos();};
  document.querySelectorAll("[data-dialog]").forEach(function(b){b.onclick=function(){dialog(b.dataset.dialog);};});
  document.querySelectorAll("[data-nav]").forEach(function(b){b.onclick=function(){var target=b.dataset.nav;if(target==="home"||target==="trends"){$(target).scrollIntoView();document.querySelectorAll("[data-nav]").forEach(function(n){n.classList.toggle("nav-active",n===b);});}else dialog(target);};});
  $("close").onclick=$("done").onclick=function(){$("detail").close();};
  drawTrends();drawPhotos();
})();
