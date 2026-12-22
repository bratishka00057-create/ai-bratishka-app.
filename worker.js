const BOT_USERNAME = "AI_Bratishka_AI_bot";
const CYHUB = "https://api.cyhub.ai/v1";
const MAX_IMAGE = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

const FREE_START = 1;        // бесплатных проб новому человеку
const FREE_PER_FRIEND = 1;   // бонус за каждого приглашённого друга
const REF_MAX = 10;          // максимум друзей, за которых даётся бонус
const FREE_DAILY_CAP = 50;   // всего бесплатных проб в день на весь сервис

const PHOTO_PRICES = { "1K": 30, "2K": 36, "4K": 45 }; // цены фото по качеству, ₽
const PRICE_PHOTO = PHOTO_PRICES["1K"];
const PRICE_VIDEO = 170;     // цена одного видео (5 сек), ₽
const TOPUP = [100, 300, 500, 1000, 2000]; // кнопки пополнения, ₽
const TOPUP_MIN = 50, TOPUP_MAX = 15000;

const MSG_NONE = "Бесплатная проба использована. Пополни баланс: напиши боту /buy. Или пригласи друга: /invite.";
const MSG_CAP = "Бесплатные пробы на сегодня закончились у всех. Приходи завтра!";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/") {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    if (request.method === "POST" && path === "/api/generate") return generateApi(request, env);
    if (request.method === "GET" && path === "/api/task") return taskApi(request, env);
    if (request.method === "POST" && path === "/api/video") return videoApi(request, env);
    if (request.method === "POST" && path === "/api/support") return supportApi(request, env);
    if (request.method === "POST" && path === "/api/sendfile") return sendFileApi(request, env);
    if (request.method === "GET" && path === "/api/support") return supportThread(request, env);
    if (request.method === "GET" && path === "/api/me") return meApi(request, env);
    if (request.method === "POST" && path === "/api/consent") return consentApi(request, env);

    if (path === "/setup") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) {
        return new Response("Forbidden", { status: 403 });
      }
      const hook = await tg(env, "setWebhook", {
        url: url.origin + "/webhook",
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ["message", "callback_query", "pre_checkout_query"],
      });
      const menu = await tg(env, "setChatMenuButton", {
        menu_button: { type: "web_app", text: "Студия", web_app: { url: url.origin } },
      });
      return Response.json({ hook, menu });
    }

    if (path === "/webhook" && request.method === "POST") {
      if (!env.WEBHOOK_SECRET || request.headers.get("X-Telegram-Bot-Api-Secret-Token") !== env.WEBHOOK_SECRET) {
        return new Response("Forbidden", { status: 403 });
      }
      const update = await request.json();
      ctx.waitUntil(handleUpdate(update, env, url.origin).catch((e) => console.error(e)));
      return new Response("OK");
    }

    if (request.method === "GET") return env.ASSETS.fetch(request);
    return new Response("Not found", { status: 404 });
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(processJobs(env).catch((e) => console.error("jobs error:", e.message)));
  },
};

/* ---------- Пользователи, пробы, рефералы ---------- */
const isAdmin = (env, uid) => env.ADMIN_ID && String(uid) === String(env.ADMIN_ID);
const today = () => new Date().toISOString().slice(0, 10);

async function getUser(env, uid) {
  const raw = await env.LIMITS.get("usr:" + uid);
  if (raw) {
    const user = JSON.parse(raw);
    if (user.bal == null) { user.bal = (user.paid || 0) * PRICE_PHOTO; user.paid = 0; }
    return { user, isNew: false };
  }
  const user = { free: FREE_START, bal: 0, refs: 0 };
  await env.LIMITS.put("usr:" + uid, JSON.stringify(user));
  return { user, isNew: true };
}
const saveUser = (env, uid, user) => env.LIMITS.put("usr:" + uid, JSON.stringify(user));
const capUsed = async (env) => Number((await env.LIMITS.get("g:" + today())) || 0);
const setCap = (env, n) => env.LIMITS.put("g:" + today(), String(Math.max(0, n)), { expirationTtl: 172800 });

