import {glasnaTrial} from "./glasna-trial.js";
import {glasnaStatus} from "./glasna-check.js";
import {videoCatalogStatus} from "./routerapi-video-check.js";
import {promoConfig} from "./promo.js";
import {adminControlsEnabled} from "./admin-controls.js";
import {chatConfig,normalizeChat,callChatProvider,CHAT_LIMITS} from "./chat.js";
import {starsPacks,starsRefundsEnabled,invoicePayload,parseInvoice} from "./stars.js";
import {secureResponse,SecurityError,boundedJson,boundedForm,checkedImage,validConsent,secretMatches,CONSENT_VERSION} from "./security.js";
import {archiveEnabled,archiveResult,deleteArchived,objectKey,mediaType,boundedBody} from "./media.js";
import { GenerationLedger, BONUS_RULES, QUEUE_RULES } from "./ledger.js";
export { GenerationLedger };
const DEFAULT_BOT_USERNAME = "AI_Bratishka_AI_bot";
// Isolated test deployments must set their own username; never link users to the live bot.
function botUsername(env) {
  const name=env.BOT_USERNAME===undefined?DEFAULT_BOT_USERNAME:env.BOT_USERNAME;
  return typeof name==="string"&&/^[A-Za-z][A-Za-z0-9_]{4,31}$/.test(name)&&/bot$/i.test(name)?name:null;
}
function botLink(env,start) {
  const name=botUsername(env);
  return name?"https://t.me/"+name+"?start="+start:null;
}
function botCommand(env,text,command,tail="") {
  const name=botUsername(env);
  if(!name)return null;
  return text.match(new RegExp("^/"+command+"(?:@"+name+")?"+tail+"$","i"));
}
const CYHUB = "https://api.cyhub.ai/v1";
const MAX_IMAGE = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

const FREE_PER_FRIEND = BONUS_RULES.perFriend;
const REF_MAX = BONUS_RULES.maxFriends;

const PHOTO_PRICES = { "1K": 30, "2K": 36, "4K": 45 }; // цены фото по качеству, ₽
const PRICE_PHOTO = PHOTO_PRICES["1K"];
const PRICE_VIDEO = 170;     // цена одного видео (5 сек), ₽
const TOPUP_MIN = 50, TOPUP_MAX = 15000;

const MSG_NONE = "Бесплатная проба использована. Пополни баланс: напиши боту /buy. Или пригласи друга: /invite.";
const MSG_CAP = "Дневной лимит бесплатных проб исчерпан. Твоя попытка сохранена, деньги не списаны. Приходи завтра!";

export default {
  async fetch(request, env, ctx) {
    try{return secureResponse(request,await routeRequest(request,env,ctx));}
    catch(e){return secureResponse(request,Response.json({error:e instanceof SecurityError?e.message:"Сервис временно недоступен."},{status:e instanceof SecurityError?e.status:503}));}
  },
  async scheduled(event, env, ctx) {
    if(env.PREVIEW_MODE!=="1"&&env.BACKUP_ENABLED==="1"&&env.LEDGER){
      ctx.waitUntil(ledger(env,"backup:run").catch(()=>console.error("ledger backup unavailable")));
    }
    ctx.waitUntil((async()=>{
      let completed=false;
      try{await processJobs(env);completed=true;}catch(e){console.error("jobs error:",e.message);}
      if(env.PREVIEW_MODE!=="1"&&env.GENERATION_ENABLED==="1"&&env.LEDGER&&env.CYHUB_API_KEY){
        try{await ledger(env,"admin:heartbeat",{completed});}catch{console.error("scheduler heartbeat unavailable");}
      }
      try{await notifyOwner(env,completed);}catch{console.error("owner notification unavailable");}
    })());
  },
};
async function routeRequest(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && (path === "/" || path === "/app" || path === "/app/")) {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    if(path==="/api/glasna-trial")return glasnaTrial(request,env,ledger);
    if(path==="/api/glasna-status")return glasnaStatus(request,env,ledger);
    if(path==="/api/routerapi-status")return routerapiStatus(request,env);
    if(path==="/api/routerapi-video-status")return videoCatalogStatus(request,env,ledger);
    if (path === "/api/chat") return chatApi(request,env);
    if (request.method === "POST" && path === "/api/generate") return generateApi(request, env, ctx);
    if (path === "/api/media" || path === "/api/media/favorite") return mediaApi(request, env);
    if (request.method === "GET" && path === "/api/task") return taskApi(request, env);
    if (request.method === "GET" && path === "/api/history") return historyApi(request, env);
    if (request.method === "POST" && path === "/api/video") return videoApi(request, env, ctx);
    if (request.method === "POST" && path === "/api/support") return supportApi(request, env);
    if (request.method === "POST" && path === "/api/sendfile") return sendFileApi(request, env);
    if (request.method === "GET" && path === "/api/support") return supportThread(request, env);
    if (path === "/api/admin/support" || path === "/api/admin/jobs") return adminHelpApi(request, env, path);
    if (path === "/api/admin/payments") return adminPaymentsApi(request,env);
    if (path === "/api/admin/accounts") return adminAccountsApi(request,env);
    if (path === "/api/promo" || path === "/api/admin/promos") return promoApi(request,env,path);
    if (path === "/api/admin/status") return adminStatusApi(request, env);
    if (request.method === "GET" && path === "/api/me") return meApi(request, env);
    if (request.method === "POST" && path === "/api/consent") return consentApi(request, env);

    if (path === "/setup") {
      // Webhook configuration is an offline administrator operation, never a public URL.
      return new Response("Setup disabled", {status:403});
    }

    if (path === "/webhook" && request.method === "POST") {
      if (env.PREVIEW_MODE === "1") return new Response("Preview webhook disabled", {status:403});
      if (!env.WEBHOOK_SECRET || !secretMatches(request.headers.get("X-Telegram-Bot-Api-Secret-Token"),env.WEBHOOK_SECRET)) {
        return new Response("Forbidden", { status: 403 });
      }
      const update = await boundedJson(request,256*1024);
      // Payment events are awaited so a transient ledger failure triggers Telegram retry.
      if(update.pre_checkout_query||update.message?.successful_payment||update.message?.refunded_payment){await handleUpdate(update,env,url.origin);return new Response("OK");}
      ctx.waitUntil(handleUpdate(update, env, url.origin).catch(() => console.error("webhook processing failed")));
      return new Response("OK");
    }

    if(path.startsWith("/api/")||path==="/webhook")return Response.json({error:"Not found"},{status:404});
    if (request.method === "GET") return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
}

/* ---------- Пользователи, пробы, рефералы ---------- */
const isAdmin = (env, uid) => env.ADMIN_ID && String(uid) === String(env.ADMIN_ID);
const today = () => new Date().toISOString().slice(0, 10);

