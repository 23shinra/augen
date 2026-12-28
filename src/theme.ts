import { flushSync } from "react-dom";
import type { Theme } from "./types";

let running: ViewTransition | null = null;
/** Тема, к которой уже идёт наплыв: страница меняется на кадр позже нажатия. */
let target: Theme | null = null;

/** Меняет тему мягким наплывом. Без поддержки в браузере или без анимаций в системе — сразу. */
export function toggleTheme(apply: (theme: Theme) => void) {
  const root = document.documentElement;
  const next: Theme = (target ?? root.dataset.theme) === "dark" ? "light" : "dark";
  const change = () => {
    flushSync(() => apply(next));
    root.dataset.theme = next;
  };
  if (!document.startViewTransition || matchMedia("(prefers-reduced-motion: reduce)").matches) {
    change();
    return;
  }
  // Собственные переходы кнопок и карточек иначе догоняли бы наплыв
  target = next;
  root.classList.add("theming");
  const transition = document.startViewTransition(change);
  running = transition;
  // Повторное нажатие прерывает прошлый наплыв, это не ошибка
  transition.ready.catch(() => {});
  void transition.finished.finally(() => {
    if (running !== transition) return;
    running = null;
    target = null;
    root.classList.remove("theming");
  });
}