async function takeSlot(env, uid, price) {
  price = price || PRICE_PHOTO;
  if (isAdmin(env, uid)) return { ok: true, kind: "admin", left: "безлимит", cost: 0 };
  if (!env.LIMITS) return { ok: false, reason: "config" };
  const { user } = await getUser(env, uid);
  if (user.free > 0 && price === PRICE_PHOTO) {
    const used = await capUsed(env);
    if (used < FREE_DAILY_CAP) {
      user.free--;
      await saveUser(env, uid, user);
      await setCap(env, used + 1);
      return { ok: true, kind: "free", left: "баланс " + user.bal + " ₽", cost: 0 };
    }
    if (user.bal < price) return { ok: false, reason: "cap" };
  }
  if (user.bal >= price) {
    user.bal -= price;
    await saveUser(env, uid, user);
    return { ok: true, kind: "paid", left: "баланс " + user.bal + " ₽", cost: price };
  }
  return { ok: false, reason: "none" };
}

async function refund(env, uid, slot) {
  if (!slot || !slot.ok || slot.kind === "admin") return;
  const { user } = await getUser(env, uid);
  if (slot.kind === "paid") user.bal += (slot.cost || 0);
  else {
    user.free++;
    await setCap(env, (await capUsed(env)) - 1);
  }
  await saveUser(env, uid, user);
}

function slotMessage(slot) {
  if (slot.reason === "config") return "Лимиты ещё не настроены. Попробуй позже.";
  return slot.reason === "cap" ? MSG_CAP : MSG_NONE;
}

async function applyReferral(env, uid, text) {
  if (!env.LIMITS) return;
  const { isNew } = await getUser(env, uid);
  const m = text.match(/^\/start\s+ref_(\d+)/);
  if (!isNew || !m || m[1] === String(uid)) return;
  const raw = await env.LIMITS.get("usr:" + m[1]);
  if (!raw) return;
  const inviter = JSON.parse(raw);
  if ((inviter.refs || 0) >= REF_MAX) return;
  inviter.refs = (inviter.refs || 0) + 1;
  inviter.free += FREE_PER_FRIEND;
  await saveUser(env, m[1], inviter);
  await tg(env, "sendMessage", { chat_id: Number(m[1]), text: "🎉 Твой друг запустил бота. Тебе +" + FREE_PER_FRIEND + " бесплатная генерация!" });
}

/* ---------- Telegram bot ---------- */
function tg(env, method, body) {
  return fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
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
  if (update.pre_checkout_query) return tg(env, "answerPreCheckoutQuery", { pre_checkout_query_id: update.pre_checkout_query.id, ok: true });
  if (update.callback_query) return handleCallback(update.callback_query, env);
  const m = update.message;
  if (!m || !m.chat) return;
  if (m.successful_payment) return handlePayment(m, env, origin);
  const chatId = m.chat.id;
  const uid = m.from ? m.from.id : chatId;
  const text = (m.text || m.caption || "").trim();

  if (isAdmin(env, uid) && m.reply_to_message && m.reply_to_message.text && text) {
    const mm = m.reply_to_message.text.match(/\[id:(\d+)\]/);
    if (mm) {
      await addMsg(env, mm[1], "admin", text);
      await tg(env, "sendMessage", { chat_id: Number(mm[1]), text: "Поддержка AI Bratishka:\n" + text });
      return tg(env, "sendMessage", { chat_id: chatId, text: "Отправлено ✅" });
    }
  }

  if (isAdmin(env, uid) && text.startsWith("/grant")) {
    const gm = text.match(/^\/grant\s+(\d+)\s+(\d+)/);
    if (!gm) return say(env, chatId, "Формат: /grant ID сумма_в_рублях", origin);
    const g = await getUser(env, gm[1]);
    g.user.bal += Number(gm[2]);
    await saveUser(env, gm[1], g.user);
    await tg(env, "sendMessage", { chat_id: Number(gm[1]), text: "На баланс начислено " + gm[2] + " ₽ ✅" });
    return say(env, chatId, "Начислено " + gm[2] + " ₽ пользователю " + gm[1], origin);
  }

  if (text.startsWith("/pay")) {
    const pm = text.match(/^\/pay\s+(\d+)/);
    return pm ? sendInvoiceRub(env, chatId, Number(pm[1]), origin) : say(env, chatId, "Напиши сумму, например: /pay 750", origin);
  }
  if (/^\/start\s+buy/.test(text) || text.startsWith("/buy")) return sendPacks(env, chatId);

  if (text.startsWith("/start")) {
    await applyReferral(env, uid, text);
    return say(env, chatId,
      "Привет! Я AI Bratishka ✨\n\nФото, стили и AI-образы создаются в студии. Нажми кнопку ниже.\n\n" +
      "У тебя есть бесплатная проба. Пригласи друга командой /invite и получи ещё одну.", origin);
  }

  if (text.startsWith("/invite")) {
    return say(env, chatId,
      "Твоя ссылка для друзей:\nhttps://t.me/" + BOT_USERNAME + "?start=ref_" + uid + "\n\n" +
      "За каждого нового друга, который запустит бота, ты получишь +" + FREE_PER_FRIEND + " бесплатную генерацию (до " + REF_MAX + " друзей).", origin);
  }

  if (text.startsWith("/balance")) {
    if (!env.LIMITS) return say(env, chatId, "Лимиты ещё не настроены.", origin);
    const { user } = await getUser(env, uid);
    return say(env, chatId, "Баланс: " + user.bal + " ₽\nБесплатных фото: " + user.free + "\nПриглашено друзей: " + (user.refs || 0) + "\n\nФото " + PRICE_PHOTO + " ₽, видео " + PRICE_VIDEO + " ₽. Пополнить: /buy", origin);
  }

  return say(env, chatId, "Создавать фото удобнее в студии: выбери шаблон, загрузи фото и получи результат.", origin);
}