async function ledger(env, cmd, args = {}) {
  if (!env.LEDGER) throw new Error("ledger not configured");
  const stub = env.LEDGER.get(env.LEDGER.idFromName("global-v1"));
  const r = await stub.fetch("https://ledger.internal/command", {method:"POST",body:JSON.stringify({cmd,...args})});
  if (!r.ok) throw new Error("ledger unavailable");
  return r.json();
}
async function apiLimit(env,uid,action){
  const r=await ledger(env,"api:limit",{uid,action});
  return r.ok?null:Response.json({error:"Слишком много запросов. Попробуй немного позже."},{status:429,headers:{"Retry-After":String(r.retryAfter)}});
}
async function seed(env,uid) {
  const raw=env.LIMITS && await env.LIMITS.get("usr:"+uid);
  return raw ? JSON.parse(raw) : null;
}
async function getUser(env, uid) {
  return ledger(env,"user",{uid:String(uid),seed:await seed(env,uid)});
}
async function takeSlot(env, uid, price, media, id, requireFree = false) {
  return ledger(env,"reserve",{uid:String(uid),price,media,id,requireFree,admin:!!isAdmin(env,uid),seed:await seed(env,uid)});
}
async function refund(env, uid, slot) {
  if(!slot?.ok||!slot.job)return false;
  try{
    const j=await ledger(env,"settle",{id:slot.job.id,uid:String(uid),status:"failed",expectedStatus:"preparing"});
    return j?.status==="failed";
  }catch(e){console.error("reservation reconciliation required:",slot.job.id);return false;}
}
function requestId(request) {
  const value=request.headers.get("X-Generation-Id")||"";
  return /^[a-zA-Z0-9-]{16,80}$/.test(value) ? value : crypto.randomUUID();
}
function slotMessage(slot) {
  if(slot.reason==="blocked")return "Генерация для аккаунта приостановлена. Обратись в поддержку.";
  if(slot.reason==="budget_config"||slot.reason==="budget_pause")return "Генерация временно приостановлена. Деньги и бесплатная попытка не списаны.";
  if(slot.reason==="budget_cap")return "Достигнут лимит генераций студии. Деньги и бесплатная попытка не списаны.";
  if (slot.reason === "free_user_cap") return "На сегодня лимит бесплатных запусков исчерпан. Оставшиеся попытки сохраняются до следующего дня (00:00 UTC). Деньги не списаны.";
  if (slot.reason === "free_attempt_cap") return "Сегодня достигнут общий лимит бесплатных запусков студии. Попробуй завтра (00:00 UTC). Попытка и деньги сохранены.";
  if (slot.reason === "free_empty") return "Бесплатная попытка уже использована. Обнови баланс и выбери условия заново. Деньги не списаны.";
  if (slot.reason === "queue_full") return "Очередь заполнена. Попробуй позже. Деньги не списаны.";
  if (slot.reason === "rate") return "Лимит запросов достигнут. Попробуй позже.";
  if (slot.reason === "duplicate") return "Этот запрос уже принят. Проверь историю.";
  if (slot.reason === "config") return "Лимиты ещё не настроены. Попробуй позже.";
  return slot.reason === "cap" ? MSG_CAP : MSG_NONE;
}

async function applyReferral(env, uid, text) {
  if (!env.LEDGER) return;
  const m=botCommand(env,text,"start","\\s+ref_(\\d{1,20})");
  if (!m) { await getUser(env,uid); return; }
  await ledger(env,"referral",{uid:String(uid),inviter:m[1],seed:await seed(env,uid),inviterSeed:await seed(env,m[1])});
}

/* ---------- Telegram bot ---------- */
function tg(env, method, body, signal) {
  return fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    ...(signal?{signal}:{}),
  }).then((r) => r.json());
}

function say(env, chatId, text, origin) {
  return tg(env, "sendMessage", {
    chat_id: chatId,
    text,
    reply_markup: { inline_keyboard: [[{ text: "✨ Открыть студию", web_app: { url: origin } }]] },
  });
}

async function handleUpdate(update, env, origin) {
  if (update.pre_checkout_query) return starsCheckout(update.pre_checkout_query,env);
  if (update.callback_query) return handleCallback(update.callback_query, env);
  const m = update.message;
  if (!m || !m.chat) return;
  if (m.refunded_payment) return handleStarRefundReceipt(m,env);
  if (m.successful_payment) return handlePayment(m, env, origin);
  const chatId = m.chat.id;
  const uid = m.from ? m.from.id : chatId;
  const text = (m.text || m.caption || "").trim();

  const original=m.reply_to_message;
  if(isAdmin(env,uid)&&m.chat.type==="private"&&m.from&&String(chatId)===String(uid)&&original?.from?.is_bot&&String(original.from.id)===String(env.BOT_TOKEN).split(":")[0]&&text){
    const match=String(original.text||"").match(/^🆘 Поддержка \[id:(\d{1,20})\](?:\n|$)/);
    if(match){
      const r=await deliverSupportReply(env,match[1],text,"tg-support-"+String(update.update_id).padStart(12,"0"));
      return tg(env,"sendMessage",{chat_id:chatId,text:r.ok?(r.delivery==="sent"?"Ответ сохранён и принят Telegram.":"Ответ сохранён в приложении. Доставка в Telegram не подтверждена."):"Ответ не отправлен: "+supportError(r.error)});
    }
  }

  if (isAdmin(env,uid) && m.chat.type==="private" && m.from && botCommand(env,text,"queue")) {
    const jobs=await ledger(env,"pending");
    const counts={preparing:0,queued:0,starting:0,running:0,uncertain:0};
    for(const j of jobs)if(Object.hasOwn(counts,j.status))counts[j.status]++;
    return say(env,chatId,"Очередь генераций: "+jobs.length+" / "+QUEUE_RULES.maxPending+"\nПодготовка: "+counts.preparing+"\nВ очереди: "+counts.queued+"\nЗапуск: "+counts.starting+"\nВ работе: "+counts.running+"\nТребуют проверки: "+counts.uncertain,origin);
  }

  if (isAdmin(env, uid) && m.chat.type==="private" && m.from && m.chat.id===m.from.id && !m.from.is_bot && text.startsWith("/grant")) {
    const gm = text.match(/^\/grant\s+(\d+)\s+(\d+)/);
    if (!gm) return say(env, chatId, "Формат: /grant ID сумма_в_рублях", origin);
    const amount=Number(gm[2]);
    if(!Number.isSafeInteger(amount)||amount<1||amount>15000) return say(env,chatId,"Сумма от 1 до 15000 ₽",origin);
    await ledger(env,"credit",{uid:gm[1],amount,key:"grant:"+update.update_id,seed:await seed(env,gm[1])});
    await tg(env, "sendMessage", { chat_id: Number(gm[1]), text: "На баланс начислено " + gm[2] + " ₽ ✅" });
    return say(env, chatId, "Начислено " + gm[2] + " ₽ пользователю " + gm[1], origin);
  }

  if (botCommand(env,text,"paysupport")) return say(env,chatId,"По вопросам оплаты открой Профиль → Поддержка. Сохрани чек Telegram и номер операции.",origin);
  if (text.startsWith("/pay") || /^\/start\s+buy/.test(text) || text.startsWith("/buy")) {
    if(m.chat.type!=="private"||!m.from||m.from.is_bot||m.chat.id!==m.from.id)return;
    const pm=text.match(/^\/pay\s+(\d+)$/);
    return pm ? sendStarsInvoice(env,chatId,Number(pm[1])) : sendPacks(env,chatId);
  }

  if (text.startsWith("/start")) {
    if (m.chat.type !== "private" || !m.from || m.from.is_bot || !Number.isSafeInteger(m.from.id) || m.from.id<=0 || m.chat.id!==m.from.id) return;
    await applyReferral(env, uid, text);
    const {user} = await getUser(env,uid);
    return say(env, chatId,
      "Привет! Я AI Bratishka ✨\n\nФото, стили и AI-образы создаются в студии. Нажми кнопку ниже.\n\n" +
      "Бесплатных фото 1K: " + user.free + ". Пригласи друга командой /invite — получишь бонус после его первой успешной генерации.", origin);
  }

  if (text.startsWith("/invite")) {
    if (m.chat.type !== "private" || !m.from || m.from.is_bot || !Number.isSafeInteger(m.from.id) || m.from.id<=0 || m.chat.id!==m.from.id) return;
    const link=botLink(env,"ref_"+uid);
    if(!link)return say(env,chatId,"Приглашения пока недоступны.",origin);
    await getUser(env,uid);
    return say(env, chatId,
      "Твоя ссылка для друзей:\n" + link + "\n\n" +
      "За каждого нового друга, который впервые запустит бота по твоей ссылке и успешно создаст первую работу, ты получишь +" + FREE_PER_FRIEND + " бесплатную генерацию (до " + REF_MAX + " друзей).", origin);
  }

  if (text.startsWith("/balance")) {
    if(m.chat.type!=="private"||!m.from||m.from.is_bot||m.chat.id!==m.from.id)return;
    if (!env.LIMITS) return say(env, chatId, "Лимиты ещё не настроены.", origin);
    const { user } = await getUser(env, uid);
    return say(env, chatId, "Баланс: " + user.bal + " ₽\nБесплатных фото: " + user.free + "\nДрузей с начисленным бонусом: " + (user.refs || 0) + "\nОжидают первой работы: " + (user.pendingRefs || 0) + "\n\nФото " + PRICE_PHOTO + " ₽, видео " + PRICE_VIDEO + " ₽. Пополнить: /buy", origin);
  }

  return say(env, chatId, "Создавать фото удобнее в студии: выбери шаблон, загрузи фото и получи результат.", origin);
}

