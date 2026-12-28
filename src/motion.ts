import { useEffect, useLayoutEffect, type RefObject } from "react";

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Движение при прокрутке.
 * data-reveal — появляется один раз, когда входит в экран (получает data-in).
 * data-parallax — получает --p от -1 (внизу экрана) до 1 (вверху).
 * Корень получает data-motion и data-past, когда первый экран пролистан. Сам первый экран (.hero) — --s,
 * долю своей прокрутки: на корне она пересчитывала бы стили всей страницы на каждом кадре.
 * Без data-motion стили показывают всё сразу, поэтому при отключённых анимациях ничего не скрыто.
 */
export function useScrollMotion(root: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const node = root.current;
    if (!node || reducedMotion()) return;
    node.dataset.motion = "";

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          // Пролистанное якорем тоже считается показанным
          if (!entry.isIntersecting && entry.boundingClientRect.top > 0) continue;
          (entry.target as HTMLElement).dataset.in = "";
          observer.unobserve(entry.target);
        }
      },
      // Пальцем листают быстро: на телефоне появление начинается ещё до экрана, иначе виден пустой фон
      { rootMargin: window.matchMedia("(hover: none)").matches ? "0px 0px 25% 0px" : "0px 0px -12% 0px" },
    );
    node.querySelectorAll("[data-reveal]").forEach((item) => observer.observe(item));

    const layers = [...node.querySelectorAll<HTMLElement>("[data-parallax]")];
    const hero = node.querySelector<HTMLElement>(".hero");
    let shift = "";
    let past = false;
    let frame = 0;
    const update = () => {
      frame = 0;
      const height = window.innerHeight;
      const next = Math.min(1, Math.max(0, window.scrollY / height)).toFixed(4);
      if (next !== shift) {
        shift = next;
        hero?.style.setProperty("--s", next);
      }
      const covered = window.scrollY > height + 40;
      if (covered !== past) node.toggleAttribute("data-past", (past = covered));
      const boxes = layers.map((layer) => layer.getBoundingClientRect());
      layers.forEach((layer, index) => {
        const box = boxes[index];
        if (box.bottom < -80 || box.top > height + 80) return;
        const value = 1 - (2 * box.bottom) / (height + box.height);
        layer.style.setProperty("--p", Math.min(1, Math.max(-1, value)).toFixed(4));
      });
    };
    const request = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      delete node.dataset.motion;
      delete node.dataset.past;
    };
  }, [root]);
}

/** Печатает примеры в подсказке пустого поля. Останавливается, как только поле занято. */
export function useTypedPlaceholder(input: RefObject<HTMLInputElement | null>, phrases: string[], rest: string) {
  useEffect(() => {
    const field = input.current;
    if (!field || reducedMotion()) return;
    let timer = 0;
    let phrase = 0;
    let length = 0;
    let erasing = false;
    const tick = () => {
      if (document.activeElement === field || field.value) {
        field.placeholder = rest;
        length = 0;
        erasing = false;
        timer = window.setTimeout(tick, 1200);
        return;
      }
      const text = phrases[phrase % phrases.length];
      length += erasing ? -1 : 1;
      field.placeholder = text.slice(0, length) || "\u00a0";
      let wait = erasing ? 22 : 58;
      if (!erasing && length >= text.length) {
        erasing = true;
        wait = 2400;
      } else if (erasing && length <= 0) {
        erasing = false;
        phrase += 1;
        wait = 420;
      }
      timer = window.setTimeout(tick, wait);
    };
    timer = window.setTimeout(tick, 2200);
    return () => {
      window.clearTimeout(timer);
      field.placeholder = rest;
    };
  }, [input, phrases, rest]);
}
