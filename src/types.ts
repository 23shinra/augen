export type Theme = "light" | "dark";
export type Lang = "ru" | "en";
export type PackId = "t2500" | "t10000" | "t50000";
export type Ratio = "1:1" | "3:2" | "2:3" | "4:5" | "16:9";
export type Tool =
  | "generate"
  | "edit"
  | "remove"
  | "background"
  | "expand"
  | "upscale"
  | "retouch";
export type Kind = "generated" | "edited";

export type Frame = {
  url: string;
  width: number;
  height: number;
};

export type Version = Frame & {
  id: string;
  thumb: string;
  prompt: string;
  kind: Kind;
  op: string;
  at: number;
};

export type Work = Version;

export type Project = {
  id: string;
  title: string;
  ratio: Ratio;
  versions: Version[];
  index: number;
};

export type Payment = {
  id: string;
  at: number;
  /** Может быть пакетом, которого уже нет в продаже. */
  packId: string;
  tokens: number;
  amount: number;
};

/** Пользователь, как его отдаёт сервер. */
export type User = {
  id: string;
  email: string;
  name: string;
  credits: number;
  payments: Payment[];
};

export type Settings = {
  theme: Theme;
  lang: Lang;
  name: string;
  email: string;
  credits: number;
  payments: Payment[];
};

export const RATIOS: Ratio[] = ["1:1", "3:2", "2:3", "4:5", "16:9"];

export const RATIO_PARTS: Record<Ratio, [number, number]> = {
  "1:1": [1, 1],
  "3:2": [3, 2],
  "2:3": [2, 3],
  "4:5": [4, 5],
  "16:9": [16, 9],
};

export function ratioValue(ratio: Ratio) {
  const [w, h] = RATIO_PARTS[ratio];
  return w / h;
}

export function uid() {
  return Math.random().toString(36).slice(2, 8) + Date.now().toString(36);
}

export const UNTITLED = new Set(["Без названия", "Untitled"]);
