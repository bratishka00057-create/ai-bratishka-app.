(function(){
"use strict";
var mockUsers=[
  {uid:"DEMO-001",bal:240,free:2,refs:1,blocked:false,review:false},
  {uid:"DEMO-002",bal:80,free:0,refs:0,blocked:false,review:false},
  {uid:"DEMO-003",bal:0,free:1,refs:0,blocked:true,review:false}
];
var draft={photo1:30,photo2:36,photo4:45,video:170,photo:false,videoModel:false,chat:false,stars:false,showPhoto:true,showVideo:false};
var demoLog=[];
var money=v=>new Intl.NumberFormat("ru-RU").format(v)+" ₽";
var errors={invalid:"Неверные данные.",reason:"Укажи причину (3–200 символов).",amount:"Допустимая сумма: 1–15 000 ₽.",conflict:"Этот ID операции уже использован.",balance_review:"Нужна сверка баланса или завершение активной генерации.",insufficient:"Недостаточно средств на балансе.",not_found:"Аккаунт не найден.",disabled:"Управление аккаунтами пока отключено."};
function usersScreen(show,pg,back,request,preview){
  show("Пользователи",'<button class="back-link" id="ac-back">‹ Управление</button><div class="card ac-intro"><p class="pgd">'+(preview?'Демо-аккаунты. Операции только на этом экране, без реальных денег.':'Управление внутренним балансом и доступом к новым генерациям.')+'</p><div class="help-actions"><input id="ac-search" aria-label="Поиск по ID" placeholder="'+(preview?'DEMO-001':'Telegram ID')+'" maxlength="20"><button class="pb" id="ac-find">Найти</button><button class="pb" id="ac-all">Все</button></div><p class="pgd" id="ac-note" role="status"></p><div id="ac-list"></div><button class="pb" id="ac-more" hidden>Ещё</button></div><div id="ac-detail"></div>');
  var q=id=>pg.querySelector("#"+id),note=q("ac-note"),list=q("ac-list"),detail=q("ac-detail"),more=q("ac-more"),search=q("ac-search"),busy=false,cursor=null,operation=null,rows=[];
  q("ac-back").onclick=back;
  function msg(v){note.textContent=v;}
  function row(u){var button=document.createElement("button");button.type="button";button.className="menu-row ac-user";
    var left=document.createElement("span");var title=document.createElement("b");title.textContent=u.uid;var meta=document.createElement("small");meta.textContent=money(u.bal)+" · "+u.free+" фото"+(u.review?" · проверка платежа":"");left.append(title,meta);
    var state=document.createElement("span");state.className="ac-status"+(u.blocked?" halted":"");state.textContent=u.blocked?"Пауза":"Активен";button.append(left,state);button.onclick=()=>open(u);return button;}
  function paint(){list.replaceChildren(...rows.map(row));if(!rows.length)list.textContent="Аккаунты не найдены.";more.hidden=!cursor;more.disabled=busy;}
  async function load(append=false,uid=""){
    if(busy)return;busy=true;msg("Загрузка…");if(!append){cursor=null;rows=[];detail.replaceChildren();operation=null;} 
    try{var data=preview?{users:mockUsers.filter(u=>!uid||u.uid.toLowerCase()===uid.toLowerCase()),next:null}:await request("/api/admin/accounts"+(uid?"?uid="+encodeURIComponent(uid):append&&cursor?"?after="+encodeURIComponent(cursor):""));
      if(!note.isConnected)return;rows=append?rows.concat(data.users):data.users;cursor=data.next;msg(rows.length?"":"Нет результатов.");}
    catch(e){if(note.isConnected)msg(errors[e.message]||e.message);}
    finally{busy=false;if(note.isConnected)paint();}
  }
  q("ac-find").onclick=()=>load(false,search.value.trim());q("ac-all").onclick=()=>{search.value="";load();};search.onkeydown=e=>{if(e.key==="Enter")load(false,search.value.trim());};more.onclick=()=>load(true);
  function open(u){
    if(operation)return;
    detail.innerHTML='<div class="card ac-detail"><h2 class="section-title" id="ac-heading"></h2><p id="ac-balance"></p><p class="pgd" id="ac-account-state"></p><form id="ac-form"><label>Операция<select id="ac-action"><option value="credit">Начислить баланс</option><option value="debit">Корректировка вниз</option><option value="block">Приостановить генерации</option><option value="unblock">Разрешить генерации</option></select></label><label id="ac-amount-wrap">Сумма, ₽<input id="ac-amount" type="number" inputmode="numeric" min="1" max="15000" step="1" value="50"></label><label>Причина<input id="ac-reason" maxlength="200" placeholder="Например, компенсация"></label><p class="pgd">Корректировка внутреннего баланса не является возвратом платежа.</p><button class="pb main" id="ac-review" type="submit">Проверить операцию</button></form><div id="ac-confirm" hidden><p id="ac-summary"></p><div class="help-actions"><button class="pb" id="ac-cancel">Отмена</button><button class="pb main" id="ac-apply">Подтвердить</button></div></div><p class="pgd" id="ac-result" role="status"></p></div><div id="ac-log"></div>';
    var action=q("ac-action"),amount=q("ac-amount"),reason=q("ac-reason"),form=q("ac-form"),confirm=q("ac-confirm"),result=q("ac-result"),apply=q("ac-apply");
    var current=u,uncertain=false;function account(){q("ac-heading").textContent=current.uid;q("ac-balance").textContent="Баланс: "+money(current.bal);q("ac-account-state").textContent=(current.blocked?"Генерации приостановлены":"Генерации разрешены")+" · бесплатных фото: "+current.free;}
    function log(){if(!preview)return;var logBox=q("ac-log");logBox.replaceChildren();var items=demoLog.filter(x=>x.uid===current.uid);if(!items.length)return;var h=document.createElement("h3");h.className="section-title";h.textContent="История демоопераций";logBox.append(h);for(var item of items.slice(-8).reverse()){var p=document.createElement("p");p.className="card pgd";p.textContent=item.label+" · "+item.reason+" · "+money(item.bal);logBox.append(p);}}
    account();log();action.onchange=()=>{var moneyAction=["credit","debit"].includes(action.value);q("ac-amount-wrap").hidden=!moneyAction;amount.disabled=!moneyAction;};
    form.onsubmit=e=>{e.preventDefault();var a=action.value,n=["credit","debit"].includes(a)?Number(amount.value):0,why=reason.value.trim();if(why.length<3||why.length>200){result.textContent=errors.reason;return;}
      if(["credit","debit"].includes(a)&&(!Number.isSafeInteger(n)||n<1||n>15000)){result.textContent=errors.amount;return;}
      if(a==="debit"&&current.bal<n){result.textContent=errors.insufficient;return;}
      operation={uid:current.uid,action:a,amount:n,reason:why,id:crypto.randomUUID()};
      q("ac-summary").textContent=current.uid+" · "+action.options[action.selectedIndex].text+(n?" "+money(n):"")+" · "+why;form.hidden=true;confirm.hidden=false;result.textContent="";};
    q("ac-cancel").onclick=()=>{if(busy||uncertain)return;operation=null;form.hidden=false;confirm.hidden=true;};
    apply.onclick=async()=>{if(!operation||busy)return;busy=true;apply.disabled=true;q("ac-cancel").disabled=true;
      try{var o=operation,updated;
        if(preview){var change=o.action==="credit"?o.amount:o.action==="debit"?-o.amount:0;updated=mockUsers.find(x=>x.uid===o.uid);if(updated.bal+change<0)throw Error("insufficient");updated.bal+=change;if(o.action==="block")updated.blocked=true;if(o.action==="unblock")updated.blocked=false;demoLog.push({uid:o.uid,label:action.options[action.selectedIndex].text,reason:o.reason,bal:updated.bal});}
        else {var response=await request("/api/admin/accounts",o);updated=response.user;}
        if(!result.isConnected)return;current=updated;rows=rows.map(x=>x.uid===updated.uid?updated:x);paint();account();log();operation=null;uncertain=false;confirm.hidden=true;form.hidden=false;reason.value="";result.textContent=preview?"Демооперация выполнена.":"Операция записана.";
      }catch(e){if(result.isConnected){uncertain=!preview&&!Object.hasOwn(errors,e.message);result.textContent=(errors[e.message]||e.message)+(uncertain?" Статус неизвестен. Не создавай новую операцию; повтори только это подтверждение. ID: "+operation.id:"");}}
      finally{busy=false;if(result.isConnected){apply.disabled=false;q("ac-cancel").disabled=uncertain;}}};
    detail.scrollIntoView({block:"start",behavior:"auto"});
  }
  load();
}
function settingsScreen(show,pg,back){
  show("Настройки студии",'<button class="back-link" id="ac-back">‹ Управление</button><p class="pgd">Локальный демочерновик. Не меняет цены, каталог или доступность на сайте.</p><form id="ac-settings"><div class="card ac-settings"><h2 class="section-title">Тарифы, ₽</h2><div class="ac-prices">'+[["photo1","Фото 1K"],["photo2","Фото 2K"],["photo4","Фото 4K"],["video","Видео"]].map(x=>'<label>'+x[1]+'<input type="number" inputmode="numeric" min="1" max="15000" step="1" name="'+x[0]+'" value="'+draft[x[0]]+'"></label>').join("")+'</div></div><div class="card ac-settings"><h2 class="section-title">Функции (черновик)</h2>'+[["photo","Генерации фото"],["videoModel","Генерации видео"],["chat","AI-чат с моделью"],["stars","Telegram Stars"]].map(x=>'<label class="ac-toggle"><span>'+x[1]+'</span><input type="checkbox" name="'+x[0]+'" '+(draft[x[0]]?"checked":"")+'></label>').join("")+'</div><div class="card ac-settings"><h2 class="section-title">Каталог</h2>'+[["showPhoto","Показывать фотошаблоны"],["showVideo","Показывать видеошаблоны"]].map(x=>'<label class="ac-toggle"><span>'+x[1]+'</span><input type="checkbox" name="'+x[0]+'" '+(draft[x[0]]?"checked":"")+'></label>').join("")+'</div><button type="submit" class="pb main">Сохранить демочерновик</button><p class="pgd" role="status" id="ac-settings-note"></p></form>');
  pg.querySelector("#ac-back").onclick=back;
  pg.querySelector("#ac-settings").onsubmit=e=>{e.preventDefault();var f=e.currentTarget,fields=["photo1","photo2","photo4","video"],next={};for(var k of fields){var n=Number(f.elements[k].value);if(!Number.isSafeInteger(n)||n<1||n>15000){pg.querySelector("#ac-settings-note").textContent="Тарифы должны быть от 1 до 15 000 ₽.";return;}next[k]=n;}
    for(var k of ["photo","videoModel","chat","stars","showPhoto","showVideo"])next[k]=f.elements[k].checked;draft=next;pg.querySelector("#ac-settings-note").textContent="Черновик сохранён до перезагрузки. Реальные настройки не изменены.";};
}
window.BrAdminControls={usersScreen,settingsScreen};
})();
