import "./env.js";
import { sql } from "./db.js";
import { HttpError, readJson, send } from "./http.js";

/** Машина генерации. Адрес и ключ знает только сервер, в браузер они не попадают. */
const URL_BASE = (process.env.GENERATOR_URL ?? "").trim().replace(/\/+$/, "");
const KEY = (process.env.GENERATOR_KEY ?? "").trim();
const TIMEOUT = (Number(process.env.GENERATOR_TIMEOUT) || 180) * 1000;
/** Совпадает со стоимостью кадра в редакторе. */
const PRICE = 2;
const MAX_IMAGE = 32 * 1024 * 1024;

if (URL_BASE && (!URL.canParse(URL_BASE) || !/^https?:/.test(URL_BASE))) throw new Error("GENERATOR_URL: нужен адрес вида http://10.0.0.2:8090");
if (URL_BASE && KEY.length < 16) throw new Error("GENERATOR_KEY: нужен ключ не короче 16 знаков, такой же, как на машине генерации");

export const hasGenerator = Boolean(URL_BASE);
const headers = { Authorization: `Bearer ${KEY}` };

/** Состояние для админки. */
export async function generatorState() {
  if (!hasGenerator) return { state: "off" };
  const host = new URL(URL_BASE).host;
  try {
    const response = await fetch(`${URL_BASE}/health`, { headers, redirect: "error", signal: AbortSignal.timeout(2500) });
    if (response.status === 401) return { state: "key", host };
    if (!response.ok) return { state: "down", host };
    const body = await response.json();
    return { state: "ok", host, model: String(body.model ?? "").slice(0, 80), queue: Number(body.queue) || 0 };
  } catch {
    return { state: "down", host };
  }
}

async function draw(body, signal) {
  let response;
  try {
    response = await fetch(`${URL_BASE}/generate`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      redirect: "error",
      signal,
    });
    if (response.ok) {
      const mime = (response.headers.get("content-type") ?? "").split(";")[0].trim();
      if (!["image/png", "image/jpeg", "image/webp"].includes(mime)) throw new HttpError(502, "generator");
      const parts = [];
      let size = 0;
      for await (const part of response.body) {
        size += part.length;
        if (size > MAX_IMAGE) throw new HttpError(502, "generator");
        parts.push(part);
      }
      return { mime, data: Buffer.concat(parts) };
    }
  } catch (error) {
    if (error instanceof HttpError) throw error;
    throw new HttpError(502, "offline");
  }
  await response.body?.cancel();
  if (response.status === 503 || response.status === 429) {
    const busy = new HttpError(429, "busy");
    busy.retry = Math.min(60, Number(response.headers.get("retry-after")) || 5);
    throw busy;
  }
  console.error(`Генератор ответил ${response.status}`);
  throw new HttpError(502, "generator");
}

/** Один человек занимает машину одним запросом за раз. */
const active = new Set();

export async function generate(req, res, user, log) {
  if (!hasGenerator) throw new HttpError(404, "missing");
  const body = await readJson(req);
  const side = (value) => Number.isInteger(value) && value >= 256 && value <= 2048;
  const prompt = typeof body.prompt === "string" ? body.prompt.trim().slice(0, 2000) : "";
  if (!prompt || !side(body.width) || !side(body.height)) throw new HttpError(400, "request");
  if (active.has(user)) {
    const busy = new HttpError(429, "busy");
    busy.retry = 3;
    throw busy;
  }
  // Токены списываются до работы и возвращаются, если кадр не дошёл: параллельные запросы не обойдут остаток
  if (!sql("UPDATE users SET credits = credits - ? WHERE id = ? AND credits >= ?").run(PRICE, user, PRICE).changes) throw new HttpError(402, "credits");
  active.add(user);
  const gone = new AbortController();
  const onClose = () => gone.abort();
  res.on("close", onClose);
  try {
    const image = await draw(
      {
        prompt,
        original: typeof body.original === "string" ? body.original.trim().slice(0, 2000) : prompt,
        width: body.width,
        height: body.height,
        seed: Math.floor(Math.random() * 2 ** 31),
      },
      AbortSignal.any([gone.signal, AbortSignal.timeout(TIMEOUT)]),
    );
    if (gone.signal.aborted) throw new HttpError(499, "gone");
    log(req, user, "spend", { amount: PRICE, op: "generate" });
    res.off("close", onClose);
    res.writeHead(200, {
      "Content-Type": image.mime,
      "Content-Length": image.data.length,
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "X-Credits": sql("SELECT credits FROM users WHERE id = ?").get(user).credits,
    });
    res.end(image.data);
  } catch (error) {
    sql("UPDATE users SET credits = credits + ? WHERE id = ?").run(PRICE, user);
    if (gone.signal.aborted) return;
    throw error;
  } finally {
    active.delete(user);
    res.off("close", onClose);
  }
}