/* ---------- Поставщик нейросетей (CyHUB) ---------- */
function cy(env, path, init) {
  const o = init || {};
  return fetch(CYHUB + path, { ...o, headers: { Authorization: "Bearer " + env.CYHUB_API_KEY, ...(o.headers || {}) } });
}

async function cyFail(r) {
  let code = "http_" + r.status, message = "";
  try {
    const j = await r.json();
    if (j && j.error) { code = j.error.code || code; message = j.error.message || ""; }
  } catch (e) {}
  const err = new Error(code + ": " + message);
  err.code = code;
  return err;
}

async function startPhoto(env, prompt, photos, ratio, quality) {
  const settings = { model: "nano-banana-3", prompt, size: ratio, resolution: quality || "1K" };
  if (photos.length) {
    const urls = [];
    for (const ph of photos) urls.push(await uploadFile(env, ph));
    settings.image_urls = urls;
  }
  const r = await cy(env, "/tasks", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
    body: JSON.stringify({ model: "banana_pro", settings }),
  });
  if (!r.ok) throw await cyFail(r);
  return (await r.json()).id;
}

/* ---------- API для приложения ---------- */
async function generateApi(request, env) {
  if (!env.BOT_TOKEN) return Response.json({ error: "Не настроена проверка Telegram" }, { status: 503 });
  if (!env.CYHUB_API_KEY) return Response.json({ error: "Генерация ещё не настроена" }, { status: 503 });
  if (Number(request.headers.get("Content-Length") || 0) > 8 * 1024 * 1024) {
    return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
  }
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  if (env.LIMITS && !isAdmin(env, uid) && !(await env.LIMITS.get("cons:" + uid))) {
    return Response.json({ error: "Сначала прими условия использования." }, { status: 403 });
  }

  let slot = null;
  try {
    const data = await request.formData();
    const prompt = String(data.get("prompt") || "").trim();
    const width = Number(data.get("width") || 1024);
    const height = Number(data.get("height") || 1024);
    if (!prompt) return Response.json({ error: "Напиши описание" }, { status: 400 });
    if (prompt.length > 4500) return Response.json({ error: "Описание слишком длинное" }, { status: 400 });
    const files = [];
    for (const key of ["input_image_0", "input_image_1"]) {
      const ph = data.get(key);
      if (ph && typeof ph.arrayBuffer === "function" && ph.size > 0) {
        if (ph.size > MAX_IMAGE) return Response.json({ error: "Фото слишком большое" }, { status: 413 });
        if (!TYPES.includes(ph.type)) return Response.json({ error: "Поддерживаются JPG, PNG и WEBP" }, { status: 400 });
        files.push(new Blob([await ph.arrayBuffer()], { type: ph.type }));
      }
    }
    const wantRatio = String(data.get("ratio") || "");
    const ratio = ["1:1", "3:4", "4:3", "2:3", "3:2", "4:5", "5:4", "9:16", "16:9"].includes(wantRatio) ? wantRatio : (width > height * 1.2 ? "4:3" : height > width * 1.2 ? "3:4" : "1:1");

      const qraw = String(data.get("quality") || "1K");
    const quality = PHOTO_PRICES[qraw] ? qraw : "1K";
    slot = await takeSlot(env, uid, PHOTO_PRICES[quality]);
    if (!slot.ok) {
      return Response.json({ error: slotMessage(slot) }, { status: slot.reason === "config" ? 503 : 429 });
    }

        const id = await startPhoto(env, prompt, files, ratio, quality);
    await env.LIMITS.put("task:" + id, JSON.stringify({ uid, kind: slot.kind, cost: slot.cost, refunded: false }), { expirationTtl: 86400 });
    return Response.json({ task: id, left: slot.left });
  } catch (e) {
    console.error("generate error:", e.message);
    await refund(env, uid, slot);
    const c = e.code || "";
    if (c === "insufficient_funds") return Response.json({ error: "Сервис временно недоступен. Деньги не списаны." }, { status: 503 });
    if (c === "too_many_active") return Response.json({ error: "Сейчас много запросов. Попробуй через минуту. Деньги не списаны." }, { status: 429 });
    return Response.json({ error: "Не удалось создать изображение. Деньги не списаны." }, { status: 500 });
  }
}

