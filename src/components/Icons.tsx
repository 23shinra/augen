import type { ReactNode } from "react";
import type { Tool } from "../types";
import "../styles/icons.css";

/**
 * Иконки инструментов: контур, мягкая заливка (i-tone) и одна акцентная деталь (i-accent).
 * Подвижная часть (i-move) оживает при наведении и выборе, см. icons.css.
 */
const drawings: Record<Tool, ReactNode> = {
  // Искра: кадр рождается из фразы
  generate: (
    <>
      <path className="i-tone" d="M10.5 5c.8 4.4 2.6 6.2 7 7-4.4.8-6.2 2.6-7 7-.8-4.4-2.6-6.2-7-7 4.4-.8 6.2-2.6 7-7Z" />
      <path d="M10.5 5c.8 4.4 2.6 6.2 7 7-4.4.8-6.2 2.6-7 7-.8-4.4-2.6-6.2-7-7 4.4-.8 6.2-2.6 7-7Z" />
      <path className="i-accent i-solid i-move" d="M18.5 2.5c.35 1.9 1.1 2.65 3 3-1.9.35-2.65 1.1-3 3-.35-1.9-1.1-2.65-3-3 1.9-.35 2.65-1.1 3-3Z" />
    </>
  ),
  // Кисть оставляет мазок
  edit: (
    <>
      <path className="i-accent i-draw" pathLength={1} d="M12.5 20.5c2.2-1.5 3.6 1 5.4 0 1-.5 1.6-1.2 2.6-1.2" />
      <g className="i-move">
        <path className="i-tone" d="M7.2 13.2c2 0 3.6 1.6 3.6 3.5 0 2.6-2.4 3.8-7.3 3.8 1.3-1.2 1-2.3 1.1-3.8.1-2 1-3.5 2.6-3.5Z" />
        <path d="M7.2 13.2c2 0 3.6 1.6 3.6 3.5 0 2.6-2.4 3.8-7.3 3.8 1.3-1.2 1-2.3 1.1-3.8.1-2 1-3.5 2.6-3.5Z" />
        <path d="M8.2 13.2 17.4 4a2.05 2.05 0 0 1 2.9 2.9l-9.5 9" />
      </g>
    </>
  ),
  // Ластик стирает след
  remove: (
    <>
      <path className="i-accent i-draw" pathLength={1} d="M12.5 20.5h8" />
      <g className="i-move">
        <path className="i-tone" d="m8.3 9.5 6.4 6.4-3.6 3.6a2 2 0 0 1-1.4.6H8.6a2 2 0 0 1-1.4-.6l-3-3a2 2 0 0 1 0-2.9Z" />
        <path d="m4.2 13.6 9.5-9.5a2 2 0 0 1 2.9 0l3.5 3.5a2 2 0 0 1 0 2.9l-9 9a2 2 0 0 1-1.4.6H8.6a2 2 0 0 1-1.4-.6l-3-3a2 2 0 0 1 0-2.9Z" />
        <path d="m8.3 9.5 6.4 6.4" />
      </g>
    </>
  ),
  // Фигура остаётся, фон за ней меняется
  background: (
    <>
      <rect className="i-tone" x="3" y="3" width="18" height="18" rx="4.5" />
      <path className="i-accent i-move" d="M3.8 11 11 3.8M3.8 16.2l3-3M16.2 3.8l-2.6 2.6" />
      <rect x="3" y="3" width="18" height="18" rx="4.5" />
      <path className="i-solid" d="M13.5 8.2a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2ZM8.2 20.2c.3-3 2.4-5 5.3-5s5 2 5.3 5Z" />
    </>
  ),
  // Кадр раздвигается за свои края
  expand: (
    <>
      <rect className="i-tone" x="8" y="8" width="8" height="8" rx="2" />
      <rect x="8" y="8" width="8" height="8" rx="2" />
      <g className="i-accent i-move">
        <path d="M3 8V6a3 3 0 0 1 3-3h2M16 3h2a3 3 0 0 1 3 3v2M21 16v2a3 3 0 0 1-3 3h-2M8 21H6a3 3 0 0 1-3-3v-2" />
      </g>
    </>
  ),
  // Маленький кадр вырастает в большой
  upscale: (
    <>
      <path d="M3 10V7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4h-3" />
      <rect className="i-tone" x="3" y="13.5" width="7.5" height="7.5" rx="2.2" />
      <rect x="3" y="13.5" width="7.5" height="7.5" rx="2.2" />
      <path className="i-accent i-move" d="M12.2 11.8 16.8 7.2M12.8 7.2h4v4" />
    </>
  ),
  // Ползунки света и цвета
  retouch: (
    <>
      <path d="M3 7h5.5M13.5 7H21M3 17h7.5M15.5 17H21" />
      <g className="i-move">
        <circle className="i-tone" cx="11" cy="7" r="2.6" />
        <circle cx="11" cy="7" r="2.6" />
      </g>
      <circle className="i-accent i-solid i-move i-back" cx="13" cy="17" r="2.6" />
    </>
  ),
};

export function Icon({ name }: { name: Tool }) {
  return (
    <svg className={`icon icon-${name}`} viewBox="0 0 24 24" aria-hidden>
      {drawings[name]}
    </svg>
  );
}