/* ---------- Поставщик нейросетей (CyHUB) ---------- */
function cy(env, path, init) {
  const o = init || {};
  return fetch(CYHUB + path, { ...o, headers: { Authorization: "Bearer " + env.CYHUB_API_KEY, ...(o.headers || {}) } });
}

const providerPause=e=>e?.status===401||e?.status===403?"provider_auth":e?.status===402||e?.code==="insufficient_funds"?"provider_funds":null;
async function noteProviderPause(env,e){
  const reason=providerPause(e);
  if(reason)await ledger(env,"budget:pause",{reason});
}
async function notifyOwner(env,completed){
  if(env.PREVIEW_MODE==="1"||env.GENERATION_ENABLED!=="1"||env.ADMIN_ALERTS_ENABLED!=="1"||!env.LEDGER||!env.BOT_TOKEN||!/^\d{1,20}$/.test(String(env.ADMIN_ID||"")))return;
  const a=await ledger(env,"alert:claim",{completed});
  if(!a)return;
  const labels={config:"Бюджет не настроен: новые генерации заблокированы.",provider_funds:"Поставщик сообщил о нехватке средств: новые генерации остановлены.",provider_auth:"Ошибка авторизации поставщика: новые генерации остановлены.",submission_unknown:"Исход отправки задачи неизвестен: новые генерации остановлены.",paused:"Генерации приостановлены.",limit:"Лимит резерва бюджета исчерпан.",near_limit:"Использовано не менее 80% одного из лимитов резерва.",provider_config:"Поставщик не настроен.",uncertain:"Есть задачи, требующие сверки.",backlog:"Очередь близка к заполнению.",scheduler_error:"Цикл обработчика очереди завершился ошибкой.",backup_config:"Резервное копирование включено, но не настроено.",backup_error:"Не удалось создать или проверить резервную копию.",backup_stale:"Нет свежей проверенной резервной копии."};
  let delivered=false;
  try{
    const lines=["⚠️ AI Bratishka · уведомление владельцу",...a.codes.map(x=>labels[x]||"Требуется проверка."),"Задач в очереди и работе: "+a.pending,"Требуют сверки: "+a.uncertain];
    if(a.budget.configured)lines.push("Резерв всего: "+(a.budget.totalAllocated/100).toFixed(2)+" / "+(a.budget.totalLimit/100).toFixed(2)+" ₽ (не фактические расходы).");
    lines.push("Проверь панель управления. Не повторяй неизвестные платные задачи.");
    const r=await tg(env,"sendMessage",{chat_id:env.ADMIN_ID,text:lines.join("\n")},AbortSignal.timeout(10_000));delivered=r?.ok===true;
  }catch{console.error("owner notification delivery failed");}
  await ledger(env,"alert:finish",{attempt:a.attempt,delivered});
}
async function cyFail(r) {
  let code = "http_" + r.status, message = "";
  try {
    const j = await r.json();
    if (j && j.error) { code = j.error.code || code; message = j.error.message || ""; }
  } catch (e) {}
  const err = new Error(code + ": " + message);
  err.code = code;err.status=r.status;
  return err;
}

async function preparePhoto(env,prompt,photos,ratio,quality) {
  const settings={model:"nano-banana-3",prompt,size:ratio,resolution:quality||"1K"};
  if(photos.length){settings.image_urls=[];for(const ph of photos)settings.image_urls.push(await uploadFile(env,ph));}
  return {model:"banana_pro",settings};
}
function wakeQueue(env,ctx){
  if(ctx&&typeof ctx.waitUntil==="function")ctx.waitUntil(dispatchOne(env).catch(e=>console.error("queue wake:",e.message)));
}
async function dispatchOne(env){
  if(env.PREVIEW_MODE==="1"||env.GENERATION_ENABLED!=="1"||!env.LEDGER||!env.CYHUB_API_KEY)return;
  const j=await ledger(env,"claim");
  if(!j)return;
  const fence={id:j.id,attempt:j.attempt};
  let remote;
  try{
    const r=await cy(env,"/tasks",{method:"POST",signal:AbortSignal.timeout(20_000),headers:{"Content-Type":"application/json","Idempotency-Key":j.id},body:JSON.stringify(j.payload)});
    if(!r.ok)throw await cyFail(r);
    remote=(await r.json()).id;
    if(typeof remote!=="string"||!remote||remote.length>256)throw Error("missing provider task id");
  }catch(e){
    // Retry only explicitly rejected capacity responses, never a request with an uncertain outcome.
    if(e.status===429&&e.code==="too_many_active"&&j.attempt<QUEUE_RULES.maxAttempts){
      await ledger(env,"retry",fence);return;
    }
    if((e.status===429&&e.code==="too_many_active")||e.code==="insufficient_funds"&&e.status>=400&&e.status<500||[400,401,402,403,422].includes(e.status)){
      await ledger(env,"settle",{...fence,status:"failed",expectedStatus:"starting",pauseReason:providerPause(e)});return;
    }
    await ledger(env,"uncertain",{...fence,expectedStatus:"starting"});
    console.error("provider submission requires reconciliation:",j.id);return;
  }
  // An attach failure must not submit or refund the external task again.
  try{
    const attached=await ledger(env,"attach",{...fence,uid:j.uid,remote});
    if(attached?.status!=="running")throw Error("not attached");
  }catch(e){
    try{const again=await ledger(env,"attach",{...fence,uid:j.uid,remote});if(again?.status!=="running")throw Error("not attached");}
    catch(e2){console.error("provider task attachment requires reconciliation:",j.id,remote);}
  }
}

/* Only Preview, only an authenticated read of provider key metadata.
   No balance, key, API response body or account details are returned. */
