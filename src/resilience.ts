import { lazy, type ComponentType } from "react";

const RELOADED = "augen-reloaded";
const pause = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

/** Safari запоминает и неудачный ответ. Запрашивает файлы кода заново, мимо сохранённого. */
export async function refreshFiles() {
  const files = [...document.querySelectorAll<HTMLLinkElement>('link[rel="modulepreload"]')].map((link) => link.href);
  const all = Promise.all(files.map((href) => fetch(href, { cache: "reload" }).catch(() => null)));
  await Promise.race([all, pause(4000)]);
}

/**
 * Страница, которая догружается отдельно. Обрыв сети — вторая попытка.
 * Если сайт обновили, пока он был открыт, старых файлов уже нет: страница один раз обновляется сама.
 */
export function lazyPage(load: () => Promise<ComponentType>) {
  return lazy(async () => {
    const page = await load().catch(() => pause(700).then(load)).catch(async (error) => {
      if (Date.now() - Number(sessionStorage.getItem(RELOADED) ?? 0) < 20_000) throw error;
      sessionStorage.setItem(RELOADED, String(Date.now()));
      await refreshFiles();
      window.location.reload();
      return new Promise<never>(() => {});
    });
    return { default: page };
  });
}

/** Фото, которое не загрузилось из-за сети, пробует ещё трижды и сразу после её возвращения. */
export function retryImages() {
  const tries = new WeakMap<HTMLImageElement, number>();
  const failed = new Set<HTMLImageElement>();
  const again = (image: HTMLImageElement) => {
    failed.delete(image);
    if (!image.isConnected || (image.complete && image.naturalWidth)) return;
    // Повтор того же адреса Safari пропускает, поэтому адрес слегка отличается
    const url = new URL(image.src);
    url.searchParams.set("again", String(tries.get(image) ?? 1));
    image.removeAttribute("srcset");
    image.src = url.href;
  };
  document.addEventListener(
    "error",
    (event) => {
      const image = event.target;
      if (!(image instanceof HTMLImageElement) || !image.src.startsWith(window.location.origin)) return;
      failed.add(image);
      const count = tries.get(image) ?? 0;
      if (count >= 3) return;
      tries.set(image, count + 1);
      window.setTimeout(() => again(image), 800 * 2 ** count);
    },
    true,
  );
  window.addEventListener("online", () => [...failed].forEach(again));
}
