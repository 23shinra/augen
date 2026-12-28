import type { Tool } from "../types";

const common = {
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.25,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

export function Icon({ name }: { name: Tool }) {
  if (name === "generate") {
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="7.25" />
        <circle cx="12" cy="12" r="2.25" />
      </svg>
    );
  }
  if (name === "edit") {
    return (
      <svg {...common}>
        <path d="M4 20l1.2-4.2L16.6 4.4l3 3L8.2 18.8 4 20z" />
      </svg>
    );
  }
  if (name === "remove") {
    return (
      <svg {...common}>
        <path d="M4.5 15.5 12 5.5l6.5 5.2-7.5 10.3H7z" />
        <path d="M12 5.5 18.5 10.7" />
      </svg>
    );
  }
  if (name === "background") {
    return (
      <svg {...common}>
        <rect x="4" y="5" width="16" height="14" />
        <path d="M4 14.5h16" />
      </svg>
    );
  }
  if (name === "expand") {
    return (
      <svg {...common}>
        <path d="M9 4H4v5M15 4h5v5M4 15v5h5M20 15v5h-5" />
      </svg>
    );
  }
  if (name === "upscale") {
    return (
      <svg {...common}>
        <rect x="6.5" y="6.5" width="11" height="11" />
        <path d="M12 3.5V6M12 18v2.5M3.5 12H6M18 12h2.5" />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="12" cy="12" r="2.5" />
      <path d="M12 4.5V7M12 17v2.5M4.5 12H7M17 12h2.5" />
    </svg>
  );
}
