import { sql } from "./db.js";
import { generatorState } from "./generator.js";
import { checkPassword } from "./password.js";
import { clientIp, HttpError, limiter, newToken, readCookie, readJson, send, setCookie, tokenHash } from "./http.js";

const COOKIE = "augen_admin";
const SECONDS = 12 * 3600;
const PATH = "/api/admin";
const PAGE = 60;
const DAY = 86_400_000;
const fails = limiter(6, 15 * 60_000);
/** Запас от перебора с многих адресов: пароль админа один на всех. */
const failsAll = limiter(60, 15 * 60_000);

const like = (value) => `%${value.replace(/[\\%_]/g, "\\$&")}%`;
const search = (query) => like((query.get("q") ?? "").trim().toLowerCase());
const parse = (rows) => rows.map((row) => ({ ...row, detail: JSON.parse(row.detail) }));
const page = (rows) => ({ rows: rows.slice(0, PAGE), more: rows.length > PAGE });

const USER = `SELECT u.id, u.email, u.name, u.credits, u.created, u.seen, u.ip, u.agent,
  (SELECT COUNT(*) FROM works w WHERE w.user = u.id) AS works,
  (SELECT COUNT(*) FROM works w WHERE w.user = u.id AND w.kind = 'generated') AS generated,
  (SELECT COALESCE(SUM(amount), 0) FROM payments p WHERE p.user = u.id) AS paid
  FROM users u`;

function summary() {
  const now = Date.now();
  const one = (text, ...args) => Object.values(sql(text).get(...args))[0];
  // Сутки считаются по часам сервера
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const days = Array.from({ length: 14 }, (_, index) => {
    const from = new Date(start);
    from.setDate(from.getDate() - 13 + index);
    const to = new Date(from);
    to.setDate(to.getDate() + 1);
    return {
      at: from.getTime(),
      works: one("SELECT COUNT(*) FROM works WHERE at >= ? AND at < ?", from.getTime(), to.getTime()),
      users: one("SELECT COUNT(*) FROM users WHERE created >= ? AND created < ?", from.getTime(), to.getTime()),
    };
  });
  return {
    users: one("SELECT COUNT(*) FROM users"),
    online: one("SELECT COUNT(DISTINCT user) FROM sessions WHERE seen > ?", now - 5 * 60_000),
    active: one("SELECT COUNT(*) FROM users WHERE seen > ?", now - 7 * DAY),
    works: one("SELECT COUNT(*) FROM works"),
    generated: one("SELECT COUNT(*) FROM works WHERE kind = 'generated'"),
    failed: one("SELECT COUNT(*) FROM events WHERE type = 'generate' AND json_extract(detail, '$.ok') = 0"),
    bytes: one("SELECT COALESCE(SUM(size), 0) FROM works"),
    paid: one("SELECT COALESCE(SUM(amount), 0) FROM payments"),
    sold: one("SELECT COALESCE(SUM(tokens), 0) FROM payments") + one("SELECT COALESCE(SUM(json_extract(detail, '$.amount')), 0) FROM events WHERE type = 'gift'"),
    spent: one("SELECT COALESCE(SUM(json_extract(detail, '$.amount')), 0) FROM events WHERE type = 'spend'"),
    days,
  };
}

function users(query) {
  const offset = Math.max(0, Number(query.get("offset")) || 0);
  const order = { created: "u.created DESC", works: "works DESC, u.seen DESC", paid: "paid DESC, u.seen DESC" }[query.get("sort")] ?? "u.seen DESC";
  return page(
    sql(`${USER} WHERE $text = '%%' OR low(u.email) LIKE $text ESCAPE '\\' OR low(u.name) LIKE $text ESCAPE '\\' OR u.ip LIKE $text ESCAPE '\\'
      ORDER BY ${order}, u.id LIMIT ${PAGE + 1} OFFSET $offset`).all({ text: search(query), offset }),
  );
}

function works(query) {
  const user = query.get("user") ?? "";
  const kind = query.get("kind") ?? "";
  const text = search(query);
  const offset = Math.max(0, Number(query.get("offset")) || 0);
  return page(
    sql(`SELECT w.id, w.user, w.prompt, w.kind, w.op, w.width, w.height, w.size, w.at, u.name, u.email
      FROM works w JOIN users u ON u.id = w.user
      WHERE ($user = '' OR w.user = $user) AND ($kind = '' OR w.kind = $kind) AND ($text = '%%' OR low(w.prompt) LIKE $text ESCAPE '\\')
      ORDER BY w.at DESC, w.id LIMIT ${PAGE + 1} OFFSET $offset`).all({ user, kind, text, offset }),
  );
}