async function routerapiStatus(request,env){
  const reply=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  if(env.PREVIEW_MODE!=="1")return reply({error:"Not found"},404);
  if(request.method!=="GET")return reply({error:"Method not allowed"},405);
  const base={preview:true,generationEnabled:false,version:"routerapi-preview-20261230.3"};
  if(!env.ROUTERAPI_API_KEY)return reply({...base,status:"key_missing"},503);
  if(!env.LEDGER)return reply({...base,status:"probe_unavailable"},503);
  const claim=await ledger(env,"routerapi:probe");
  const display=(result,cached,retryAfter)=>reply({...base,status:result.status,reason:result.reason,httpStatus:result.httpStatus??null,checkedAt:result.checkedAt??null,cached,retryAfter},result.status==="connected"?200:503);
  if(!claim?.ok){
    if(claim?.result)return display(claim.result,true,claim.retryAfter);
    return reply({...base,status:"probe_cooldown",retryAfter:claim?.retryAfter??300},429);
  }
  const finish=async result=>{
    const checkedAt=Date.now();
    const recorded=await ledger(env,"routerapi:probe:finish",{attempt:claim.attempt,result});
    return display({...result,checkedAt},false,recorded?.ok?300:null);
  };
  let r;
  try{
    r=await fetch("https://routerapi.ru/api/v1/key",{method:"GET",headers:{Authorization:"Bearer "+env.ROUTERAPI_API_KEY,Accept:"application/json"},redirect:"manual",signal:AbortSignal.timeout(8000)});
  }catch(e){return finish({status:"provider_unavailable",reason:e?.name==="TimeoutError"||e?.name==="AbortError"?"timeout":"fetch_failed",httpStatus:null});}
  // Never follow redirects, parse or forward the sensitive response.
  const httpStatus=r.status;
  const json=/(?:application\/json|\+json)(?:;|$)/i.test(r.headers.get("content-type")||"");
  if(r.body)try{await r.body.cancel();}catch{}
  const connected=r.ok&&json;
  const reason=connected?"ok":httpStatus>=300&&httpStatus<400?"redirect":httpStatus===401||httpStatus===403?"rejected":httpStatus===402?"payment_required":httpStatus===429?"rate_limited":r.ok?"unexpected_response":"upstream_http";
  return finish({status:connected?"connected":"provider_unavailable",httpStatus,reason});
}
/* ---------- API для приложения ---------- */
async function chatApi(request,env){
  const cfg=chatConfig(env);
  const respond=(body,status=200)=>Response.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
  if(request.method!=="GET"&&request.method!=="POST")return respond({error:"method"},405);
  const uid=cfg?await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN):null;
  const allowed=!!cfg&&!!uid&&isAdmin(env,uid);
  if(request.method==="GET")return respond({enabled:allowed,preview:env.PREVIEW_MODE==="1",model:allowed?cfg.model:null});
  if(!allowed)return respond({error:"AI-чат пока отключён."},503);
  const input=normalizeChat(await boundedJson(request,CHAT_LIMITS.body));
  if(!input)return respond({error:"Слишком длинный или неверный диалог."},400);
  const reserved=await ledger(env,"chat:reserve",{uid,id:input.id});
  if(!reserved.ok)return respond({error:"Лимит или проверка предыдущего запроса. Не отправляй повторно."},409);
  let result;
  try{result=await callChatProvider(env,cfg,input.messages);}
  catch{
    await ledger(env,"chat:finish",{uid,id:input.id,outcome:"uncertain"});
    return respond({error:"Статус запроса неизвестен. Чат приостановлен для проверки."},503);
  }
  const done=await ledger(env,"chat:finish",{uid,id:input.id,outcome:"success",cost:result.cost});
  if(!done.ok)return respond({error:"Нужна сверка запроса."},503);
  return respond({text:result.text,model:cfg.model,paused:done.paused});
}
async function generateApi(request, env, ctx) {
  if (env.PREVIEW_MODE === "1" || env.GENERATION_ENABLED !== "1" || !env.LEDGER) return Response.json({error:"Генерация отключена в тестовой версии."},{status:503});
  if (!env.BOT_TOKEN) return Response.json({ error: "Не настроена проверка Telegram" }, { status: 503 });
  if (!env.CYHUB_API_KEY) return Response.json({ error: "Генерация ещё не настроена" }, { status: 503 });
  if (Number(request.headers.get("Content-Length") || 0) > 8 * 1024 * 1024) {
    return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
  }
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  if (!isAdmin(env, uid) && !(await validConsent(env,uid))) {
    return Response.json({ error: "Сначала прими условия использования.",code:"consent_required" }, { status: 403 });
  }

  const limited=await apiLimit(env,uid,"upload");if(limited)return limited;
  let slot = null;
  try {
    const data = await boundedForm(request);
    const prompt = String(data.get("prompt") || "").trim();
    const width = Number(data.get("width") || 1024);
    const height = Number(data.get("height") || 1024);
    if (!prompt) return Response.json({ error: "Напиши описание" }, { status: 400 });
    if (prompt.length > 4500) return Response.json({ error: "Описание слишком длинное" }, { status: 400 });
    const files = [];
    for (const key of ["input_image_0", "input_image_1"]) {
      const ph = data.get(key);
      if (ph!==null) files.push(await checkedImage(ph,MAX_IMAGE));
    }
    const wantRatio = String(data.get("ratio") || "");
    const ratio = ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9"].includes(wantRatio) ? wantRatio : (width > height * 1.2 ? "4:3" : height > width * 1.2 ? "3:4" : "1:1");

      const qraw = String(data.get("quality") || "1K");
    const quality = Object.hasOwn(PHOTO_PRICES,qraw) ? qraw : "1K";
    const requireFree = String(data.get("billing") || "") === "free";
    if (requireFree && quality !== "1K") return Response.json({error:"Бесплатная попытка доступна только для фото 1K."},{status:400});
    slot = await takeSlot(env, uid, PHOTO_PRICES[quality], "photo", requestId(request), requireFree);
    if (!slot.ok) {
      if(slot.reason==="duplicate"&&slot.job)return Response.json({task:slot.job.id,status:slot.job.status});
      return Response.json({ error: slotMessage(slot) }, { status: ["config","budget_config","budget_pause"].includes(slot.reason) ? 503 : 429 });
    }

    const payload=await preparePhoto(env,prompt,files,ratio,quality);
    const queued=await ledger(env,"enqueue",{id:slot.job.id,uid,payload});
    if(queued?.status!=="queued")throw Error("enqueue failed");
    wakeQueue(env,ctx);
    return Response.json({task:slot.job.id,status:"queued",left:slot.left});
  } catch (e) {
    if(e instanceof SecurityError&&!slot)return Response.json({error:e.message},{status:e.status});
    console.error("generate error");
    try{await noteProviderPause(env,e);}catch{console.error("budget pause unavailable");}
    const refunded=await refund(env,uid,slot);
    if(!slot||slot.ok&&!refunded)return Response.json({error:"Статус запроса уточняется. Проверь Историю, не запускай повторно."},{status:503});
    const c = e.code || "";
    if (c === "insufficient_funds") return Response.json({ error: "Сервис временно недоступен. Деньги не списаны." }, { status: 503 });
    if (c === "too_many_active") return Response.json({ error: "Сейчас много запросов. Попробуй через минуту. Деньги не списаны." }, { status: 429 });
    return Response.json({ error: "Не удалось создать изображение. Деньги не списаны." }, { status: 500 });
  }
}

