(function(){
var tg=window.Telegram&&Telegram.WebApp;if(tg){tg.ready();tg.expand();tg.setHeaderColor("#050505");tg.setBackgroundColor("#050505");if(tg.disableVerticalSwipes)tg.disableVerticalSwipes()}
var $=function(i){return document.getElementById(i)},files=window.BrUpload.selection(),sourceURL=null,resultURL=null,blob=null,busy=false;
function open(t){$("studio").hidden=false;if(t)$("prompt").value=t;window.scrollTo(0,0)}
document.querySelector('.hit[aria-label="Создать вау"]').onclick=function(){open()};
q(".tpl").forEach(function(b){b.addEventListener("click",function(){open("Стиль «"+b.querySelector(".cap").firstChild.textContent+"»: ")})});
$("sback").onclick=function(){$("studio").hidden=true};
function drawPhoto(){
var state=files.get(),p=$("prev");
if(sourceURL){URL.revokeObjectURL(sourceURL);sourceURL=null;}
p.removeAttribute("src");p.style.display="none";
if(state.file){sourceURL=URL.createObjectURL(state.file);p.src=sourceURL;p.style.display="block";}
$("fname").textContent=state.pending?"Проверяем фото…":state.file?"Фото выбрано ✓":"＋ Выбрать фото";
$("clear-photo").hidden=!state.file&&!state.pending&&!state.error;
$("photo-feedback").textContent=state.error|| (state.pending?"Проверяем файл…":"JPEG, PNG или WebP · до 10 МБ.");
}
$("photo").onchange=async function(){var f=this.files[0];if(!f){files.clear();drawPhoto();return;}var work=files.choose(f);drawPhoto();await work;drawPhoto();};
$("clear-photo").onclick=function(){files.clear();$("photo").value="";drawPhoto();};
function clearResult(){if(resultURL){URL.revokeObjectURL(resultURL);resultURL=null;}blob=null;$("result").removeAttribute("src");$("result").style.display="none";$("acts").hidden=true;}
$("sback").addEventListener("click",function(){ $("clear-photo").click();clearResult();});
$("go").onclick=async function(){
if(window.__previewSafe||busy)return;var t=$("prompt").value.trim(),st=$("status");
if(!t&&!window.__tpl){st.textContent="Напиши, что нужно создать или изменить.";return}
if(!tg||!tg.initData){st.textContent="Открой студию через Telegram-бота.";return}
var file;try{file=files.requireReady();if(window.__tpl&&window.__tpl.photo&&!file)throw Error("Для этого шаблона загрузи первое фото.");}catch(e){st.textContent=e.message;return;}
if(busy)return;busy=true;this.disabled=true;$("sback").disabled=true;$("photo").disabled=true;$("clear-photo").disabled=true;var second=$("photo2"),secondClear=$("clear-photo2");if(second)second.disabled=true;if(secondClear)secondClear.disabled=true;clearResult();st.textContent="✨ Отправляю запрос…";
try{var d=new FormData(),p=t;
if(file){p="Edit the supplied photograph. Preserve the person's identity, face, hairstyle, body proportions and clothing. Change only what the user requests. Photorealistic. User instruction: "+t;var r=await window.BrUpload.prepare(file);d.append("input_image_0",r.blob,"photo.jpg");d.append("width",r.w);d.append("height",r.h)}else{d.append("width","1024");d.append("height","1024")}
d.append("prompt",p);
var res=await fetch("/api/generate",{method:"POST",headers:{"X-Telegram-Init-Data":tg.initData,"X-Generation-Id":crypto.randomUUID()},body:d}),a=await res.json();
if(a.queued){st.textContent=a.message||"Запрос принят. Следи за статусом в Истории.";}else{
if(!res.ok||!a.image)throw new Error(a.error||"Ошибка генерации");
var bin=atob(a.image),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);
blob=new Blob([u],{type:window.BrMedia.validType(a.type,"photo")?a.type:"image/png"});resultURL=URL.createObjectURL(blob);$("result").src=resultURL;$("result").style.display="block";$("acts").hidden=false;st.textContent="✨ Готово!"}
}catch(e){st.textContent="Не получилось: "+e.message}
busy=false;this.disabled=!!window.__previewSafe;$("sback").disabled=false;$("photo").disabled=false;$("clear-photo").disabled=false;if(second)second.disabled=false;if(secondClear)secondClear.disabled=false;};
$("dl").onclick=function(){if(!blob)return;var l=document.createElement("a");l.href=URL.createObjectURL(blob);l.download=window.BrMedia.fileName(blob.type);document.body.appendChild(l);l.click();l.remove()};
$("sh").onclick=async function(){if(!blob)return;var f=new File([blob],window.BrMedia.fileName(blob.type),{type:blob.type});try{if(navigator.canShare&&navigator.canShare({files:[f]}))await navigator.share({files:[f]});else $("status").textContent="Нажми «Скачать»."}catch(e){}};
})();