async function taskApi(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id)) return Response.json({ error: "bad id" }, { status: 400 });
  const raw = await env.LIMITS.get("task:" + id);
  const rec = raw ? JSON.parse(raw) : null;
  if (!rec || String(rec.uid) !== String(uid)) return Response.json({ error: "not found" }, { status: 404 });

  const r = await cy(env, "/tasks/" + id);
  if (!r.ok) return Response.json({ status: "running" });
  const t = await r.json();

  if (t.status === "succeeded") {
    const art = t.result && t.result.artifacts && t.result.artifacts[0];
    if (!art) return Response.json({ status: "failed", error: "Результат не получен" });
    const f = await cy(env, "/tasks/" + id + "/artifacts/" + art.index);
    if (!f.ok) return Response.json({ status: "running" });
    return new Response(f.body, { headers: { "Content-Type": f.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "no-store" } });
  }
  if (t.status === "failed" || t.status === "cancelled") {
    if (!rec.refunded) {
      rec.refunded = true;
      await env.LIMITS.put("task:" + id, JSON.stringify(rec), { expirationTtl: 86400 });
      await refund(env, uid, { ok: true, kind: rec.kind, cost: rec.cost || 0 });
    }
    return Response.json({ status: "failed", error: "Не удалось создать изображение. Деньги не списаны." });
  }
  return Response.json({ status: t.status || "running" });
}

async function meApi(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  const link = "https://t.me/" + BOT_USERNAME + "?start=ref_" + uid;
    if (isAdmin(env, uid)) return Response.json({ admin: true, free: 0, bal: 0, refs: 0, link, prices: { photo: PHOTO_PRICES, video: PRICE_VIDEO } });
  if (!env.LIMITS) return Response.json({ error: "config" }, { status: 503 });
  const { user } = await getUser(env, uid);
    return Response.json({ free: user.free, bal: user.bal, refs: user.refs || 0, link, price_photo: PRICE_PHOTO, price_video: PRICE_VIDEO, prices: { photo: PHOTO_PRICES, video: PRICE_VIDEO } });
}

async function consentApi(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  if (!env.LIMITS) return Response.json({ error: "config" }, { status: 503 });
  let v = "";
  try { v = String((await request.json()).v || ""); } catch (e) {}
  await env.LIMITS.put("cons:" + uid, JSON.stringify({ v, ts: new Date().toISOString() }));
  return Response.json({ ok: true });
}

async function verifyTelegram(initData, botToken) {
  if (!initData || initData.length > 10000) return null;
  try {
    const p = new URLSearchParams(initData);
    const hash = p.get("hash");
    const authDate = Number(p.get("auth_date"));
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash) || !Number.isFinite(authDate)) return null;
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
    return user.id ? String(user.id) : null;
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
  const up = await cy(env, "/files", { method: "POST", body: fd });
  if (!up.ok) throw await cyFail(up);
  return (await up.json()).url;
}

