import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const derive = promisify(scrypt);
const COST = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const key = await derive(password.normalize("NFKC"), salt, 32, COST);
  return `${salt.toString("base64")}.${key.toString("base64")}`;
}

const nobody = hashPassword(randomBytes(16).toString("hex"));

/** Для несуществующего аккаунта считает так же долго: по времени ответа не узнать, есть ли такая почта. */
export async function checkPassword(password, stored) {
  const [salt, key] = (stored ?? (await nobody)).split(".").map((part) => Buffer.from(part, "base64"));
  const same = timingSafeEqual(await derive(password.normalize("NFKC"), salt, 32, COST), key);
  return same && Boolean(stored);
}
