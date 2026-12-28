import { createReadStream } from "node:fs";
import { rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { db, FRAMES, sql } from "./db.js";
import { checkPassword, hashPassword } from "./password.js";
import { clientAgent, clientIp, HttpError, limiter, newToken, readCookie, readJson, send, setCookie, tokenHash } from "./http.js";
import { adminRoutes } from "./admin.js";
import { generate, hasGenerator } from "./generator.js";

const COOKIE = "augen_session";
const SESSION_SECONDS = 60 * 24 * 3600;
const QUOTA = 1024 ** 3;
/** Должно совпадать с src/plans.ts: цену назначает сервер, а не страница. */
const TOKEN_PRICE = 75;
const PACKS = { t2500: 2500, t10000: 10000, t50000: 50000 };
const CLIENT_EVENTS = new Set(["view", "generate", "download", "error"]);

const failsByPair = limiter(8, 10 * 60_000);
const failsByIp = limiter(40, 10 * 60_000);
const signups = limiter(20, 60 * 60_000);
const events = limiter(240, 60_000);

sql("DELETE FROM sessions WHERE expires < ?").run(Date.now());
sql("DELETE FROM admin_sessions WHERE expires < ?").run(Date.now());

export function log(req, user, type, detail = {}) {
  sql("INSERT INTO events (at, user, type, detail, ip, agent) VALUES (?, ?, ?, ?, ?, ?)").run(
    Date.now(), user, type, JSON.stringify(detail), clientIp(req), clientAgent(req),
  );
}

const text = (value, max) => (typeof value === "string" ? value.trim().slice(0, max) : "");

function readEmail(value) {
  const email = text(value, 200).toLowerCase();
  if (email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new HttpError(400, "email");
  return email;
}
function readPassword(value) {
  if (typeof value !== "string" || value.length < 8 || value.length > 200) throw new HttpError(400, "password");
  return value;
}
function readName(value) {
  const name = text(value, 80);
  if (!name) throw new HttpError(400, "name");
  return name;
}

function publicUser(id) {
  const user = sql("SELECT id, email, name, credits, created FROM users WHERE id = ?").get(id);
  const payments = sql("SELECT id, pack AS packId, tokens, amount, at FROM payments WHERE user = ? ORDER BY at DESC").all(id);
  return { ...user, payments };
}

function openSession(req, res, user) {
  const token = newToken();
  const now = Date.now();
  sql("INSERT INTO sessions (hash, user, created, seen, expires, ip, agent) VALUES (?, ?, ?, ?, ?, ?, ?)").run(
    tokenHash(token), user, now, now, now + SESSION_SECONDS * 1000, clientIp(req), clientAgent(req),
  );
  setCookie(req, res, COOKIE, token, SESSION_SECONDS);
}

function findSession(req) {
  const token = readCookie(req, COOKIE);
  if (!token) return null;
  const now = Date.now();
  const hash = tokenHash(token);
  const row = sql("SELECT user, seen FROM sessions WHERE hash = ? AND expires > ?").get(hash, now);
  if (!row) return null;
  if (now - row.seen > 60_000) {
    sql("UPDATE sessions SET seen = ?, ip = ? WHERE hash = ?").run(now, clientIp(req), hash);
    sql("UPDATE users SET seen = ?, ip = ?, agent = ? WHERE id = ?").run(now, clientIp(req), clientAgent(req), row.user);
  }
  return { user: row.user, hash };
}

function readImage(value, max) {
  const match = typeof value === "string" ? /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(value) : null;
  if (!match) throw new HttpError(400, "image");
  const data = Buffer.from(match[2], "base64");
  if (!data.length || data.length > max) throw new HttpError(413, "size");
  return { mime: `image/${match[1]}`, data };
}

export const framePath = (id, thumb) => join(FRAMES, thumb ? `${id}.thumb` : id);

export function sendFrame(res, row, thumb) {
  const file = createReadStream(framePath(row.id, thumb));
  file.on("error", () => (res.headersSent ? res.destroy() : send(res, 404, { error: "missing" })));
  file.on("open", () => {
    res.setHeader("Content-Type", thumb ? "image/jpeg" : row.mime);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Content-Security-Policy", "default-src 'none'; sandbox");
    res.setHeader("Cache-Control", "private, max-age=31536000, immutable");
    file.pipe(res);
  });
}

const guest = {
  "GET /api/me": (req, res, session) => send(res, 200, { user: session ? publicUser(session.user) : null, generator: hasGenerator }),

  "POST /api/register": async (req, res) => {
    const body = await readJson(req);
    const name = readName(body.name);
    const email = readEmail(body.email);
    const password = readPassword(body.password);
    signups.check(clientIp(req));
    if (sql("SELECT 1 FROM users WHERE email = ?").get(email)) throw new HttpError(409, "taken");
    signups.hit(clientIp(req));
    const id = randomUUID().replaceAll("-", "");
    const now = Date.now();
    const pass = await hashPassword(password);
    try {
      sql("INSERT INTO users (id, email, name, pass, created, seen, ip, agent) VALUES (?, ?, ?, ?, ?, ?, ?, ?)").run(
        id, email, name, pass, now, now, clientIp(req), clientAgent(req),
      );
    } catch {
      throw new HttpError(409, "taken");
    }
    openSession(req, res, id);
    log(req, id, "register", { email });
    send(res, 200, { user: publicUser(id) });
  },

  "POST /api/login": async (req, res) => {
    const body = await readJson(req);
    const email = text(body.email, 200).toLowerCase();
    const password = typeof body.password === "string" ? body.password.slice(0, 200) : "";
    const ip = clientIp(req);
    const pair = `${ip} ${email}`;
    failsByPair.check(pair);
    failsByIp.check(ip);
    // Считаем до проверки: иначе залп одновременных запросов обошёл бы предел
    failsByPair.hit(pair);
    failsByIp.hit(ip);
    const user = sql("SELECT id, pass FROM users WHERE email = ?").get(email);
    if (!(await checkPassword(password, user?.pass))) {
      log(req, user?.id ?? null, "login.fail", { email });
      throw new HttpError(401, "wrong");
    }
    failsByPair.clear(pair);
    openSession(req, res, user.id);
    sql("UPDATE users SET seen = ?, ip = ?, agent = ? WHERE id = ?").run(Date.now(), ip, clientAgent(req), user.id);
    log(req, user.id, "login");
    send(res, 200, { user: publicUser(user.id) });
  },

  "POST /api/logout": (req, res, session) => {
    if (session) {
      sql("DELETE FROM sessions WHERE hash = ?").run(session.hash);
      log(req, session.user, "logout");
    }
    setCookie(req, res, COOKIE, "", 0);
    send(res, 200, {});
  },

  "POST /api/events": async (req, res, session) => {
    const ip = clientIp(req);
    events.check(ip);
    events.hit(ip);
    const { type, detail } = await readJson(req, 8 * 1024);
    if (!CLIENT_EVENTS.has(type) || !detail || typeof detail !== "object") throw new HttpError(400, "event");
    const clean = {};
    for (const [key, value] of Object.entries(detail).slice(0, 12)) {
      if (typeof value === "string") clean[key.slice(0, 24)] = value.slice(0, 1000);
      else if (typeof value === "number" || typeof value === "boolean") clean[key.slice(0, 24)] = value;
    }
    log(req, session?.user ?? null, type, clean);
    send(res, 200, {});
  },
};

const member = {
  "POST /api/profile": async (req, res, { user }) => {
    const body = await readJson(req);
    const name = readName(body.name);
    const email = readEmail(body.email);
    const other = sql("SELECT id FROM users WHERE email = ?").get(email);
    if (other && other.id !== user) throw new HttpError(409, "taken");
    sql("UPDATE users SET name = ?, email = ? WHERE id = ?").run(name, email, user);
    log(req, user, "profile", { name, email });
    send(res, 200, { user: publicUser(user) });
  },

  "POST /api/password": async (req, res, { user, hash }) => {
    const body = await readJson(req);
    const next = readPassword(body.next);
    failsByPair.check(user);
    failsByPair.hit(user);
    const row = sql("SELECT pass FROM users WHERE id = ?").get(user);
    if (!(await checkPassword(typeof body.current === "string" ? body.current.slice(0, 200) : "", row.pass))) throw new HttpError(403, "wrong");
    failsByPair.clear(user);
    sql("UPDATE users SET pass = ? WHERE id = ?").run(await hashPassword(next), user);
    sql("DELETE FROM sessions WHERE user = ? AND hash <> ?").run(user, hash);
    log(req, user, "password");
    send(res, 200, {});
  },

  "POST /api/buy": async (req, res, { user }) => {
    const { pack } = await readJson(req);
    if (typeof pack !== "string" || !Object.hasOwn(PACKS, pack)) throw new HttpError(400, "pack");
    const tokens = PACKS[pack];
    db.exec("BEGIN IMMEDIATE");
    try {
      sql("UPDATE users SET credits = credits + ? WHERE id = ?").run(tokens, user);
      sql("INSERT INTO payments (id, user, pack, tokens, amount, at) VALUES (?, ?, ?, ?, ?, ?)").run(
        randomUUID(), user, pack, tokens, tokens * TOKEN_PRICE, Date.now(),
      );
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
    log(req, user, "purchase", { pack, tokens, amount: tokens * TOKEN_PRICE });
    send(res, 200, { user: publicUser(user) });
  },

  "POST /api/spend": async (req, res, { user }) => {
    const { amount, op } = await readJson(req);
    if (!Number.isInteger(amount) || amount < 1 || amount > 100) throw new HttpError(400, "amount");
    const done = sql("UPDATE users SET credits = credits - ? WHERE id = ? AND credits >= ?").run(amount, user, amount);
    if (!done.changes) throw new HttpError(402, "credits");
    log(req, user, "spend", { amount, op: text(op, 24) });
    send(res, 200, { credits: sql("SELECT credits FROM users WHERE id = ?").get(user).credits });
  },

  "POST /api/generate": (req, res, { user }) => generate(req, res, user, log),

  "GET /api/works": (req, res, { user }) => {
    const rows = sql("SELECT id, prompt, kind, op, width, height, at FROM works WHERE user = ? ORDER BY at DESC").all(user);
    send(res, 200, { works: rows.map((row) => ({ ...row, url: `/api/frames/${row.id}`, thumb: `/api/frames/${row.id}/thumb` })) });
  },

  "POST /api/works": async (req, res, { user }) => {
    const body = await readJson(req, 48 * 1024 * 1024);
    const id = text(body.id, 60);
    if (!/^[a-z0-9]{8,40}$/.test(id)) throw new HttpError(400, "id");
    const known = sql("SELECT user FROM works WHERE id = ?").get(id);
    if (known) {
      if (known.user !== user) throw new HttpError(409, "id");
      return send(res, 200, {});
    }
    const image = readImage(body.url, 34 * 1024 * 1024);
    const thumb = readImage(body.thumb, 2 * 1024 * 1024);
    const used = sql("SELECT COALESCE(SUM(size), 0) AS size FROM works WHERE user = ?").get(user).size;
    if (used + image.data.length > QUOTA) throw new HttpError(413, "quota");
    const side = (value) => (Number.isInteger(value) && value > 0 && value < 20000 ? value : 0);
    const at = Number.isFinite(body.at) && body.at > 0 && body.at <= Date.now() + 60_000 ? Math.round(body.at) : Date.now();
    const op = text(body.op, 24);
    const prompt = text(body.prompt, 1000);
    // Сначала запись в базе: занятый номер не даст затереть чужой файл
    sql("INSERT INTO works (id, user, prompt, kind, op, width, height, mime, size, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)").run(
      id, user, prompt, body.kind === "generated" ? "generated" : "edited", op, side(body.width), side(body.height), image.mime, image.data.length, at,
    );
    try {
      await Promise.all([writeFile(framePath(id), image.data, { mode: 0o600 }), writeFile(framePath(id, true), thumb.data, { mode: 0o600 })]);
    } catch (error) {
      sql("DELETE FROM works WHERE id = ?").run(id);
      throw error;
    }
    log(req, user, "work.add", { work: id, op, prompt });
    send(res, 200, {});
  },

  "POST /api/works/delete": async (req, res, { user }) => {
    const { ids } = await readJson(req);
    if (!Array.isArray(ids) || ids.length > 1000) throw new HttpError(400, "ids");
    let count = 0;
    for (const id of ids) {
      if (typeof id !== "string" || !sql("DELETE FROM works WHERE id = ? AND user = ?").run(id, user).changes) continue;
      count += 1;
      await Promise.all([rm(framePath(id), { force: true }), rm(framePath(id, true), { force: true })]);
    }
    if (count) log(req, user, "work.delete", { count });
    send(res, 200, {});
  },
};

async function route(req, res) {
  const path = new URL(req.url, "http://local").pathname;
  const { origin, host } = req.headers;
  // Чужой сайт не должен действовать от имени вошедшего
  if (req.method !== "GET" && origin && URL.parse(origin)?.host !== host) throw new HttpError(403, "origin");
  const key = `${req.method} ${path}`;
  if (path.startsWith("/api/admin/")) return adminRoutes(req, res, key, { log, sendFrame });
  const session = findSession(req);
  if (Object.hasOwn(guest, key)) return guest[key](req, res, session);
  const frame = req.method === "GET" ? /^\/api\/frames\/([a-z0-9]{8,40})(\/thumb)?$/.exec(path) : null;
  if (!frame && !Object.hasOwn(member, key)) throw new HttpError(404, "missing");
  if (!session) throw new HttpError(401, "session");
  if (!frame) return member[key](req, res, session);
  const row = sql("SELECT id, mime FROM works WHERE id = ? AND user = ?").get(frame[1], session.user);
  if (!row) throw new HttpError(404, "missing");
  return sendFrame(res, row, Boolean(frame[2]));
}

/** Обработчик для Vite и для server/index.js: всё, что не /api, пропускает дальше. */
export function api(req, res, next) {
  if (!req.url.startsWith("/api/")) return next();
  route(req, res).catch((error) => {
    if (!(error instanceof HttpError)) console.error(error);
    if (res.headersSent) return res.destroy();
    // Тело большого запроса не дочитано: соединение закрываем
    if (error.status === 413) res.setHeader("Connection", "close");
    if (error.retry) res.setHeader("Retry-After", error.retry);
    send(res, error.status ?? 500, { error: error.status ? error.message : "server" });
  });
}