async function inspectJob(env,j) {
  if(!["running","uncertain"].includes(j.status)||!j.remote)return j;
  const fence={id:j.id,attempt:j.attempt,expectedStatus:j.status,reconciled:j.status==="uncertain"};
  if(j.status==="running"&&Date.now()-(j.runningSince||j.ts)>QUEUE_RULES.runningMs){
    console.error("provider task timeout requires reconciliation:",j.id);
    return ledger(env,"uncertain",fence);
  }
  const r=await cy(env,"/tasks/"+encodeURIComponent(j.remote),{signal:AbortSignal.timeout(15_000)});
  if(!r.ok){await noteProviderPause(env,await cyFail(r));return j;}
  const t=await r.json();
  if(["failed","cancelled"].includes(t.status))return ledger(env,"settle",{...fence,status:"failed"});
  if(t.status==="succeeded"){
    const art=t.result?.artifacts?.[0];
    if(!art)return j; // Provider may publish the artifact later.
    const f=await cy(env,"/tasks/"+encodeURIComponent(j.remote)+"/artifacts/"+encodeURIComponent(art.index),{signal:AbortSignal.timeout(15_000)});
    if(!f.ok){await noteProviderPause(env,await cyFail(f));return j;}
    let archive="provider_only";
    if(archiveEnabled(env))archive=await archiveResult(env,(cmd,args)=>ledger(env,cmd,args),j,f);
    else{await f.body?.cancel();if(env.MEDIA_STORAGE_ENABLED==="1"&&env.PREVIEW_MODE!=="1")throw Error("archive misconfigured");}
    const settled=await ledger(env,"settle",{...fence,status:"succeeded",archive});
    if(settled?.awardedTo){
      try{await tg(env,"sendMessage",{chat_id:settled.awardedTo,text:"🎉 Друг создал первую работу! Тебе +1 бесплатное фото 1K."});}
      catch(e){console.warn("referral notification failed");}
    }
    return settled;
  }
  return j;
}
async function taskApi(request, env) {
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid) return Response.json({error:"auth"},{status:401});
  if(env.PREVIEW_MODE==="1" || !env.LEDGER) return Response.json({error:"config"},{status:503});
  const id=new URL(request.url).searchParams.get("id")||"";
  if(!/^[A-Za-z0-9-]{16,80}$/.test(id)) return Response.json({error:"bad id"},{status:400});
  let j=await ledger(env,"get",{id,uid});
  if(!j) return Response.json({error:"not found"},{status:404});
  // The bounded scheduler polls providers; clients only read durable status.
  if(j.status==="uncertain")return Response.json({status:"uncertain",message:"Задача проверяется поддержкой. Не запускай её повторно."});
  if(j.status==="failed") return Response.json({status:"failed",error:"Генерация не удалась. Средства возвращены."});
  if(j.status!=="succeeded") return Response.json({status:j.status});
  const m=await ledger(env,"media:get",{id,uid});
  if(m){
    if(["deleted","deleting"].includes(m.state)||m.expires<=Date.now())return mediaError(410,"Работа удалена или срок хранения истёк.");
    if(m.state!=="ready"||!archiveEnabled(env))return mediaError(503,"Хранилище временно недоступно.");
    return cloudResponse(env,m);
  }
  if(env.GENERATION_ENABLED!=="1")return mediaError(503,"Файл временно недоступен.");
  const limited=await apiLimit(env,uid,"artifact");if(limited)return limited;
  const r=await cy(env,"/tasks/"+encodeURIComponent(j.remote),{signal:AbortSignal.timeout(15_000)});
  if(!r.ok) return Response.json({status:"succeeded",error:"Файл временно недоступен."});
  const t=await r.json(), art=t.result?.artifacts?.[0];
  if(!art) return Response.json({status:"succeeded",error:"Файл недоступен."});
  const f=await cy(env,"/tasks/"+encodeURIComponent(j.remote)+"/artifacts/"+encodeURIComponent(art.index),{signal:AbortSignal.timeout(15_000)});
  if(!f.ok) return Response.json({status:"succeeded",error:"Файл временно недоступен."});
  const type=(f.headers.get("Content-Type")||"").split(";")[0].trim().toLowerCase();
  if(!mediaType(j.media,type)){await f.body?.cancel();return mediaError(502,"Некорректный формат результата.");}
  const bytes=await boundedBody(f,type);if(!bytes)return mediaError(502,"Некорректный файл результата.");
  return new Response(bytes,{headers:{"Content-Type":type,"Cache-Control":"no-store"}});
}
const mediaError=(status,error)=>Response.json({error},{status,headers:{"Cache-Control":"private, no-store"}});
async function cloudResponse(env,m){
  try{
    const f=await env.MEDIA_STORE.get(objectKey(m));
    if(!f||f.size!==m.bytes||!mediaType(m.media,m.type)||f.httpMetadata?.contentType!==m.type){await f?.body?.cancel();return mediaError(503,"Файл временно недоступен.");}
    return new Response(f.body,{headers:{"Content-Type":m.type,"Content-Length":String(m.bytes),"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  }catch{return mediaError(503,"Файл временно недоступен.");}
}
async function mediaApi(request,env){
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid)return mediaError(401,"Войди через Telegram.");
  if(!archiveEnabled(env)||!env.LEDGER)return mediaError(503,"Облако пока не подключено.");
  const url=new URL(request.url),id=url.searchParams.get("id"),call=(cmd,args)=>ledger(env,cmd,args),method=request.method;
  try{
    if(url.pathname==="/api/media"&&method==="GET"&&!id)return Response.json(await call("media:list",{uid}),{headers:{"Cache-Control":"private, no-store"}});
    if(!/^[A-Za-z0-9-]{16,80}$/.test(id||""))return mediaError(400,"Некорректный ID.");
    const m=await call("media:get",{id,uid});
    if(!m)return mediaError(404,"Работа не найдена.");
    if(url.pathname==="/api/media"&&method==="DELETE"){
      if(await deleteArchived(env,call,{id,uid}))return Response.json({ok:true});
      return mediaError(409,"Работа ещё сохраняется.");
    }
    if(m.state==="deleted"||m.state==="deleting"||m.expires<=Date.now())return mediaError(410,"Работа удалена или срок хранения истёк.");
    if(m.state!=="ready")return mediaError(503,"Работа ещё сохраняется.");
    if(url.pathname==="/api/media"&&method==="GET")return cloudResponse(env,m);
    if(url.pathname==="/api/media/favorite"&&method==="POST"){
      let body;try{body=await boundedJson(request,1024);}catch(e){return mediaError(e instanceof SecurityError?e.status:400,"Некорректный запрос.");}
      if(typeof body?.favorite!=="boolean")return mediaError(400,"Некорректный запрос.");
      const item=await call("media:favorite",{id,uid,favorite:body.favorite});return item?Response.json({item},{headers:{"Cache-Control":"private, no-store"}}):mediaError(409,"Работа недоступна.");
    }
    return mediaError(405,"Метод не поддерживается.");
  }catch{return mediaError(503,"Хранилище временно недоступно.");}
}
async function historyApi(request,env) {
  if(env.PREVIEW_MODE==="1")return Response.json({error:"Preview disabled"},{status:503});
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid) return Response.json({error:"auth"},{status:401});
  if(!env.LEDGER) return Response.json({error:"config"},{status:503});
  const jobs=await ledger(env,"history",{uid});
  return Response.json({jobs:jobs.map(({id,media,status,ts,cost,archive})=>({id,media,status,ts,cost,archive}))},{headers:{"Cache-Control":"no-store"}});
}

async function adminAccountsApi(request,env){
  const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
  if(!adminControlsEnabled(env)||!env.LEDGER)return reply({error:"Управление аккаунтами пока отключено."},503);
  const actor=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!actor)return reply({error:"auth"},401);
  if(!isAdmin(env,actor))return reply({error:"forbidden"},403);
  if(!["GET","POST"].includes(request.method))return reply({error:"method"},405);
  const limited=await apiLimit(env,actor,"adminAccounts");if(limited)return limited;
  const url=new URL(request.url);
  const post=request.method==="POST",body=post?await boundedJson(request,4096):null;
  if(post&&(!body||typeof body!=="object"||Array.isArray(body)))return reply({error:"invalid"},400);
  const args=post?{uid:body.uid,id:body.id,action:body.action,amount:body.amount,reason:body.reason,actor:String(actor)}:{uid:url.searchParams.get("uid"),after:url.searchParams.get("after"),actor:String(actor)};
  const result=await ledger(env,post?"admin:account-change":"admin:accounts",args);
  const status=result.error?({not_found:404,disabled:503,conflict:409,balance_review:409,insufficient:409}[result.error]||400):200;
  return reply(result,status);
}
async function promoApi(request,env,path){
  const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
  if(!promoConfig(env)||!env.LEDGER||!env.BOT_TOKEN)return reply({error:"disabled"},503);
  const admin=path==="/api/admin/promos";if(!admin&&!env.LIMITS)return reply({error:"disabled"},503);
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid)return reply({error:"auth"},401);
  if(admin?!isAdmin(env,uid):isAdmin(env,uid))return reply({error:"forbidden"},403);
  const method=request.method;
  if(admin?!["GET","POST"].includes(method):method!=="POST")return reply({error:"method"},405);
  const limit=await apiLimit(env,uid,admin?"promoAdmin":"promoRedeem");if(limit)return limit;
  let result;
  if(admin&&method==="GET")result=await ledger(env,"promo:list",{actor:uid});
  else{
    const b=await boundedJson(request,2048);
    if(admin){
      if(b.action==="create")result=await ledger(env,"promo:create",{actor:uid,code:b.code,label:b.label,reward:b.reward,limit:b.limit,days:b.days});
      else if(b.action==="state")result=await ledger(env,"promo:state",{actor:uid,code:b.code,active:b.active});
      else return reply({error:"invalid"},400);
    }else result=await ledger(env,"promo:redeem",{uid,code:b.code,seed:await seed(env,uid)});
  }
  const status=result.error?({disabled:503,forbidden:403,conflict:409,unavailable:409,account_cap:409,global_cap:409,review:409,campaign_cap:409,not_found:404}[result.error]||400):200;
  return reply(result,status);
}
async function adminStatusApi(request,env){
  const reply=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
  if(request.method!=="GET")return reply({error:"method"},405);
  if(env.PREVIEW_MODE==="1")return reply({error:"preview disabled"},503);
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid)return reply({error:"auth"},401);
  if(!isAdmin(env,uid))return reply({error:"forbidden"},403);
  if(!env.LEDGER)return reply({error:"config"},503);
  try{
    const data=await ledger(env,"admin:status");
    const configured=Number(env.MAX_CONCURRENT_GENERATIONS);
    const concurrent=Number.isInteger(configured)&&configured>=1&&configured<=QUEUE_RULES.maxConcurrent?configured:QUEUE_RULES.defaultConcurrent;
    return reply({...data,config:{promoEnabled:!!promoConfig(env),generationEnabled:env.GENERATION_ENABLED==="1",providerConfigured:!!env.CYHUB_API_KEY,archiveEnabled:archiveEnabled(env),alertsEnabled:env.ADMIN_ALERTS_ENABLED==="1",concurrent},providerExpensesRub:null,netProfitRub:null});
  }catch{return reply({error:"unavailable"},503);}
}
async function meApi(request, env) {
  if(env.PREVIEW_MODE==="1")return Response.json({error:"Preview disabled"},{status:503});
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  const link = botLink(env,"ref_"+uid);
  const topupLink=botLink(env,"buy");
    if (isAdmin(env, uid)) return Response.json({ admin: true, free: 0, bal: 0, refs: 0, link, payments_enabled: false, prices: { photo: PHOTO_PRICES, video: PRICE_VIDEO } });
  if (!env.LIMITS) return Response.json({ error: "config" }, { status: 503 });
  const { user,freeAttemptsToday,freeAttemptsLimit } = await getUser(env, uid);
    return Response.json({ payments_enabled: !!topupLink&&starsPacks(env).length > 0, topup_link: topupLink, promo_enabled: !!promoConfig(env), free: user.free, free_attempts_today:freeAttemptsToday, free_attempts_limit:freeAttemptsLimit, bal: user.bal, refs: user.refs || 0, pending_refs: user.pendingRefs || 0, ref_max: REF_MAX, link, price_photo: PRICE_PHOTO, price_video: PRICE_VIDEO, prices: { photo: PHOTO_PRICES, video: PRICE_VIDEO } });
}

