const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const MAX_IMAGE = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];
const LIMIT = 3;
const LIMIT_MSG = "Бесплатные генерации на сегодня закончились (" + LIMIT + " из " + LIMIT + "). Приходи завтра!";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "GET" && path === "/") {
      return env.ASSETS.fetch(new Request(new URL("/index.html", request.url), request));
    }
    if (request.method === "POST" && path === "/api/generate") return generateApi(request, env);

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

/* ---------- Лимиты ---------- */
async function takeSlot(env, uid) {
  if (env.ADMIN_ID && String(uid) === String(env.ADMIN_ID)) return { ok: true, key: null, left: LIMIT };
  if (!env.LIMITS) return { ok: false, config: true };
  const key = "u:" + uid + ":" + new Date().toISOString().slice(0, 10);
  const used = Number((await env.LIMITS.get(key)) || 0);
  if (used >= LIMIT) return { ok: false };
  await env.LIMITS.put(key, String(used + 1), { expirationTtl: 172800 });
  return { ok: true, key, left: LIMIT - used - 1 };
}

async function refund(env, slot) {
  if (!slot || !slot.key) return;
  const n = Number((await env.LIMITS.get(slot.key)) || 0);
  if (n > 0) await env.LIMITS.put(slot.key, String(n - 1), { expirationTtl: 172800 });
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
    return say(env, chatId,
      "Привет! Я AI Bratishka ✨\n\nФото, стили и AI-образы — в студии. Нажми кнопку ниже.\n\n" +
      "Быстрый способ в чате: пришли фото с подписью, что изменить, или напиши /img и описание.\n" +
      "Бесплатно: " + LIMIT + " генерации в день.", origin);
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
  if (!slot.ok) {
    return say(env, chatId, slot.config ? "Лимиты ещё не настроены. Попробуй позже." : LIMIT_MSG, origin);
  }
  await tg(env, "sendMessage", { chat_id: chatId, text: "🎨 Создаю. Подожди немного…" });
  try {
    const form = new FormData();
    form.append("prompt", prompt.slice(0, 1700));
    form.append("width", "1024");
    form.append("height", "1024");
    if (imgBlob) form.append("input_image_0", imgBlob, "photo.jpg");
    const out = await runModel(env, form);
    const up = new FormData();
    up.append("chat_id", String(chatId));
    up.append("photo", new Blob([out], { type: "image/png" }), "result.png");
    up.append("caption", "✨ Готово! Осталось сегодня: " + slot.left);
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", body: up });
    if (!r.ok) throw new Error("sendPhoto failed");
  } catch (e) {
    console.error("chat generation:", e.message);
    await refund(env, slot);
    await say(env, chatId, "Не получилось создать изображение 😔 Попытка не потрачена. Попробуй позже.", origin);
  }
}

async function runModel(env, form) {
  const mp = new Response(form);
  const result = await env.AI.run(MODEL, {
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
      return Response.json({ error: slot.config ? "Лимиты ещё не настроены" : LIMIT_MSG }, { status: slot.config ? 503 : 429 });
    }

    const out = new Uint8Array(await runModel(env, form));
    let s = "";
    for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return Response.json({ image: btoa(s), left: slot.left, limit: LIMIT });
  } catch (e) {
    console.error("generate error:", e.message);
    await refund(env, slot);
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