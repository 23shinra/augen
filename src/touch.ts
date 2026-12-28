import { useEffect, useRef, type RefObject, type TouchEvent } from "react";

type Swipe = { left?: () => void; right?: () => void; down?: () => void };

/** Свайп одним пальцем. Щипок двумя остаётся браузеру. */
export function useSwipe({ left, right, down }: Swipe) {
  const start = useRef<{ x: number; y: number } | null>(null);
  return {
    onTouchStart: (event: TouchEvent) => {
      const zoomed = (window.visualViewport?.scale ?? 1) > 1.01;
      start.current = event.touches.length === 1 && !zoomed ? { x: event.touches[0].clientX, y: event.touches[0].clientY } : null;
    },
    onTouchEnd: (event: TouchEvent) => {
      if (!start.current) return;
      const dx = event.changedTouches[0].clientX - start.current.x;
      const dy = event.changedTouches[0].clientY - start.current.y;
      start.current = null;
      if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.4) (dx < 0 ? left : right)?.();
      else if (dy > 90 && dy > Math.abs(dx) * 1.4) down?.();
    },
  };
}

/** Экранная клавиатура не меняет высоту страницы, поэтому экран подгоняется под видимую часть. */
export function useKeyboardFit(ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const fit = () => {
      const node = ref.current;
      if (!node) return;
      const shown = view.scale < 1.01 && window.innerHeight - view.height > 150;
      node.classList.toggle("keyboard", shown);
      node.style.height = shown ? `${view.height}px` : "";
      node.style.top = shown ? `${view.offsetTop}px` : "";
    };
    view.addEventListener("resize", fit);
    view.addEventListener("scroll", fit);
    return () => {
      view.removeEventListener("resize", fit);
      view.removeEventListener("scroll", fit);
    };
  }, [ref]);
}