async function consentApi(request, env) {
  if(env.PREVIEW_MODE==="1")return Response.json({error:"Preview disabled"},{status:503});
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  if (!env.LIMITS) return Response.json({ error: "config" }, { status: 503 });
  const {v}=await boundedJson(request,1024);
  if(v!==CONSENT_VERSION)return Response.json({error:"Открой актуальные условия использования."},{status:400});
  await env.LIMITS.put("cons:" + uid, JSON.stringify({ v, ts: new Date().toISOString() }));
  return Response.json({ ok: true });
}

async function verifyTelegram(initData, botToken) {
  if (!botToken || !initData || initData.length > 10000) return null;
  try {
    const p = new URLSearchParams(initData);
    if(new Set(p.keys()).size!==[...p.keys()].length)return null;
    const hash = p.get("hash");
    const authDate = Number(p.get("auth_date"));
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash) || !Number.isSafeInteger(authDate)) return null;
    const now = Math.floor(Date.now() / 1000);
    if (authDate > now + 60 || now - authDate > 86400) return null;
    p.delete("hash");
    const check = [...p.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([k, v]) => k + "=" + v).join("\n");
    const enc = new TextEncoder();
    const hmac = async (key, msg) => {
      const k = await crypto.subtle.importKey("raw", key, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      return crypto.subtle.sign("HMAC", k, msg);
    };
    const secret = await hmac(enc.encode("WebAppData"), enc.encode(botToken));
    const sig = new Uint8Array(await hmac(secret, enc.encode(check)));
    const hex = [...sig].map((b) => b.toString(16).padStart(2, "0")).join("");
    let diff = 0;
    for (let i = 0; i < 64; i++) diff |= hex.charCodeAt(i) ^ hash.toLowerCase().charCodeAt(i);
    if (diff !== 0) return null;
    const user = JSON.parse(p.get("user") || "{}");
    return Number.isSafeInteger(user.id)&&user.id>0&&user.is_bot!==true?String(user.id):null;
  } catch {
    return null;
  }
}

/* ---------- Видео ---------- */
const TAIL = " Keep the face, clothes and background consistent, natural realistic motion, no morphing, no distortion.";
const VIDEO_PROMPTS = {
  alive: "The person comes alive: natural blinking, subtle breathing, a gentle warm smile, tiny head movements. Static camera." + TAIL,
  laugh: "The person laughs out loud naturally, shoulders shaking slightly, genuine joyful laughter with sound. Static camera." + TAIL,
  wind: "Cinematic shot: a soft breeze moves the hair and clothes, the person looks at the camera with a calm confident expression, subtle camera drift." + TAIL,
  dolly: "Slow cinematic dolly-in toward the person, shallow depth of field, soft film lighting, the person gives a slight smile and holds eye contact with the camera." + TAIL,
  walk: "The person walks confidently toward the camera in slow motion, cinematic tracking shot, hair and clothes moving naturally." + TAIL,
  wave: "The person waves at the camera with a friendly smile and says hello, natural gestures." + TAIL,
  snow: "Gentle snow falls around the person, cozy winter atmosphere, visible warm breath, the person smiles softly and looks at the camera." + TAIL,
  dance: "The person dances in place with fun, energetic but natural moves, upbeat mood, steady camera." + TAIL
};

async function uploadFile(env, blob) {
  const fd = new FormData();
  fd.append("file", blob, "photo.jpg");
  const up = await cy(env, "/files", { method: "POST", body: fd, signal:AbortSignal.timeout(60_000) });
  if (!up.ok) throw await cyFail(up);
  const url=(await up.json()).url;if(typeof url!=="string"||!url.startsWith("https://")||url.length>4096)throw Error("invalid upload reference");return url;
}

async function videoApi(request,env,ctx) {
  if (env.PREVIEW_MODE==="1" || env.GENERATION_ENABLED!=="1" || !env.LEDGER) return Response.json({error:"Генерация отключена в тестовой версии."},{status:503});
  if(!env.BOT_TOKEN || !env.CYHUB_API_KEY || !env.LIMITS) return Response.json({error:"Видео ещё не настроено"},{status:503});
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid) return Response.json({error:"Открой приложение через Telegram."},{status:401});
  if(!isAdmin(env,uid)&&!(await validConsent(env,uid))) return Response.json({error:"Сначала прими условия использования.",code:"consent_required"},{status:403});
  if(Number(request.headers.get("Content-Length")||0)>8*1024*1024) return Response.json({error:"Запрос слишком большой"},{status:413});
  const limited=await apiLimit(env,uid,"upload");if(limited)return limited;
  let slot;
  try {
    const data=await boundedForm(request);
    const effect=String(data.get("effect")||""),prompt=Object.hasOwn(VIDEO_PROMPTS,effect)?VIDEO_PROMPTS[effect]:null,photo=data.get("input_image_0");
    if(!prompt||!photo||typeof photo.arrayBuffer!=="function"||photo.size<1||photo.size>MAX_IMAGE||!TYPES.includes(photo.type)) return Response.json({error:"Выбери эффект и загрузи JPG, PNG или WEBP."},{status:400});
    const checked=await checkedImage(photo,MAX_IMAGE);
    slot=await takeSlot(env,uid,PRICE_VIDEO,"video",requestId(request));
    if(!slot.ok){
      if(slot.reason==="duplicate"&&slot.job)return Response.json({ok:true,task:slot.job.id,status:slot.job.status});
      return Response.json({error:slotMessage(slot)},{status:["budget_config","budget_pause","config"].includes(slot.reason)?503:429});
    }
    const url=await uploadFile(env,checked);
    const payload={model:"kling_pro",settings:{model_version:"v4.0-flash",prompt,start_frame:[url],length:5,quality:"720p"}};
    const queued=await ledger(env,"enqueue",{id:slot.job.id,uid,payload});
    if(queued?.status!=="queued")throw Error("enqueue failed");
    wakeQueue(env,ctx);
    return Response.json({ok:true,task:slot.job.id,status:"queued"});
  } catch(e) {
    if(e instanceof SecurityError&&!slot)return Response.json({error:e.message},{status:e.status});
    console.error("video error");
    try{await noteProviderPause(env,e);}catch{console.error("budget pause unavailable");}
    const refunded=await refund(env,uid,slot);
    return Response.json({error:!slot||slot.ok&&!refunded?"Статус запроса уточняется. Проверь Историю, не запускай повторно.":"Не удалось подготовить видео. Проверь историю и баланс."},{status:503});
  }
}
async function processJobs(env) {
  if(env.PREVIEW_MODE==="1"||!env.LEDGER)return;
  const archive=archiveEnabled(env);
  if(archive){
    const call=(cmd,args)=>ledger(env,cmd,args);
    for(const m of await call("media:expired"))try{await deleteArchived(env,call,{id:m.id,uid:m.uid,expired:true});}catch{console.error("archive cleanup failed");}
  }
  if(env.GENERATION_ENABLED!=="1"||!env.CYHUB_API_KEY)return;
  const now=Date.now(),jobs=await ledger(env,"pending");
  // Bounded batch: at most 5 status checks, 5 expiry transitions, 3 dispatches per tick.
  const expired=jobs.filter(j=>(j.status==="preparing"&&now-j.ts>=QUEUE_RULES.prepareMs)||(j.status==="queued"&&now-j.ts>=QUEUE_RULES.queueMs)||(j.status==="starting"&&now-(j.started||j.ts)>=QUEUE_RULES.startMs)).slice(0,archive?3:5);
  for(const j of expired){
    try{
      if(j.status==="starting"){
        await ledger(env,"uncertain",{id:j.id,attempt:j.attempt,expectedStatus:"starting"});
        console.error("stale dispatch requires reconciliation:",j.id);
      }else await ledger(env,"settle",{id:j.id,status:"failed",expectedStatus:j.status});
    }catch(e){console.error("queue expiry:",e.message);}
  }
  const checking=jobs.filter(j=>j.status==="running"||(j.status==="uncertain"&&j.remote));
  if(archive&&checking.length>3){const offset=Math.floor(now/60_000)%checking.length;checking.push(...checking.splice(0,offset));}
  for(const j of checking.slice(0,archive?3:5)){
    try{await inspectJob(env,j);}catch(e){console.error("job reconciliation:",e.message);}
  }
  for(let n=0;n<(archive?2:3);n++)await dispatchOne(env);
}

