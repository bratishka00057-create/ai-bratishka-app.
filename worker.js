const MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const MAX_IMAGE = 5 * 1024 * 1024;
const TYPES = ["image/jpeg", "image/png", "image/webp"];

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
  const text = (m.text || m.caption || "").trim();

  if (text.startsWith("/start")) {
    return say(env, chatId,
      "Привет! Я AI Bratishka ✨\n\nФото, стили и AI-образы — в студии. Нажми кнопку ниже.\n\n" +
      "Быстрый способ в чате: пришли фото с подписью, что изменить, или напиши /img и описание.", origin);
  }

  if (m.photo && m.photo.length) {
    const file = await tg(env, "getFile", { file_id: m.photo[m.photo.length - 1].file_id });
    if (!file.ok) return say(env, chatId, "Не удалось получить фото 😔", origin);
    const img = await (await fetch(`https://api.telegram.org/file/bot${env.BOT_TOKEN}/${file.result.file_path}`)).blob();
    const prompt = "Edit the supplied photograph. Preserve the person's identity, face and proportions. Change only what the user requests. User instruction: " +
      (text || "Improve the photo, keep the face unchanged.");
    return generateInChat(env, chatId, prompt, img, origin);
  }

  if (text.startsWith("/img ")) return generateInChat(env, chatId, text.slice(5), null, origin);

  if (text) return say(env, chatId, "Чтобы создать картинку, открой студию или напиши /img и описание.", origin);
}

async function generateInChat(env, chatId, prompt, imgBlob, origin) {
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
    up.append("caption", "✨ Готово! AI Bratishka");
    const r = await fetch(`https://api.telegram.org/bot${env.BOT_TOKEN}/sendPhoto`, { method: "POST", body: up });
    if (!r.ok) throw new Error("sendPhoto failed");
  } catch (e) {
    console.error("chat generation:", e.message);
    await say(env, chatId, "Не получилось создать изображение 😔 Попробуй позже или открой студию.", origin);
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
  if (!(await verifyTelegram(request.headers.get("X-Telegram-Init-Data"), env.BOT_TOKEN))) {
    return Response.json({ error: "Открой приложение заново через Telegram." }, { status: 401 });
  }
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
    const out = new Uint8Array(await runModel(env, form));
    let s = "";
    for (let i = 0; i < out.length; i += 0x8000) s += String.fromCharCode.apply(null, out.subarray(i, i + 0x8000));
    return Response.json({ image: btoa(s) });
  } catch (e) {
    console.error("generate error:", e.message);
    return Response.json({ error: "Не удалось создать изображение. Попробуй ещё раз." }, { status: 500 });
  }
}

async function verifyTelegram(initData, botToken) {
  if (!initData || initData.length > 10000) return false;
  try {
    const p = new URLSearchParams(initData);
    const hash = p.get("hash");
    const authDate = Number(p.get("auth_date"));
    if (!hash || !/^[a-f0-9]{64}$/i.test(hash) || !Number.isFinite(authDate)) return false;
    const now = Math.floor(Date.now() / 1000);
    if (authDate > now + 60 || now - authDate > 86400) return false;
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
    return diff === 0;
  } catch {
    return false;
  }
}