function events(query) {
  const user = query.get("user") ?? "";
  const type = query.get("type") ?? "";
  const text = search(query);
  const before = Number(query.get("before")) || Number.MAX_SAFE_INTEGER;
  const found = page(
    sql(`SELECT e.id, e.at, e.user, e.type, e.detail, e.ip, e.agent, u.name, u.email
      FROM events e LEFT JOIN users u ON u.id = e.user
      WHERE e.id < $before AND ($user = '' OR e.user = $user) AND ($type = '' OR e.type = $type OR e.type LIKE $type || '.%')
        AND ($text = '%%' OR low(e.detail) LIKE $text ESCAPE '\\' OR e.ip LIKE $text ESCAPE '\\' OR low(u.email) LIKE $text ESCAPE '\\' OR low(u.name) LIKE $text ESCAPE '\\')
      ORDER BY e.id DESC LIMIT ${PAGE + 1}`).all({ before, user, type, text }),
  );
  return { rows: parse(found.rows), more: found.more };
}

function person(id) {
  const user = sql(`${USER} WHERE u.id = ?`).get(id);
  if (!user) throw new HttpError(404, "missing");
  return {
    user,
    sessions: sql("SELECT created, seen, ip, agent FROM sessions WHERE user = ? AND expires > ? ORDER BY seen DESC").all(id, Date.now()),
    payments: sql("SELECT id, pack, tokens, amount, at FROM payments WHERE user = ? ORDER BY at DESC").all(id),
  };
}

export async function adminRoutes(req, res, key, { log, sendFrame }) {
  const token = readCookie(req, COOKIE);
  const hash = token ? tokenHash(token) : "";

  if (key === `POST ${PATH}/login`) {
    const { login, password } = await readJson(req);
    const ip = clientIp(req);
    fails.check(ip);
    failsAll.check("all");
    fails.hit(ip);
    failsAll.hit("all");
    const name = typeof login === "string" ? login.trim().slice(0, 80) : "";
    const row = sql("SELECT pass FROM admins WHERE login = ?").get(name);
    if (!(await checkPassword(typeof password === "string" ? password.slice(0, 200) : "", row?.pass))) {
      log(req, null, "admin.fail");
      throw new HttpError(401, "wrong");
    }
    fails.clear(ip);
    const fresh = newToken();
    sql("INSERT INTO admin_sessions (hash, login, expires) VALUES (?, ?, ?)").run(tokenHash(fresh), name, Date.now() + SECONDS * 1000);
    setCookie(req, res, COOKIE, fresh, SECONDS, PATH);
    log(req, null, "admin.login", { login: name });
    return send(res, 200, {});
  }

  const session = hash && sql("SELECT login FROM admin_sessions WHERE hash = ? AND expires > ?").get(hash, Date.now());
  if (!session) throw new HttpError(401, "session");
  if (key === `POST ${PATH}/logout`) {
    sql("DELETE FROM admin_sessions WHERE hash = ?").run(hash);
    setCookie(req, res, COOKIE, "", 0, PATH);
    return send(res, 200, {});
  }

  const url = new URL(req.url, "http://local");
  const path = url.pathname.slice(PATH.length);
  if (req.method !== "GET") throw new HttpError(404, "missing");
  if (path === "/summary") return send(res, 200, summary());
  if (path === "/generator") return send(res, 200, await generatorState());
  if (path === "/users") return send(res, 200, users(url.searchParams));
  if (path === "/works") return send(res, 200, works(url.searchParams));
  if (path === "/events") return send(res, 200, events(url.searchParams));
  const one = /^\/users\/([a-z0-9]+)$/.exec(path);
  if (one) return send(res, 200, person(one[1]));
  const frame = /^\/frames\/([a-z0-9]{8,40})(\/thumb)?$/.exec(path);
  const row = frame && sql("SELECT id, mime FROM works WHERE id = ?").get(frame[1]);
  if (!row) throw new HttpError(404, "missing");
  return sendFrame(res, row, Boolean(frame[2]));
}