async function videoApi(request, env) {
  if (!env.BOT_TOKEN || !env.CYHUB_API_KEY) return Response.json({ error: "Видео ещё не настроено" }, { status: 503 });
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  if (!env.LIMITS) return Response.json({ error: "Хранилище не настроено" }, { status: 503 });
  if (!isAdmin(env, uid) && !(await env.LIMITS.get("cons:" + uid))) {
    return Response.json({ error: "Сначала прими условия использования." }, { status: 403 });
  }

  let kind = "admin", cost = 0;
  if (!isAdmin(env, uid)) {
    const { user } = await getUser(env, uid);
    if (user.bal < PRICE_VIDEO) return Response.json({ error: "Видео стоит " + PRICE_VIDEO + " ₽, на балансе " + user.bal + " ₽. Пополни баланс: напиши боту /buy" }, { status: 402 });
    user.bal -= PRICE_VIDEO;
    await saveUser(env, uid, user);
    kind = "paid"; cost = PRICE_VIDEO;
  }

  try {
    const data = await request.formData();
    const prompt = VIDEO_PROMPTS[String(data.get("effect") || "")];
    const photo = data.get("input_image_0");
    if (!prompt) throw Object.assign(new Error("bad effect"), { code: "bad_input" });
    if (!photo || typeof photo.arrayBuffer !== "function" || photo.size < 1 || photo.size > MAX_IMAGE || !TYPES.includes(photo.type)) {
      throw Object.assign(new Error("bad photo"), { code: "bad_input" });
    }
    const url = await uploadFile(env, new Blob([await photo.arrayBuffer()], { type: photo.type }));
    const r = await cy(env, "/tasks", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": crypto.randomUUID() },
      body: JSON.stringify({ model: "kling_pro", settings: { model_version: "v4.0-flash", prompt, start_frame: [url], length: 5, quality: "720p" } }),
    });
    if (!r.ok) throw await cyFail(r);
    const id = (await r.json()).id;
    const jobs = JSON.parse((await env.LIMITS.get("jobs")) || "[]");
    jobs.push({ id, uid, kind, cost, ts: Date.now(), tries: 0 });
    await env.LIMITS.put("jobs", JSON.stringify(jobs));
    return Response.json({ ok: true, task: id });
  } catch (e) {
    console.error("video error:", e.message);
    await refund(env, uid, { ok: true, kind, cost });
    if (e.code === "bad_input") return Response.json({ error: "Выбери эффект и загрузи фото (JPG, PNG или WEBP)." }, { status: 400 });
    if (e.code === "insufficient_funds") return Response.json({ error: "Сервис временно недоступен. Деньги не списаны." }, { status: 503 });
    return Response.json({ error: "Не удалось запустить видео. Деньги не списаны." }, { status: 500 });
  }
}

async function processJobs(env) {
  const raw = await env.LIMITS.get("jobs");
  const jobs = JSON.parse(raw || "[]");
  if (!jobs.length) return;
  const keep = [];
  for (const j of jobs) {
    try {
      const r = await cy(env, "/tasks/" + j.id);
      if (!r.ok) { keep.push(j); continue; }
      const t = await r.json();
      if (t.status === "succeeded") {
        const art = t.result && t.result.artifacts && t.result.artifacts[0];
        const f = art ? await cy(env, "/tasks/" + j.id + "/artifacts/" + art.index) : null;
        if (!f || !f.ok) throw new Error("download failed");
        const fd = new FormData();
        fd.append("chat_id", String(j.uid));
        fd.append("video", await f.blob(), "video.mp4");
        fd.append("caption", "✨ Твоё видео готово! AI Bratishka");
        fd.append("supports_streaming", "true");
        const resp = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendVideo", { method: "POST", body: fd });
        const jr = await resp.json();
        if (!jr.ok) throw new Error("sendVideo: " + (jr.description || ""));
      } else if (t.status === "failed" || t.status === "cancelled") {
        await refund(env, j.uid, { ok: true, kind: j.kind, cost: j.cost || 0 });
        await tg(env, "sendMessage", { chat_id: Number(j.uid), text: "Не удалось создать видео 😔 Деньги возвращены на баланс, попробуй ещё раз." });
      } else if (Date.now() - j.ts > 45 * 60 * 1000) {
        await tg(env, "sendMessage", { chat_id: Number(j.uid), text: "Видео заняло слишком долго и не получилось. Напиши в поддержку, если списались деньги." });
      } else {
        keep.push(j);
      }
    } catch (e) {
      console.error("job error:", e.message);
      j.tries = (j.tries || 0) + 1;
      if (j.tries < 5) keep.push(j);
    }
  }
  await env.LIMITS.put("jobs", JSON.stringify(keep));
}

async function supportApi(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  if (!env.ADMIN_ID || !env.LIMITS) return Response.json({ error: "Поддержка ещё не настроена. Напиши на jonni00057@yandex.ru" }, { status: 503 });
  let text = "";
  try { text = String((await request.json()).text || "").trim().slice(0, 1000); } catch (e) {}
  if (text.length < 5) return Response.json({ error: "Напиши чуть подробнее" }, { status: 400 });
  if (await env.LIMITS.get("sup:" + uid)) return Response.json({ error: "Подожди минуту перед следующим сообщением" }, { status: 429 });
  await env.LIMITS.put("sup:" + uid, "1", { expirationTtl: 60 });
  await addMsg(env, uid, "user", text);
  await tg(env, "sendMessage", { chat_id: Number(env.ADMIN_ID), text: "🆘 Поддержка [id:" + uid + "]\n\n" + text + "\n\nОтветь на это сообщение (reply), и ответ уйдёт пользователю." });
  return Response.json({ ok: true });
}

