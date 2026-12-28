/** Рабочий сервер: npm run build, затем npm start. Отдаёт dist и /api. */
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join, normalize, sep } from "node:path";
import { ROOT } from "./env.js";
import { api } from "./api.js";

const DIST = join(ROOT, "dist");
const PORT = Number(process.env.PORT) || 8080;
const TYPES = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".jpg": "image/jpeg", ".png": "image/png", ".ico": "image/x-icon", ".webmanifest": "application/manifest+json", ".woff2": "font/woff2", ".woff": "font/woff",
};

async function page(req, res) {
  let path = "";
  try {
    path = normalize(decodeURIComponent(new URL(req.url, "http://local").pathname));
  } catch {
    /* кривой адрес — главная */
  }
  let file = join(DIST, path);
  const inside = file.startsWith(DIST + sep) && (await stat(file).catch(() => null))?.isFile();
  if (!inside) {
    // У файлов есть расширение: для них честный 404, для адресов страниц — index.html
    if (extname(path)) return res.writeHead(404).end();
    file = join(DIST, "index.html");
  }
  res.writeHead(200, {
    "Content-Type": TYPES[extname(file)] ?? "application/octet-stream",
    "Cache-Control": path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : path.startsWith("/media/") ? "public, max-age=86400" : "no-cache",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "strict-origin-when-cross-origin",
  });
  createReadStream(file).on("error", () => res.destroy()).pipe(res);
}

createServer((req, res) => api(req, res, () => void page(req, res).catch(() => res.destroy()))).listen(PORT, () => {
  console.log(`Augen: http://localhost:${PORT}`);
});
