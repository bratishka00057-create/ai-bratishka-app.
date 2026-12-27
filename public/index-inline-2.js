(function(){
var tg=window.Telegram&&Telegram.WebApp;if(tg){tg.ready();tg.expand();tg.setHeaderColor("#050505");tg.setBackgroundColor("#050505");if(tg.disableVerticalSwipes)tg.disableVerticalSwipes()}
var $=function(i){return document.getElementById(i)},file=null,blob=null,busy=false;
function open(t){$("studio").hidden=false;if(t)$("prompt").value=t;window.scrollTo(0,0)}
document.querySelector('.hit[aria-label="Создать вау"]').onclick=function(){open()};
q(".tpl").forEach(function(b){b.addEventListener("click",function(){open("Стиль «"+b.querySelector(".cap").firstChild.textContent+"»: ")})});
$("sback").onclick=function(){$("studio").hidden=true};
$("photo").onchange=function(){file=this.files[0]||null;$("fname").textContent=file?"Фото выбрано ✓":"＋ Выбрать фото";var p=$("prev");if(file){p.src=URL.createObjectURL(file);p.style.display="block"}else p.style.display="none"};
function prep(f){return createImageBitmap(f).then(function(b){var s=Math.min(1,1536/Math.max(b.width,b.height)),c=document.createElement("canvas");c.width=Math.round(b.width*s);c.height=Math.round(b.height*s);c.getContext("2d").drawImage(b,0,0,c.width,c.height);var o=Math.min(1,1024/Math.max(b.width,b.height)),w=Math.max(256,Math.round(b.width*o/16)*16),h=Math.max(256,Math.round(b.height*o/16)*16);return new Promise(function(r){c.toBlob(function(x){r({blob:x,w:w,h:h})},"image/jpeg",.9)})})}
$("go").onclick=async function(){
if(busy)return;var t=$("prompt").value.trim(),st=$("status");
if(!t){st.textContent="Напиши, что нужно создать или изменить.";return}
if(!tg||!tg.initData){st.textContent="Открой студию через Telegram-бота.";return}
busy=true;this.disabled=true;$("result").style.display="none";$("acts").hidden=true;st.textContent="✨ Отправляю запрос…";
try{var d=new FormData(),p=t;
if(file){p="Edit the supplied photograph. Preserve the person's identity, face, hairstyle, body proportions and clothing. Change only what the user requests. Photorealistic. User instruction: "+t;var r=await prep(file);d.append("input_image_0",r.blob,"photo.jpg");d.append("width",r.w);d.append("height",r.h)}else{d.append("width","1024");d.append("height","1024")}
d.append("prompt",p);
var res=await fetch("/api/generate",{method:"POST",headers:{"X-Telegram-Init-Data":tg.initData,"X-Generation-Id":crypto.randomUUID()},body:d}),a=await res.json();
if(a.queued){st.textContent=a.message||"Запрос принят. Следи за статусом в Истории.";}else{
if(!res.ok||!a.image)throw new Error(a.error||"Ошибка генерации");
var bin=atob(a.image),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
blob=new Blob([u],{type:window.BrMedia.validType(a.type,"photo")?a.type:"image/png"});$("result").src=URL.createObjectURL(blob);$("result").style.display="block";$("acts").hidden=false;st.textContent="✨ Готово!"}
}catch(e){st.textContent="Не получилось: "+e.message}
busy=false;this.disabled=false};
$("dl").onclick=function(){if(!blob)return;var l=document.createElement("a");l.href=URL.createObjectURL(blob);l.download=window.BrMedia.fileName(blob.type);document.body.appendChild(l);l.click();l.remove()};
$("sh").onclick=async function(){if(!blob)return;var f=new File([blob],window.BrMedia.fileName(blob.type),{type:blob.type});try{if(navigator.canShare&&navigator.canShare({files:[f]}))await navigator.share({files:[f]});else $("status").textContent="Нажми «Скачать»."}catch(e){}};
})();