async function addMsg(env, uid, from, text) {
  const key = "th:" + uid;
  const list = JSON.parse((await env.LIMITS.get(key)) || "[]");
  list.push({ f: from, t: text, ts: Date.now() });
  await env.LIMITS.put(key, JSON.stringify(list.slice(-40)));
}

async function supportThread(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  if (!env.LIMITS) return Response.json({ list: [] });
  return Response.json({ list: JSON.parse((await env.LIMITS.get("th:" + uid)) || "[]") });
}

/* ---------- Пополнение баланса ---------- */
function sendPacks(env, chatId) {
  return tg(env, "sendMessage", {
    chat_id: chatId,
    text: "Пополни баланс на любую сумму.\nФото " + PRICE_PHOTO + " ₽, видео " + PRICE_VIDEO + " ₽.\nДругая сумма: /pay 750",
    reply_markup: { inline_keyboard: TOPUP.map((n) => [{ text: n + " ₽", callback_data: "buy:" + n }]) },
  });
}

async function sendInvoiceRub(env, chatId, rub, origin) {
  if (!Number.isInteger(rub) || rub < TOPUP_MIN || rub > TOPUP_MAX) return say(env, chatId, "Сумма от " + TOPUP_MIN + " до " + TOPUP_MAX + " ₽.", origin);
  if (!env.PAYMENT_TOKEN) return tg(env, "sendMessage", { chat_id: chatId, text: "Оплата ещё подключается. Напиши в поддержку в студии, и мы пополним баланс вручную." });
  return tg(env, "sendInvoice", {
    chat_id: chatId,
    title: "Пополнение баланса AI Bratishka",
    description: "Фото " + PRICE_PHOTO + " ₽, видео " + PRICE_VIDEO + " ₽. Сумма пополнения: " + rub + " ₽.",
    payload: "topup",
    provider_token: env.PAYMENT_TOKEN,
    currency: "RUB",
    prices: [{ label: "Пополнение баланса", amount: rub * 100 }],
  });
}

async function handleCallback(cb, env) {
  const chatId = cb.message && cb.message.chat ? cb.message.chat.id : cb.from.id;
  await tg(env, "answerCallbackQuery", { callback_query_id: cb.id });
  const m = String(cb.data || "").match(/^buy:(\d+)$/);
  if (!m) return;
  return sendInvoiceRub(env, chatId, Number(m[1]), "");
}

async function handlePayment(m, env, origin) {
  const sp = m.successful_payment;
  const uid = m.from ? m.from.id : m.chat.id;
  if (sp.invoice_payload !== "topup" || !env.LIMITS) return;
  const key = "pay:" + sp.telegram_payment_charge_id;
  if (await env.LIMITS.get(key)) return;
  const rub = Math.round(sp.total_amount / 100);
  await env.LIMITS.put(key, JSON.stringify({ uid, rub, ts: Date.now() }));
  const { user } = await getUser(env, uid);
  user.bal += rub;
  await saveUser(env, uid, user);
  return say(env, m.chat.id, "Оплата прошла ✅ На баланс зачислено " + rub + " ₽. Баланс: " + user.bal + " ₽.", origin);
}

/* ---------- Сохранение результата в чат ---------- */
async function sendFileApi(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  let f = null;
  try { f = (await request.formData()).get("file"); } catch (e) {}
  if (!f || typeof f.arrayBuffer !== "function" || !f.size || f.size > 10 * 1024 * 1024) return Response.json({ error: "Файл не получен" }, { status: 400 });
  const out = new FormData();
  out.append("chat_id", String(uid));
  out.append("photo", f, "AI-Bratishka.jpg");
  out.append("caption", "✨ Твоя работа из AI Bratishka. Нажми на фото и выбери «Сохранить».");
  const r = await fetch("https://api.telegram.org/bot" + env.BOT_TOKEN + "/sendPhoto", { method: "POST", body: out });
  const j = await r.json().catch(() => ({}));
  return j.ok ? Response.json({ ok: true }) : Response.json({ error: "Telegram не принял файл" }, { status: 502 });
}