const supportResponse=(data,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"}});
const supportError=e=>({rate:"Подожди минуту перед следующим запросом.",message:"Проверь длину сообщения.",not_found:"Обращение не найдено.",closed:"Сначала открой обращение.",ineligible:"Для этой задачи автоматическая сверка недоступна.",status:"Неверный статус.",id:"Неверный ID.",uid:"Неверный ID пользователя."}[e]||"Запрос не выполнен.");
const supportResult=r=>r.error?supportResponse({error:supportError(r.error)},r.error==="rate"?429:r.error==="not_found"?404:["closed","ineligible"].includes(r.error)?409:400):supportResponse(r);
async function supportBody(request){
  if(Number(request.headers.get("Content-Length"))>8192)throw Error("body");
  const reader=request.body?.getReader();if(!reader)throw Error("body");
  const decoder=new TextDecoder();let raw="",size=0;
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>8192){await reader.cancel();throw Error("body");}raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}
  finally{reader.releaseLock();}
  const b=JSON.parse(raw);if(!b||typeof b!=="object"||Array.isArray(b))throw Error("body");return b;
}
async function legacyThread(env,uid){
  if(!env.LIMITS)return [];
  const raw=await env.LIMITS.get("th:"+uid);
  if(!raw)return [];
  try{return JSON.parse(raw);}catch{return [];}
}
async function supportRead(env,uid){
  const r=await ledger(env,"support:thread",{uid});
  return r.status===null?ledger(env,"support:thread",{uid,legacy:await legacyThread(env,uid)}):r;
}
async function telegramSupport(env,chat_id,text){
  if(!env.BOT_TOKEN)return false;
  try{return (await tg(env,"sendMessage",{chat_id,text},AbortSignal.timeout(8000))).ok===true;}catch{return false;}
}
async function deliverSupportReply(env,uid,text,id){
  await supportRead(env,uid);
  const r=await ledger(env,"support:reply",{uid,text,id});
  if(!r.ok||r.duplicate)return r;
  const delivered=await telegramSupport(env,uid,"Поддержка AI Bratishka:\n"+text);
  const result=await ledger(env,"support:delivery",{uid,id,delivered});
  return {...r,delivery:result.delivery};
}
async function supportApi(request,env){
  if(env.PREVIEW_MODE==="1"||!env.LEDGER||!env.ADMIN_ID)return supportResponse({error:"Поддержка недоступна. Напиши на jonni00057@yandex.ru"},503);
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid)return supportResponse({error:"Открой приложение заново через Telegram."},401);
  let b;try{b=await supportBody(request);}catch{return supportResponse({error:"Неверное сообщение."},400);}
  try{
    await supportRead(env,uid);
    const r=await ledger(env,"support:user",{uid,text:typeof b.text==="string"?b.text.trim():"",id:b.id??crypto.randomUUID()});
    if(r.ok&&!r.duplicate&&r.notify)await telegramSupport(env,String(env.ADMIN_ID),"🆘 Поддержка [id:"+uid+"]\nОткрой панель управления или ответь на это сообщение.");
    if(r.error)return supportResult(r);
    return supportResponse({ok:true,status:r.status});
  }catch{return supportResponse({error:"Поддержка временно недоступна."},503);}
}
async function supportThread(request,env){
  if(env.PREVIEW_MODE==="1"||!env.LEDGER)return supportResponse({error:"Поддержка недоступна."},503);
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid)return supportResponse({error:"auth"},401);
  try{return supportResponse(await supportRead(env,uid));}catch{return supportResponse({error:"Поддержка временно недоступна."},503);}
}
const publicJob=j=>({id:j.id,uid:j.uid,media:j.media,status:j.status,ts:j.ts,cost:j.cost,kind:j.kind,attempt:j.attempt,hasRemote:!!j.remote});
async function adminHelpApi(request,env,path){
  if(!["GET","POST"].includes(request.method))return supportResponse({error:"method"},405);
  if(env.PREVIEW_MODE==="1"||!env.LEDGER)return supportResponse({error:"Preview / конфигурация"},503);
  const uid=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!uid)return supportResponse({error:"auth"},401);
  if(!isAdmin(env,uid))return supportResponse({error:"forbidden"},403);
  const url=new URL(request.url);
  let b;if(request.method==="POST"){try{b=await supportBody(request);}catch{return supportResponse({error:"Неверный запрос."},400);}}
  try{
    if(path==="/api/admin/support"){
      if(request.method==="GET"&&!url.searchParams.has("uid"))return supportResult(await ledger(env,"support:list",{status:url.searchParams.get("status")||"open"}));
      const target=request.method==="GET"?url.searchParams.get("uid"):b.uid;
      if(typeof target!=="string"||!/^\d{1,20}$/.test(target))return supportResult({error:"uid"});
      if(request.method==="GET")return supportResponse(await supportRead(env,target));
      if(b.action==="reply")return supportResult(await deliverSupportReply(env,target,typeof b.text==="string"?b.text.trim():"",b.id));
      if(["close","reopen"].includes(b.action)){await supportRead(env,target);return supportResult(await ledger(env,"support:status",{uid:target,action:b.action}));}
      return supportResponse({error:"Неверное действие."},400);
    }
    if(request.method==="GET")return supportResponse({jobs:(await ledger(env,"pending")).sort((a,b)=>a.ts-b.ts).map(publicJob)});
    if(b.action!=="recheck"||!env.CYHUB_API_KEY)return supportResponse({error:"Сверка недоступна."},503);
    const r=await ledger(env,"admin:recheck",{id:b.id});
    if(!r.ok)return supportResult(r);
    await inspectJob(env,r.job);
    const j=await ledger(env,"get",{id:r.job.id});
    return supportResponse({ok:true,job:publicJob(j)});
  }catch{return supportResponse({error:"Временно недоступно. Проверь статус перед повтором."},503);}
}

