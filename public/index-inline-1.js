window.__previewSafe=location.hostname==="ai-bratishka-preview-safe.bratishka00057.workers.dev";

var q=function(s){return document.querySelectorAll(s)};
q(".chip").forEach(function(c){c.onclick=function(){q(".chip").forEach(function(x){x.classList.remove("on")});c.classList.add("on");var v=c.textContent;q(".tpl").forEach(function(t){t.hidden=v!=="Все"&&t.dataset.c!==v})}});
q(".mdl").forEach(function(m){m.onclick=function(){var s=m.parentNode.querySelectorAll(".mdl");s.forEach(function(x){x.classList.remove("on")});m.classList.add("on")}});
q("nav button").forEach(function(b){b.onclick=function(){q("nav button").forEach(function(x){x.classList.remove("on")});b.classList.add("on")}});
document.getElementById("sw").disabled=true;
document.getElementById("vs").textContent="Скоро";
document.querySelector(".ask input").disabled=true; document.querySelector(".ask button").disabled=true;
document.querySelector(".ask input").placeholder="Чат пока не подключён";
document.querySelectorAll("main .mdl").forEach(function(b){
 var name=b.querySelector("b").textContent;
 if(name==="Nano Banana"||name==="Редактор"){b.onclick=function(){document.querySelector('.hit[aria-label="Создать вау"]').click()}}
 else if(name==="Kling"){b.onclick=function(){document.querySelectorAll("nav button")[3].click()}}
 else {b.disabled=true; b.querySelector(".tag").textContent="Скоро"}
});
var pro=document.querySelector('.hit[aria-label="PRO"]');if(pro){pro.disabled=true;pro.setAttribute("aria-label","PRO — скоро");}
