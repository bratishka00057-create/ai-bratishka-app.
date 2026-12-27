(function(){
  "use strict";
  var $=id=>document.getElementById(id);
  var dialog=$("ai-chat"),entry=$("chat-entry"),openButton=$("chat-open"),input=$("chat-text"),submit=$("chat-submit"),feedback=$("chat-feedback"),mode=$("chat-mode"),messages=$("chat-messages"),intro=$("chat-intro"),reset=$("chat-reset");
  if(!dialog||!entry||!openButton)return;
  var state="closed",busy=false,history=[],openCount=0,controller=null;
  var tg=window.Telegram&&window.Telegram.WebApp;
  function headers(){return {"Content-Type":"application/json","X-Telegram-Init-Data":tg&&tg.initData||""};}
  function controls(){var enabled=!busy&&(state==="demo"||state==="owner");input.disabled=submit.disabled=!enabled;reset.disabled=busy;}
  function scroll(){var box=dialog.querySelector(".ai-chat-scroll");box.scrollTop=box.scrollHeight;}
  function add(role,text){
    var bubble=document.createElement("div");bubble.className="chat-message "+role;
    var content=document.createElement("div");content.textContent=text;bubble.appendChild(content);
    if(role==="assistant"){var copy=document.createElement("button");copy.type="button";copy.className="chat-copy";copy.textContent="Копировать";copy.onclick=async function(){try{await navigator.clipboard.writeText(text);copy.textContent="Скопировано";}catch{feedback.textContent="Не удалось скопировать. Выдели текст вручную.";}};bubble.appendChild(copy);}
    messages.appendChild(bubble);intro.hidden=true;scroll();
  }
  function context(){
    var rows=history.slice(-9).map(m=>({role:m.role,content:m.content.slice(0,1500)}));
    while(rows.reduce((n,m)=>n+m.content.length,0)>6000&&rows.length>1)rows=rows.slice(2);
    return rows;
  }
  function demo(text){
    return "Демо-конструктор (без нейросети)\n\nТвоя идея: "+text+"\n\nДля качественного промпта уточни:\n• Главный герой или объект\n• Обстановка и время суток\n• Стиль, свет и ракурс\n• Для видео — движение, длительность и формат\n• Что должно остаться неизменным\n\nПолноценные ответы AI появятся после подключения модели.";
  }
  async function check(n){
    state="checking";mode.textContent="Проверяем подключение…";controls();
    try{
      var r=await fetch("/api/chat",{headers:headers(),cache:"no-store"});
      if(!r.ok)throw Error();var d=await r.json();if(openCount!==n||!dialog.open)return;
      if(d.enabled===true){state="owner";mode.textContent=d.model+" · тест владельца";feedback.textContent="Сообщения передаются поставщику AI. Не отправляй личные или секретные данные.";}
      else if(d.preview===true){state="demo";mode.textContent="Демо · без запросов к AI";feedback.textContent="Локальный конструктор, без расходов.";}
      else{state="closed";mode.textContent="AI пока не подключён";feedback.textContent="Генерация ответов временно недоступна.";}
    }catch{if(openCount!==n||!dialog.open)return;state="closed";mode.textContent="Подключение недоступно";feedback.textContent="Попробуй открыть чат позже.";}finally{if(openCount===n)controls();}
  }
  function launch(){
    if(!dialog.open){dialog.showModal();var n=++openCount;check(n);}
    if(entry.value.trim()){input.value=entry.value.trim();entry.value="";}
  }
  openButton.addEventListener("click",launch);
  entry.addEventListener("keydown",function(e){if(e.key==="Enter"&&!e.isComposing){e.preventDefault();launch();}});
  $("chat-close").onclick=function(){dialog.close();};
  dialog.addEventListener("close",function(){openCount++;if(controller)controller.abort();controller=null;state="closed";busy=false;history=[];messages.textContent="";intro.hidden=false;input.value="";feedback.textContent="";controls();});
  reset.onclick=function(){if(busy)return;history=[];messages.textContent="";intro.hidden=false;input.value="";if(!input.disabled)input.focus();};
  dialog.querySelectorAll("[data-chat-starter]").forEach(function(b){b.onclick=function(){input.value=b.dataset.chatStarter;if(!input.disabled)input.focus();};});
  $("chat-form").addEventListener("submit",async function(e){
    e.preventDefault();var text=input.value.trim();if(!text||text.length>1500||busy||(state!=="demo"&&state!=="owner"))return;
    if(history.length&&history.at(-1).role==="user"){feedback.textContent="Начни новый чат после неудачного запроса. Не повторяй автоматически.";return;}
    input.value="";history.push({role:"user",content:text});add("user",text);
    if(state==="demo"){var answer=demo(text);history.push({role:"assistant",content:answer});add("assistant",answer);return;}
    busy=true;controls();feedback.textContent="Ожидаем ответ…";var n=openCount;
    controller=new AbortController();
    try{
      var id=crypto.randomUUID().replace(/-/g,""),r=await fetch("/api/chat",{method:"POST",headers:headers(),body:JSON.stringify({id:id,messages:context()}),signal:controller.signal});
      var d=await r.json();if(n!==openCount||!dialog.open)return;
      if(!r.ok||typeof d.text!=="string")throw Error(d.error||"Ответ не получен.");
      history.push({role:"assistant",content:d.text});add("assistant",d.text);feedback.textContent=d.paused?"Чат приостановлен для проверки расходов.":"";
      if(d.paused)state="closed";
    }catch(e){if(n!==openCount||!dialog.open)return;state="closed";feedback.textContent=(e.message||"Запрос не подтверждён.")+" Не отправляй повторно до проверки.";}
    finally{if(n===openCount){controller=null;busy=false;controls();}}
  });
})();
