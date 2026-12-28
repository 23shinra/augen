import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export function Compare({
  before,
  after,
  alt,
  beforeLabel,
  afterLabel,
  intro = false,
  placeholder,
}: {
  before: string | ReactNode;
  after: string;
  alt: string;
  beforeLabel: string;
  afterLabel: string;
  /** Ползунок сам проходит по кадру, когда сравнение появляется на экране. */
  intro?: boolean;
  /** Размытая заглушка, пока грузится фото. */
  placeholder?: CSSProperties;
}) {
  const [pos, setPos] = useState(62);
  const root = useRef<HTMLDivElement>(null);
  const touched = useRef(false);

  useEffect(() => {
    const node = root.current;
    if (!intro || !node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    touched.current = false;
    setPos(70);
    let frame = 0;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const started = performance.now();
        const step = (now: number) => {
          if (touched.current) return;
          const time = Math.min(1, Math.max(0, now - started - 250) / 2200);
          // Сначала открывает кадр почти целиком, потом возвращается к середине
          const ease = (value: number) => value * value * (3 - 2 * value);
          setPos(time < 0.6 ? 70 - 48 * ease(time / 0.6) : 22 + 30 * ease((time - 0.6) / 0.4));
          if (time < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
      },
      { threshold: 0.3 },
    );
    observer.observe(node);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [intro]);

  return (
    <div ref={root} className="compare" style={{ ["--pos" as string]: `${pos}%` }}>
      <div className="compare-before">
        {typeof before === "string" ? <img src={before} alt="" style={placeholder} /> : before}
      </div>
      <img className="compare-after" src={after} alt={alt} style={placeholder} />
      <span className="compare-tag left">{beforeLabel}</span>
      <span className="compare-tag right">{afterLabel}</span>
      <span className="compare-line" />
      <span className="compare-handle">
        <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 5.5 2.5 10 7 14.5M13 5.5l4.5 4.5-4.5 4.5" />
        </svg>
      </span>
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        aria-label={`${beforeLabel} / ${afterLabel}`}
        onPointerDown={() => {
          touched.current = true;
        }}
        onChange={(event) => {
          touched.current = true;
          setPos(Number(event.target.value));
        }}
      />
    </div>
  );
}
