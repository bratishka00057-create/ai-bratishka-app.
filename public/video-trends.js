(function () {
  var filters=document.getElementById("video-trend-filters"),list=document.getElementById("video-trend-list"),empty=document.getElementById("video-trend-empty");
  if(!filters||!list||!empty)return;
  var categories=["Все","Кино","Музыка","Reels","Реклама","AI-аватары"];
  // Add only reviewed, authorized local video files. No fake previews or effect cards.
  // Entry: {title, category, src: "/video-trends/example.mp4", poster: "/video-trends/example.jpg"}
  var trends=[{title:"Тачка из дыма",src:"/video-trends/tachka-iz-dyma.mp4",poster:"/video-trends/tachka-iz-dyma.jpg",landscape:true}];
  var selected="Все";
  function draw(){
    filters.querySelectorAll("button").forEach(function(b){var active=b.dataset.category===selected;b.classList.toggle("on",active);b.setAttribute("aria-pressed",String(active));});
    var matches=trends.filter(function(t){return selected==="Все"||t.category===selected;});
    list.replaceChildren();list.hidden=matches.length===0;empty.hidden=matches.length!==0;
    empty.textContent=trends.length?"В этой категории пока нет роликов.":"Видеопримеры пока не добавлены.";
    matches.forEach(function(t){
      var card=document.createElement("figure");card.className="video-trend-card"+(t.landscape?" video-trend-landscape":"");
      var clip=document.createElement("video");clip.controls=true;clip.playsInline=true;clip.muted=false;clip.defaultMuted=false;clip.preload="none";clip.src=t.src;if(t.poster)clip.poster=t.poster;clip.setAttribute("aria-label",t.title);
      var title=document.createElement("figcaption");title.textContent=t.title;card.append(clip,title);list.appendChild(card);
    });
  }
  categories.forEach(function(category){
    var b=document.createElement("button");b.type="button";b.className="chip";b.dataset.category=category;b.textContent=category;
    b.addEventListener("click",function(){selected=category;draw();});filters.appendChild(b);
  });
  draw();
})();
