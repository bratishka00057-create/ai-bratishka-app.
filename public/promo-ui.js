import {normalizeCode,normalizeCampaign} from "./promo-rules.js";
import {createPromoDemo} from "./promo-demo.js";
let demo;
function demoStore(){if(!demo){let storage;try{storage=window.sessionStorage;}catch{}demo=createPromoDemo(storage);}return demo;}
const ERRORS={invalid:"Проверь код и параметры.",conflict:"Этот код уже существует с другими параметрами.",unavailable:"Код недоступен: проверь написание, срок и лимит.",account_cap:"Достигнут лимит промобонусов на аккаунт.",global_cap:"Общий лимит промобонусов исчерпан.",campaign_cap:"Достигнут лимит кампаний.",review:"Нужна проверка владельцем.",disabled:"Промокоды пока отключены.",not_found:"Промокод не найден."};
const LABELS={active:"Активен",paused:"На паузе",expired:"Истёк",exhausted:"Лимит исчерпан",invalid:"Нужна проверка"};
function labelOf(e){return ERRORS[e?.message]||ERRORS[e?.error]||e?.message||"Сервис временно недоступен.";}
function checked(value){if(value?.error)throw Error(value.error);return value;}
function node(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;}
function admin(show,pg,back,request,preview){
  show("Промокоды",'<button class="back-link" id="promo-back">‹ Управление</button><p class="pgd" id="promo-mode"></p><div class="card promo-card"><h2 class="section-title">Новая кампания</h2><form id="promo-create"><label>Промокод<input name="code" aria-label="Промокод" maxlength="24" placeholder="BLOGGER-01" autocapitalize="characters" autocomplete="off"></label><label>Источник / название<input name="label" aria-label="Источник / название" maxlength="60" placeholder="Блогер или рекламный канал"></label><div class="promo-fields"><label>Фото 1K за код<input name="reward" aria-label="Фото 1K за код" type="number" inputmode="numeric" min="1" max="3" step="1" value="1"></label><label>Лимит активаций<input name="limit" aria-label="Лимит активаций" type="number" inputmode="numeric" min="1" max="1000" step="1" value="10"></label><label>Срок, дней<input name="days" aria-label="Срок, дней" type="number" inputmode="numeric" min="1" max="90" step="1" value="7"></label></div><button class="pb main" id="promo-create-btn" type="submit">Создать промокод</button></form></div><p class="pgd" id="promo-note" role="status"></p><div class="help-actions"><h2 class="section-title">Кампании</h2><button class="pb" id="promo-refresh">↻ Обновить</button></div><p class="pgd" id="promo-total"></p><div id="promo-list"></div>');
  const q=id=>pg.querySelector("#"+id),note=q("promo-note"),list=q("promo-list"),form=q("promo-create"),refresh=q("promo-refresh"),create=q("promo-create-btn"),mode=q("promo-mode");let busy=false;
  mode.textContent=preview?"Preview: демонстрационные кампании в этом браузере. Реальные бонусы не начисляются.":"Коды дают бесплатные фото 1K. У каждого аккаунта максимум 3 фото по промокодам.";
  q("promo-back").onclick=back;
  function enable(){create.disabled=refresh.disabled=busy;list.querySelectorAll("button").forEach(b=>b.disabled=busy);}
  function paint(d){
    if(!note.isConnected)return;
    q("promo-total").textContent=(preview?"Демонстрационные начисления":"Начислено промобонусов")+": "+d.issued+" / "+d.cap+" фото. "+(preview?(d.persistent?"Данные до закрытия вкладки.":"Данные только до перезагрузки."):"Это не денежная выручка.");
    list.replaceChildren();
    for(const c of d.campaigns){
      const card=node("article",undefined,"card promo-card"),head=node("div",undefined,"promo-head");
      head.append(node("strong",c.code),node("span",LABELS[c.status]||"—","promo-state"));
      const details=node("p",c.label,"pgd"),amount=node("p","Фото за активацию: "+c.reward+" · Выдано: "+(c.used*c.reward),"pgd");
      const bar=node("progress");bar.max=c.limit;bar.value=c.used;bar.setAttribute("aria-label","Активации "+c.code);
      const metrics=node("p",c.used+" из "+c.limit+" активаций · До "+new Date(c.expiresAt).toLocaleString("ru-RU"),"pgd");
      card.append(head,details,amount,bar,metrics);
      if(["active","paused"].includes(c.status)){
        const button=node("button",c.status==="active"?"Приостановить":"Возобновить","pb");
        button.type="button";button.setAttribute("aria-label",button.textContent+" "+c.code);
        button.onclick=()=>mutate({action:"state",code:c.code,active:c.status!=="active"});
        card.append(button);
      }
      list.append(card);
    }
    if(!d.campaigns.length)list.append(node("p","Пока нет кампаний.","empty"));
  }
  async function get(){return preview?demoStore().report():await request("/api/admin/promos");}
  async function load(){if(busy)return;busy=true;enable();try{paint(await get());}catch(e){if(note.isConnected)note.textContent=labelOf(e);}finally{busy=false;if(note.isConnected)enable();}}
  async function mutate(a){
    if(busy)return;busy=true;enable();note.textContent=preview?"Сохраняем демо…":"Сохраняем…";
    try{
      const result=checked(preview?(a.action==="create"?demoStore().create(a):demoStore().state(a.code,a.active)):await request("/api/admin/promos",a));
      if(!note.isConnected)return;
      note.textContent=result.duplicate?"Этот промокод уже создан.":a.action==="create"?"Промокод создан"+(preview?" (демо).":"."):a.active?"Кампания возобновлена.":"Кампания приостановлена.";
      if(a.action==="create"){form.elements.code.value="";form.elements.label.value="";}
      paint(await get());
    }catch(e){if(note.isConnected)note.textContent=labelOf(e)+" Проверь список перед повтором.";}
    finally{busy=false;if(note.isConnected)enable();}
  }
  form.onsubmit=e=>{e.preventDefault();const f=form.elements,input=normalizeCampaign({code:f.code.value,label:f.label.value,reward:Number(f.reward.value),limit:Number(f.limit.value),days:Number(f.days.value)});if(!input){note.textContent=ERRORS.invalid;return;}mutate({action:"create",...input});};
  refresh.onclick=load;load();
}
function client(show,pg,back,request,preview){
  show("Активировать промокод",'<button class="back-link" id="promo-client-back">‹ Профиль</button><div class="card promo-card"><h2 class="section-title">Промокод</h2><p class="pgd" id="promo-client-mode"></p><form id="promo-redeem"><label>Введи код<input name="code" aria-label="Введи код" maxlength="24" autocomplete="off" autocapitalize="characters" placeholder="PROMO-2026"></label><button class="pb main" id="promo-redeem-btn" type="submit">Активировать</button></form><p id="promo-client-result" class="pgd" role="status"></p><p id="promo-demo-count" class="pgd"></p></div>');
  const q=id=>pg.querySelector("#"+id),form=q("promo-redeem"),button=q("promo-redeem-btn"),result=q("promo-client-result"),counter=q("promo-demo-count");
  q("promo-client-back").onclick=back;
  q("promo-client-mode").textContent=preview?"Демо одного аккаунта. Попробуй DEMO-START или код из демоадминки. Реальные фото не начисляются.":"Бонусы — бесплатные фото 1K. Один код можно активировать один раз, всего до 3 промобонусов.";
  function count(){if(preview)counter.textContent="Демобонусы этого аккаунта: "+demoStore().report().issued+" / 3.";}
  count();
  let busy=false;
  form.onsubmit=async e=>{
    e.preventDefault();if(busy)return;
    const code=normalizeCode(form.elements.code.value);
    if(!code){result.textContent=ERRORS.invalid;return;}
    busy=true;button.disabled=true;form.elements.code.disabled=true;
    try{
      const r=checked(preview?demoStore().redeem(code):await request("/api/promo",{code}));
      if(!result.isConnected)return;
      result.textContent=r.duplicate?"Код уже активирован. Повторного начисления нет.":(preview?"Демо: ":"")+"Начислено фото 1K: "+r.reward+".";
      count();
    }catch(e){if(result.isConnected)result.textContent=labelOf(e);}
    finally{busy=false;if(result.isConnected){button.disabled=false;form.elements.code.disabled=false;}}
  };
}
window.BrPromo={admin,client};
