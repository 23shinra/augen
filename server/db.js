import { chmodSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { ROOT } from "./env.js";

/** Всё, что нельзя потерять и нельзя выкладывать: база и кадры. Папка в .gitignore. */
export const DATA = resolve(process.env.AUGEN_DATA || join(ROOT, "data"));
export const FRAMES = join(DATA, "frames");

mkdirSync(FRAMES, { recursive: true, mode: 0o700 });
chmodSync(DATA, 0o700);

export const db = new DatabaseSync(join(DATA, "augen.db"));
db.exec(`
  PRAGMA busy_timeout = 5000;
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, name TEXT NOT NULL, pass TEXT NOT NULL,
    credits INTEGER NOT NULL DEFAULT 0 CHECK (credits >= 0),
    created INTEGER NOT NULL, seen INTEGER NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS users_seen ON users(seen);
  CREATE INDEX IF NOT EXISTS users_created ON users(created);
  CREATE TABLE IF NOT EXISTS sessions (
    hash TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created INTEGER NOT NULL, seen INTEGER NOT NULL, expires INTEGER NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user);
  CREATE TABLE IF NOT EXISTS admins (login TEXT PRIMARY KEY, pass TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS admin_sessions (hash TEXT PRIMARY KEY, login TEXT NOT NULL, expires INTEGER NOT NULL);
  CREATE TABLE IF NOT EXISTS works (
    id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    prompt TEXT NOT NULL, kind TEXT NOT NULL, op TEXT NOT NULL, width INTEGER NOT NULL, height INTEGER NOT NULL,
    mime TEXT NOT NULL, size INTEGER NOT NULL, at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS works_user ON works(user, at);
  CREATE INDEX IF NOT EXISTS works_at ON works(at);
  CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY, user TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pack TEXT NOT NULL, tokens INTEGER NOT NULL, amount INTEGER NOT NULL, at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS payments_user ON payments(user, at);
  CREATE TABLE IF NOT EXISTS events (
    id INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, user TEXT, type TEXT NOT NULL,
    detail TEXT NOT NULL, ip TEXT NOT NULL, agent TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS events_user ON events(user, id);
  CREATE INDEX IF NOT EXISTS events_type ON events(type, id);
`);

// Встроенный lower() не знает кириллицы
db.function("low", { deterministic: true }, (value) => String(value ?? "").toLowerCase());

const cache = new Map();
/** Подготовленный запрос: sql("…").get(…). */
export function sql(text) {
  let statement = cache.get(text);
  if (!statement) cache.set(text, (statement = db.prepare(text)));
  return statement;
}