/* ---------- Пополнение баланса ---------- */
function sendPacks(env, chatId) {
  const packs=starsPacks(env);
  if(!packs.length)return tg(env,"sendMessage",{chat_id:chatId,text:"Оплата пока недоступна."});
  return tg(env,"sendMessage",{chat_id:chatId,text:"Выбери пакет пополнения внутреннего баланса. Оплата только в Telegram Stars (⭐).",reply_markup:{inline_keyboard:packs.map(p=>[{text:p.credit+" ₽ на баланс · "+p.stars+" ⭐",callback_data:"stars:"+p.credit}])}});
}
async function sendStarsInvoice(env,chatId,credit){
  const pack=starsPacks(env).find(p=>p.credit===credit);
  if(!pack)return sendPacks(env,chatId);
  const uid=String(chatId),id=crypto.randomUUID().replace(/-/g,"");
  const order=await ledger(env,"stars:create",{id,uid,...pack});
  if(!order.ok)return tg(env,"sendMessage",{chat_id:chatId,text:"Не удалось подготовить счёт. Попробуй позже."});
  const result=await tg(env,"sendInvoice",{chat_id:chatId,title:"AI Bratishka · "+credit+" ₽ на баланс",description:"Внутренний баланс AI Bratishka. Оплата в Telegram Stars.",payload:invoicePayload(id),currency:"XTR",prices:[{label:"Пополнение",amount:pack.stars}],start_parameter:"buy"});
  if(!result?.ok)return tg(env,"sendMessage",{chat_id:chatId,text:"Не удалось отправить счёт. Проверь чат перед повтором."});
}
async function starsCheckout(q,env){
  const id=parseInvoice(q.invoice_payload);
  const response={pre_checkout_query_id:q.id,ok:false,error_message:"Счёт недействителен или оплата недоступна. Создай новый счёт."};
  if(id&&starsPacks(env).length&&q.from&&!q.from.is_bot){
    const checked=await ledger(env,"stars:checkout",{id,uid:String(q.from.id),currency:q.currency,stars:q.total_amount,query:q.id});
    if(checked.ok){response.ok=true;delete response.error_message;}
  }
  const sent=await tg(env,"answerPreCheckoutQuery",response,AbortSignal.timeout(6000));
  if(!sent?.ok)throw Error("checkout response failed");
}
async function handleCallback(cb, env) {
  await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
  if(!cb.from||cb.from.is_bot||cb.message?.chat?.type!=="private"||cb.message.chat.id!==cb.from.id)return;
  const m=String(cb.data||"").match(/^stars:(\d+)$/);
  if(m)return sendStarsInvoice(env,cb.from.id,Number(m[1]));
  if(/^buy:\d+$/.test(String(cb.data||"")))return sendPacks(env,cb.from.id);
}
async function recordStarReview(env,kind,details,reason){
  await ledger(env,"stars:review",{...details,kind,reason});
}
async function handleStarRefundReceipt(m,env){
  const sp=m.refunded_payment;
  if(m.chat.type!=="private"||sp.currency!=="XTR")return;
  const details={id:parseInvoice(sp.invoice_payload),uid:String(m.chat.id),currency:sp.currency,stars:sp.total_amount,charge:sp.telegram_payment_charge_id};
  const r=details.id?await ledger(env,"stars:refunded",details):{ok:false,reason:"unknown_order"};
  if(!r.ok)await recordStarReview(env,"refunded",details,r.reason);
}
async function adminPaymentsApi(request,env){
  if(env.PREVIEW_MODE==="1"||!env.LEDGER)return supportResponse({error:"Preview / конфигурация"},503);
  const admin=await verifyTelegram(request.headers.get("X-Telegram-Init-Data"),env.BOT_TOKEN);
  if(!admin)return supportResponse({error:"auth"},401);
  if(!isAdmin(env,admin))return supportResponse({error:"forbidden"},403);
  if(request.method==="GET"){
    const id=new URL(request.url).searchParams.get("id");
    const result=await ledger(env,id?"stars:get":"stars:list",id?{id}:{});
    return supportResponse({...result,refundsEnabled:starsRefundsEnabled(env)},result.ok?200:404);
  }
  if(request.method!=="POST")return supportResponse({error:"method"},405);
  const b=await boundedJson(request,2048);
  if(typeof b.id!=="string"||! /^[a-f0-9]{32}$/.test(b.id))return supportResponse({error:"Неверный ID счёта"},400);
  if(b.action==="refund"){
    if(!starsRefundsEnabled(env))return supportResponse({error:"Возвраты отключены"},503);
    if(b.confirm!==b.id)return supportResponse({error:"Подтверди возврат"},400);
    const attempt=crypto.randomUUID().replace(/-/g,"");
    const r=await ledger(env,"stars:refund_reserve",{id:b.id,attempt});
    if(!r.ok)return supportResponse({error:r.reason==="spent_balance"?"Недостаточно доступного баланса. Нужна ручная сверка.":"Возврат уже начат или недоступен."},409);
    const o=r.order;
    let sent;
    try{sent=await tg(env,"refundStarPayment",{user_id:Number(o.uid),telegram_payment_charge_id:o.charge},AbortSignal.timeout(8000));}catch{}
    if(sent?.ok===true&&sent.result===true){
      const settled=await ledger(env,"stars:refunded",{id:o.id,uid:o.uid,currency:"XTR",stars:o.stars,charge:o.charge});
      if(!settled.ok)throw Error("Refund reconciliation needed");
      return supportResponse({ok:true,status:settled.status});
    }
    const result=await ledger(env,"stars:refund_uncertain",{id:o.id,attempt});
    return supportResponse({ok:true,status:result.status||"refund_uncertain"});
  }
  if(b.action==="resolve_external"){
    if(!starsRefundsEnabled(env))return supportResponse({error:"Сверка Stars отключена"},503);
    if(b.confirm!==b.id)return supportResponse({error:"Подтверди корректировку баланса"},400);
    const r=await ledger(env,"stars:resolve_external",{id:b.id});
    return r.ok?supportResponse(r):supportResponse({error:"Пока нет доступного баланса для корректировки или операция уже закрыта."},409);
  }
  if(b.action==="recheck"){
    if(!starsRefundsEnabled(env))return supportResponse({error:"Сверка Stars отключена"},503);
    const r=await ledger(env,"stars:get",{id:b.id});
    if(!r.ok||!["refund_pending","refund_uncertain"].includes(r.order.status))return supportResponse({error:"Нет возврата для сверки"},409);
    const o=r.order;
    // Read-only: lack of a match is NOT proof that the refund failed.
    const response=await tg(env,"getStarTransactions",{limit:100},AbortSignal.timeout(8000));
    if(!response?.ok||!Array.isArray(response.result?.transactions))return supportResponse({error:"История Telegram недоступна"},503);
    const found=response.result.transactions.some(t=>t.id===o.charge&&Math.abs(t.amount)===o.stars&&(!t.nanostar_amount)&&!t.source&&t.receiver?.type==="user"&&String(t.receiver.user?.id)===o.uid);
    if(!found)return supportResponse({ok:true,status:"refund_uncertain"});
    const settled=await ledger(env,"stars:refunded",{id:o.id,uid:o.uid,currency:"XTR",stars:o.stars,charge:o.charge});
    return supportResponse(settled,settled.ok?200:409);
  }
  return supportResponse({error:"Неизвестное действие"},400);
}
async function handlePayment(m,env,origin) {
  if(m.chat.type!=="private"||!m.from||m.from.is_bot||m.chat.id!==m.from.id)return;
  const sp=m.successful_payment,uid=String(m.from.id);
  if(sp.currency==="XTR"){
    const id=parseInvoice(sp.invoice_payload);
    if(!id){await recordStarReview(env,"paid",{uid,stars:sp.total_amount,charge:sp.telegram_payment_charge_id},"unknown_order");return;}
    // Previously checked-out orders settle even if new purchases are now paused.
    const r=await ledger(env,"stars:paid",{id,uid,currency:sp.currency,stars:sp.total_amount,charge:sp.telegram_payment_charge_id,seed:await seed(env,uid)});
    if(!r.ok){await recordStarReview(env,"paid",{id,uid,stars:sp.total_amount,charge:sp.telegram_payment_charge_id},r.reason);return;}
    if(!r.duplicate)try{await say(env,m.chat.id,"Оплата зачислена. Баланс: "+r.balance+" ₽.",origin);}catch{console.error("Stars receipt notification failed");}
    return;
  }
  // Accept only already completed legacy RUB invoices; do not create new ones.
  if(sp.invoice_payload!=="topup" || sp.currency!=="RUB" || !Number.isSafeInteger(sp.total_amount) || sp.total_amount%100!==0 || !sp.telegram_payment_charge_id) return;
  const rub=sp.total_amount/100;
  if(rub<TOPUP_MIN||rub>TOPUP_MAX) return;
  const r=await ledger(env,"credit",{uid,amount:rub,key:"pay:"+sp.telegram_payment_charge_id,seed:await seed(env,uid)});
  if(!r.duplicate) return say(env,m.chat.id,"Оплата зачислена. Баланс: "+r.user.bal+" ₽.",origin);
}

/* ---------- Сохранение результата в чат ---------- */
async function sendFileApi(request, env) {
  if(env.PREVIEW_MODE==="1")return Response.json({error:"Preview disabled"},{status:503});
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  const limited=await apiLimit(env,uid,"sendfile");if(limited)return limited;
  const f=await checkedImage((await boundedForm(request,11*1024*1024)).get("file"),10*1024*1024);
  const out = new FormData();
  out.append("chat_id", String(uid));
  out.append("photo", f, "AI-Bratishka."+({"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[f.type]));
  out.append("caption", "✨ Твоя работа из AI Bratishka. Нажми на фото и выбери «Сохранить».");
  const r = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendPhoto", { method: "POST", body: out,signal:AbortSignal.timeout(15000) });
  const j = await r.json().catch(() => ({}));
  return j.ok ? Response.json({ ok: true }) : Response.json({ error: "Telegram не принял файл" }, { status: 502 });
}

