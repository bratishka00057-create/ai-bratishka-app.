const MODEL_FREE = "@cf/black-forest-labs/flux-2-klein-4b"; // дешёвая модель: бесплатные пробы и админ
const MODEL_PAID = "@cf/black-forest-labs/flux-2-klein-9b"; // для платных генераций (позже)
const BOT_USERNAME = "AI_Bratishka_AI_bot";
const MAX_IMAGE = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

const FREE_START = 1;        // бесплатных проб новому человеку
const FREE_PER_FRIEND = 1;   // бонус за каждого приглашённого друга
const REF_MAX = 10;          // максимум друзей, за которых даётся бонус
const FREE_DAILY_CAP = 50;   // всего бесплатных проб в день на весь сервис

const MSG_NONE = "Бесплатные генерации закончились. Пригласи друга и получи ещё одну: напиши боту /invite.";
const MSG_CAP = "Бесплатные пробы на сегодня закончились у всех. Приходи завтра!";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/") {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    if (request.method === "POST" && path === "/api/generate") return generateApi(request, env);
        if (request.method === "GET" && path === "/api/me") return meApi(request, env);

    if (path === "/setup") {
      if (!env.WEBHOOK_SECRET || url.searchParams.get("key") !== env.WEBHOOK_SECRET) {
        return new Response("Forbidden", { status: 403 });
      }
      const hook = await tg(env, "setWebhook", {
        url: url.origin + "/webhook",
        secret_token: env.WEBHOOK_SECRET,
        allowed_updates: ["message"],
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
};

/* ---------- Пользователи, пробы, рефералы ---------- */
const isAdmin = (env, uid) => env.ADMIN_ID && String(uid) === String(env.ADMIN_ID);
const today = () => new Date().toISOString().slice(0, 10);

async function getUser(env, uid) {
  const raw = await env.LIMITS.get("usr:" + uid);
  if (raw) return { user: JSON.parse(raw), isNew: false };
  const user = { free: FREE_START, paid: 0, refs: 0 };
  await env.LIMITS.put("usr:" + uid, JSON.stringify(user));
  return { user, isNew: true };
}
const saveUser = (env, uid, user) => env.LIMITS.put("usr:" + uid, JSON.stringify(user));
const capUsed = async (env) => Number((await env.LIMITS.get("g:" + today())) || 0);
const setCap = (env, n) => env.LIMITS.put("g:" + today(), String(Math.max(0, n)), { expirationTtl: 172800 });

async function takeSlot(env, uid) {
  if (isAdmin(env, uid)) return { ok: true, kind: "admin", left: "∞" };
  if (!env.LIMITS) return { ok: false, reason: "config" };
  const { user } = await getUser(env, uid);
  if (user.paid > 0) {
    user.paid--;
    await saveUser(env, uid, user);
    return { ok: true, kind: "paid", left: user.paid + user.free };
  }
  if (user.free > 0) {
    const used = await capUsed(env);
    if (used >= FREE_DAILY_CAP) return { ok: false, reason: "cap" };
    user.free--;
    await saveUser(env, uid, user);
    await setCap(env, used + 1);
    return { ok: true, kind: "free", left: user.free + user.paid };
  }
  return { ok: false, reason: "none" };
}

async function refund(env, uid, slot) {
  if (!slot || !slot.ok || slot.kind === "admin") return;
  const { user } = await getUser(env, uid);
  if (slot.kind === "paid") user.paid++;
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
  const m = update.message;
  if (!m || !m.chat) return;
  const chatId = m.chat.id;
  const uid = m.from ? m.from.id : chatId;
  const text = (m.text || m.caption || "").trim();

  if (text.startsWith("/start")) {
    await applyReferral(env, uid, text);
    return say(env, chatId,
      "Привет! Я AI Bratishka ✨\n\nФото, стили и AI-образы — в студии. Нажми кнопку ниже.\n\n" +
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
    return say(env, chatId, "Бесплатных: " + user.free + "\nОплаченных: " + user.paid + "\nПриглашено друзей: " + (user.refs || 0), origin);
  }

  if (m.photo && m.photo.length) {
    const file = await tg(env, "getFile", { file_id: m.photo[m.photo.length - 1].file_id });
    if (!file.ok) return say(env, chatId, "Не удалось получить фото 😔", origin);
    const img = await (await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.result.file_path}`)).blob();
    const prompt = "Edit the supplied photograph. Preserve the person's identity, face and proportions. Change only what the user requests. User instruction: " +
      (text || "Improve the photo, keep the face unchanged.");
    return generateInChat(env, chatId, uid, prompt, img, origin);
  }

  if (text.startsWith("/img ")) return generateInChat(env, chatId, uid, text.slice(5), null, origin);

  if (text) return say(env, chatId, "Чтобы создать картинку, открой студию или напиши /img и описание.", origin);
}

async function generateInChat(env, chatId, uid, prompt, imgBlob, origin) {
  const slot = await takeSlot(env, uid);
  if (!slot.ok) return say(env, chatId, slotMessage(slot), origin);
  await tg(env, "sendMessage", { chat_id: chatId, text: "🎨 Создаю. Подожди немного…" });
  try {
    const form = new FormData();
    form.append("prompt", prompt.slice(0, 1700));
    form.append("width", "1024");
    form.append("height", "1024");
    if (imgBlob) form.append("input_image_0", imgBlob, "photo.jpg");
    const out = await runModel(env, form, slot.kind === "paid" ? MODEL_PAID : MODEL_FREE);
    const up = new FormData();
    up.append("chat_id", String(chatId));
    up.append("photo", new Blob([out], { type: "image/png" }), "result.png");
    up.append("caption", "✨ Готово! Осталось: " + slot.left);
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", body: up });
    if (!r.ok) throw new Error("sendPhoto failed");
  } catch (e) {
    console.error("chat generation:", e.message);
    await refund(env, uid, slot);
    const msg = String(e.message).includes("4006")
      ? "Сервис на сегодня исчерпал дневной лимит. Попытка не потрачена, приходи завтра."
      : "Не получилось создать изображение 😔 Попытка не потрачена.";
    await say(env, chatId, msg, origin);
  }
}

async function runModel(env, form, model) {
  const mp = new Response(form);
  const result = await env.AI.run(model, {
    multipart: { body: mp.body, contentType: mp.headers.get("content-type") },
  });
  if (result && typeof result.image === "string" && result.image) {
    return Uint8Array.from(atob(result.image), (c) => c.charCodeAt(0));
  }
  if (result instanceof ReadableStream) return new Response(result).arrayBuffer();
  if (result instanceof ArrayBuffer) return result;
  throw new Error("Model returned no image");
}

/* ---------- API для приложения ---------- */
async function generateApi(request, env) {
  if (!env.BOT_TOKEN) return Response.json({ error: "Не настроена проверка Telegram" }, { status: 503 });
  if (Number(request.headers.get("Content-Length") || 0) > 8 * 1024 * 1024) {
    return Response.json({ error: "Запрос слишком большой" }, { status: 413 });
  }
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });

  let slot = null;
  try {
    const data = await request.formData();
    const prompt = String(data.get("prompt") || "").trim();
    const photo = data.get("input_image_0");
    const width = Number(data.get("width") || 1024);
    const height = Number(data.get("height") || 1024);
    if (!prompt) return Response.json({ error: "Напиши описание" }, { status: 400 });
    if (prompt.length > 1700) return Response.json({ error: "Описание слишком длинное" }, { status: 400 });
    if (![width, height].every((v) => Number.isInteger(v) && v >= 256 && v <= 1920)) {
      return Response.json({ error: "Неверный размер изображения" }, { status: 400 });
    }
    const form = new FormData();
    form.append("prompt", prompt);
    form.append("width", String(width));
    form.append("height", String(height));
    form.append("guidance", "4");
    if (photo && typeof photo.arrayBuffer === "function" && photo.size > 0) {
      if (photo.size > MAX_IMAGE) return Response.json({ error: "Фото слишком большое" }, { status: 413 });
      if (!TYPES.includes(photo.type)) return Response.json({ error: "Поддерживаются JPG, PNG и WEBP" }, { status: 400 });
      form.append("input_image_0", new Blob([await photo.arrayBuffer()], { type: photo.type }), "photo.jpg");
    }

    slot = await takeSlot(env, uid);
    if (!slot.ok) {
      return Response.json({ error: slotMessage(slot) }, { status: slot.reason === "config" ? 503 : 429 });
    }

    const out = new Uint8Array(await runModel(env, form, slot.kind === "paid" ? MODEL_PAID : MODEL_FREE));
    let s = "";
    for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return Response.json({ image: btoa(s), left: slot.left });
  } catch (e) {
    console.error("generate error:", e.message);
    await refund(env, uid, slot);
    if (String(e.message).includes("4006")) {
      return Response.json({ error: "Сервис на сегодня исчерпал дневной лимит. Попробуй завтра. Попытка не потрачена." }, { status: 503 });
    }
    return Response.json({ error: "Не удалось создать изображение. Попытка не потрачена." }, { status: 500 });
  }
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
async function meApi(request, env) {
  const uid = await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN);
  if (!uid) return Response.json({ error: "auth" }, { status: 401 });
  const link = "https://t.me/" + BOT_USERNAME + "?start=ref_" + uid;
  if (isAdmin(env, uid)) return Response.json({ admin: true, free: 0, paid: 0, refs: 0, link });
  if (!env.LIMITS) return Response.json({ error: "config" }, { status: 503 });
  const { user } = await getUser(env, uid);
  return Response.json({ free: user.free, paid: user.paid, refs: user.refs || 0, link });
}