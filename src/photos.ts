import { previews } from "./previews";

/* Размеры собирает scripts/media.py: row и row2 — для лент, m и l — для крупных фото. */
const stem = (src: string) => src.split("/").pop()!.replace(/\.\w+$/, "");
const file = (src: string, size: "row" | "row2" | "m" | "l") => `/media/web/${stem(src)}-${size}.webp`;

/**
 * Крупное фото для блока width × height (в CSS-пикселях), который оно заполняет целиком.
 * Считается по обеим сторонам: горизонтальный снимок в высоком блоке растягивается по высоте,
 * и выбор по одной ширине дал бы мыло. sharp — предел плотности.
 */
export function photo(src: string, width: number, height: number, sharp = 3) {
  const [w, h] = previews[stem(src)];
  const need = Math.max(width / w, height / h) * Math.min(window.devicePixelRatio || 1, sharp);
  const medium = Math.min(1, 1080 / Math.min(w, h));
  return file(src, need <= medium * 1.12 ? "m" : "l");
}

/** Фото, показанное целиком в просмотре на весь экран. */
export function wholePhoto(src: string) {
  const [w, h] = previews[stem(src)];
  const scale = Math.min(window.innerWidth / w, window.innerHeight / h);
  return photo(src, w * scale, h * scale);
}

/** Фото первого экрана выбирает index.html, чтобы начать загрузку раньше кода. */
export const heroPhoto = () =>
  (window as Window & { heroPhoto?: string }).heroPhoto ?? photo("dune", window.innerWidth, window.innerHeight, 2);

/** Вечерняя долина. В высоком блоке — вертикальный снимок: горизонтальный пришлось бы растягивать. */
export function eveningPhoto(width: number, height: number) {
  const name = height > width ? "reflection" : "fog";
  return { src: photo(name, width, height), style: preview(name) };
}

/* Ряд на телефоне — 46vw, указано 40: иначе широкие айфоны берут вдвое более тяжёлый файл без видимой разницы */
export const rowPhoto = (src: string, ratio: number) => ({
  src: file(src, "row"),
  srcSet: `${file(src, "row")} ${Math.round(560 * ratio)}w, ${file(src, "row2")} ${Math.round(760 * ratio)}w`,
  sizes: `(max-width: 860px) ${(40 * ratio).toFixed(1)}vw, ${(22 * ratio).toFixed(1)}vw`,
});

/** Размытая заглушка под фото: видна сразу, пока грузится настоящее. */
export const preview = (src: string) => ({ backgroundImage: `url("${previews[stem(src)][2]}")` });

/** Тихо загружает фото заранее, когда страница уже показана. Возвращает отмену. */
export function preloadLater(sources: string[]) {
  const saving = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
  if (saving) return () => {};
  let timer = 0;
  const load = () => {
    timer = window.setTimeout(() => sources.forEach((src) => (new Image().src = src)), 1500);
  };
  if (document.readyState === "complete") load();
  else window.addEventListener("load", load, { once: true });
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener("load", load);
  };
}
