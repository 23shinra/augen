import { useLayoutEffect, useRef, useState, type HTMLAttributes, type InputHTMLAttributes, type RefObject } from "react";

/** Группа кнопок, где подложка выбранной не мигает, а переезжает. Выбранная — aria-pressed или aria-current. */
export function Glide({ as: Tag = "div", box, children, ...rest }: HTMLAttributes<HTMLElement> & { as?: "div" | "nav"; box?: RefObject<HTMLElement | null> }) {
  const own = useRef<HTMLElement>(null);
  const root = box ?? own;
  const pill = useRef<HTMLElement>(null);
  const place = useRef(() => {
    const mark = pill.current;
    const on = root.current?.querySelector<HTMLElement>(':scope > [aria-pressed="true"], :scope > [aria-current="true"]');
    if (!mark) return;
    if (!on || !on.offsetWidth) {
      mark.style.opacity = "0";
      delete mark.dataset.ready;
      return;
    }
    const next = `translate(${on.offsetLeft}px, ${on.offsetTop}px)`;
    if (mark.style.transform === next && mark.style.width === `${on.offsetWidth}px` && mark.style.height === `${on.offsetHeight}px`) return;
    mark.style.transform = next;
    mark.style.width = `${on.offsetWidth}px`;
    mark.style.height = `${on.offsetHeight}px`;
    mark.style.opacity = "1";
    // Первое появление — сразу на месте, плавно только дальше
    if (mark.dataset.ready === undefined) {
      void mark.offsetWidth;
      mark.dataset.ready = "";
    }
  });
  useLayoutEffect(() => place.current());
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => place.current());
    if (root.current) {
      observer.observe(root.current);
      for (const child of root.current.children) if (child !== pill.current) observer.observe(child);
    }
    return () => observer.disconnect();
  }, [root]);
  return (
    <Tag ref={root as RefObject<HTMLDivElement>} {...rest}>
      <i ref={pill} className="glide" aria-hidden />
      {children}
    </Tag>
  );
}

/** Текст, который при смене прокручивается: вверх, если order вырос, вниз — если стал меньше. */
export function Roll({ text, order = 0 }: { text: string; order?: number }) {
  const [now, setNow] = useState({ text, order, old: null as string | null, up: true, turn: 0 });
  if (now.text !== text) setNow({ text, order, old: now.text, up: order >= now.order, turn: now.turn + 1 });
  return (
    <span className="roll" data-dir={now.up ? "up" : "down"}>
      <span key={now.turn} className={now.turn ? "roll-in" : undefined}>
        {now.text}
      </span>
      {now.old !== null ? (
        <span key={`old${now.turn}`} className="roll-out" aria-hidden onAnimationEnd={() => setNow((value) => ({ ...value, old: null }))}>
          {now.old}
        </span>
      ) : null}
    </span>
  );
}

/** Ползунок с заливкой от нуля до значения. */
export function Range(props: InputHTMLAttributes<HTMLInputElement> & { min: number; max: number; value: number }) {
  const at = (value: number) => (value - props.min) / (props.max - props.min);
  const zero = at(Math.max(props.min, Math.min(0, props.max)));
  const here = at(props.value);
  return (
    <input
      type="range"
      {...props}
      style={{ ["--from" as string]: Math.min(zero, here), ["--to" as string]: Math.max(zero, here) }}
    />
  );
}
