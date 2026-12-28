import { createHash, randomBytes } from "node:crypto";

export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
  }
}

const MAX_BODY = 48 * 1024 * 1024;

export async function readJson(req, limit = 64 * 1024) {
  if (!String(req.headers["content-type"]).startsWith("application/json")) throw new HttpError(415, "type");
  const max = Math.min(limit, MAX_BODY);
  if (Number(req.headers["content-length"]) > max) throw new HttpError(413, "size");
  const parts = [];
  let size = 0;
  for await (const part of req) {
    size += part.length;
    if (size > max) throw new HttpError(413, "size");
    parts.push(part);
  }
  try {
    const body = JSON.parse(Buffer.concat(parts).toString("utf8"));
    if (body && typeof body === "object" && !Array.isArray(body)) return body;
  } catch {
    /* ниже */
  }
  throw new HttpError(400, "json");
}

export function send(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

/** Заголовкам прокси верим, только если сервер действительно стоит за ним. */
const proxied = process.env.TRUST_PROXY === "1";
export const clientIp = (req) =>
  ((proxied && String(req.headers["x-forwarded-for"] ?? "").split(",").at(-1).trim()) || req.socket.remoteAddress || "").replace(/^::ffff:/, "");
export const clientAgent = (req) => String(req.headers["user-agent"] ?? "").slice(0, 300);
const secure = (req) => Boolean(req.socket.encrypted) || (proxied && req.headers["x-forwarded-proto"] === "https");

export const newToken = () => randomBytes(32).toString("base64url");
export const tokenHash = (token) => createHash("sha256").update(token).digest("hex");

export function readCookie(req, name) {
  for (const part of String(req.headers.cookie ?? "").split(";")) {
    const at = part.indexOf("=");
    if (part.slice(0, at).trim() === name) return part.slice(at + 1).trim();
  }
  return "";
}

export function setCookie(req, res, name, value, seconds, path = "/") {
  const parts = [`${name}=${value}`, `Path=${path}`, `Max-Age=${seconds}`, "HttpOnly", "SameSite=Lax"];
  if (secure(req)) parts.push("Secure");
  res.appendHeader("Set-Cookie", parts.join("; "));
}

/** Счётчик попыток в памяти процесса. */
export function limiter(max, windowMs) {
  const hits = new Map();
  const live = (key) => (hits.get(key) ?? []).filter((at) => at > Date.now() - windowMs);
  return {
    check(key) {
      if (live(key).length >= max) throw new HttpError(429, "many");
    },
    hit(key) {
      if (hits.size > 5000) for (const old of hits.keys()) if (!live(old).length) hits.delete(old);
      hits.set(key, [...live(key), Date.now()]);
    },
    clear: (key) => hits.delete(key),
  };
}
