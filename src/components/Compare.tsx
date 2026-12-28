import { useState, type ReactNode } from "react";

export function Compare({
  before,
  after,
  alt,
  beforeLabel,
  afterLabel,
}: {
  before: string | ReactNode;
  after: string;
  alt: string;
  beforeLabel: string;
  afterLabel: string;
}) {
  const [pos, setPos] = useState(62);
  return (
    <div className="compare" style={{ ["--pos" as string]: `${pos}%` }}>
      <div className="compare-before">
        {typeof before === "string" ? <img src={before} alt="" /> : before}
      </div>
      <img className="compare-after" src={after} alt={alt} />
      <span className="compare-tag left">{beforeLabel}</span>
      <span className="compare-tag right">{afterLabel}</span>
      <span className="compare-line" />
      <span className="compare-handle" />
      <input
        type="range"
        min={0}
        max={100}
        value={pos}
        aria-label={`${beforeLabel} / ${afterLabel}`}
        onChange={(event) => setPos(Number(event.target.value))}
      />
    </div>
  );
}
