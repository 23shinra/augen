import type { Frame } from "./types";

/** Кадр с главной страницы для пространства. Живёт в памяти: для history.state он слишком большой. */
let plate: { prompt: string; frame: Frame } | null = null;

export function offerPlate(prompt: string, frame: Frame) {
  plate = { prompt, frame };
}

export function takePlate(prompt: string) {
  const frame = plate?.prompt === prompt ? plate.frame : null;
  plate = null;
  return frame;
}
