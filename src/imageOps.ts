import { track } from "./api";
import type { Frame } from "./types";

export class LimitError extends Error {}

export type Grade = {
  exposure: number;
  contrast: number;
  temperature: number;
  smooth: number;
  saturate: number;
};

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("image"));
    image.src = src;
  });
}

function canvas(width: number, height: number) {
  const node = document.createElement("canvas");
  node.width = Math.max(1, Math.round(width));
  node.height = Math.max(1, Math.round(height));
  const ctx = node.getContext("2d");
  if (!ctx) throw new Error("canvas");
  return { node, ctx };
}

function jpeg(node: HTMLCanvasElement, quality = 0.92) {
  return node.toDataURL("image/jpeg", quality);
}

export async function fileToFrame(file: File, maxEdge: number): Promise<Frame> {
  if (!file.type.startsWith("image/")) throw new Error("type");
  const url = URL.createObjectURL(file);
  try {
    const image = await loadImage(url);
    return drawContain(image, maxEdge);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function drawContain(image: HTMLImageElement, maxEdge: number): Frame {
  const long = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = long > maxEdge ? maxEdge / long : 1;
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const { node, ctx } = canvas(width, height);
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(image, 0, 0, width, height);
  return { url: jpeg(node), width, height };
}

export async function frameImage(src: string, ratio: number, maxEdge: number): Promise<Frame> {
  const image = await loadImage(src);
  const sourceRatio = image.naturalWidth / image.naturalHeight;
  let sx = 0;
  let sy = 0;
  let sw = image.naturalWidth;
  let sh = image.naturalHeight;
  if (sourceRatio > ratio) {
    sw = Math.round(sh * ratio);
    sx = Math.round((image.naturalWidth - sw) / 2);
  } else {
    sh = Math.round(sw / ratio);
    sy = Math.round((image.naturalHeight - sh) / 2);
  }
  const long = Math.max(sw, sh);
  const scale = long > maxEdge ? maxEdge / long : 1;
  const width = Math.max(1, Math.round(sw * scale));
  const height = Math.max(1, Math.round(sh * scale));
  const { node, ctx } = canvas(width, height);
  ctx.drawImage(image, sx, sy, sw, sh, 0, 0, width, height);
  return { url: jpeg(node), width, height };
}

export async function makeThumb(src: string) {
  if (!src.startsWith("data:")) return src;
  const image = await loadImage(src);
  const edge = 640;
  const scale = Math.min(1, edge / Math.max(image.naturalWidth, image.naturalHeight));
  const { node, ctx } = canvas(image.naturalWidth * scale, image.naturalHeight * scale);
  ctx.drawImage(image, 0, 0, node.width, node.height);
  return jpeg(node, 0.8);
}

export function maskHasInk(mask: HTMLCanvasElement | null) {
  if (!mask || mask.width < 2 || mask.height < 2) return false;
  const ctx = mask.getContext("2d");
  if (!ctx) return false;
  const { data } = ctx.getImageData(0, 0, mask.width, mask.height);
  for (let index = 3; index < data.length; index += 64) {
    if (data[index] > 16) return true;
  }
  return false;
}

export function gradeFromText(text: string): Grade {
  const query = text.toLowerCase();
  const grade: Grade = { exposure: 0, contrast: 0, temperature: 0, smooth: 0, saturate: 1 };
  if (/тепл|warm|gold|золот/.test(query)) grade.temperature += 0.45;
  if (/холод|cool|cold/.test(query)) grade.temperature -= 0.45;
  if (/ярч|светл|bright/.test(query)) grade.exposure += 0.14;
  if (/темн|dark/.test(query)) grade.exposure -= 0.16;
  if (/контраст|contrast/.test(query)) grade.contrast += 0.22;
  if (/ч\/б|чб|mono|black and white|чёрно|черно/.test(query)) grade.saturate = 0;
  if (/мягк|soft|глад/.test(query)) grade.smooth += 0.45;
  if (/резк|sharp|чётк|четк/.test(query)) grade.contrast += 0.18;
  const touched = grade.exposure || grade.contrast || grade.temperature || grade.smooth || grade.saturate !== 1;
  if (!touched) {
    grade.contrast = 0.12;
    grade.temperature = 0.22;
  }
  return grade;
}

export function cssFilter(grade: Grade) {
  const brightness = (1 + grade.exposure).toFixed(3);
  const contrast = (1 + grade.contrast).toFixed(3);
  const saturate = grade.saturate.toFixed(3);
  if (grade.temperature >= 0) {
    const sepia = grade.temperature.toFixed(3);
    const sat = (grade.saturate * (1 + grade.temperature * 0.35)).toFixed(3);
    return `brightness(${brightness}) contrast(${contrast}) sepia(${sepia}) saturate(${sat})`;
  }
  const amount = (-grade.temperature).toFixed(3);
  return `brightness(${brightness}) contrast(${contrast}) hue-rotate(180deg) sepia(${amount}) hue-rotate(180deg) saturate(${saturate})`;
}

async function gradedCanvas(image: HTMLImageElement, grade: Grade) {
  const { node, ctx } = canvas(image.naturalWidth, image.naturalHeight);
  ctx.filter = cssFilter(grade);
  ctx.drawImage(image, 0, 0, node.width, node.height);
  if (grade.smooth > 0) {
    ctx.filter = `${cssFilter(grade)} blur(14px)`;
    ctx.globalAlpha = Math.min(0.65, grade.smooth);
    ctx.drawImage(image, 0, 0, node.width, node.height);
    ctx.globalAlpha = 1;
  }
  ctx.filter = "none";
  return node;
}

export async function applyGrade(src: string, grade: Grade, mask?: HTMLCanvasElement | null): Promise<Frame> {
  const image = await loadImage(src);
  const graded = await gradedCanvas(image, grade);
  if (mask && maskHasInk(mask)) {
    const { node, ctx } = canvas(image.naturalWidth, image.naturalHeight);
    ctx.drawImage(image, 0, 0, node.width, node.height);
    const layer = canvas(node.width, node.height);
    layer.ctx.drawImage(graded, 0, 0);
    layer.ctx.globalCompositeOperation = "destination-in";
    layer.ctx.drawImage(mask, 0, 0, node.width, node.height);
    ctx.drawImage(layer.node, 0, 0);
    return { url: jpeg(node), width: node.width, height: node.height };
  }
  return { url: jpeg(graded), width: graded.width, height: graded.height };
}

export async function removeMasked(src: string, mask: HTMLCanvasElement): Promise<Frame> {
  const image = await loadImage(src);
  const { node, ctx } = canvas(image.naturalWidth, image.naturalHeight);
  ctx.drawImage(image, 0, 0);
  const blurred = canvas(node.width, node.height);
  blurred.ctx.filter = "blur(36px)";
  blurred.ctx.drawImage(image, 0, 0, node.width, node.height);
  blurred.ctx.filter = "none";
  blurred.ctx.globalCompositeOperation = "destination-in";
  blurred.ctx.drawImage(mask, 0, 0, node.width, node.height);
  ctx.drawImage(blurred.node, 0, 0);
  return { url: jpeg(node), width: node.width, height: node.height };
}

export async function replaceMasked(src: string, mask: HTMLCanvasElement, color: string): Promise<Frame> {
  const image = await loadImage(src);
  const { node, ctx } = canvas(image.naturalWidth, image.naturalHeight);
  ctx.drawImage(image, 0, 0);
  const layer = canvas(node.width, node.height);
  layer.ctx.fillStyle = color;
  layer.ctx.fillRect(0, 0, node.width, node.height);
  layer.ctx.globalCompositeOperation = "destination-in";
  layer.ctx.drawImage(mask, 0, 0, node.width, node.height);
  ctx.drawImage(layer.node, 0, 0);
  return { url: jpeg(node), width: node.width, height: node.height };
}

export async function expandFrame(
  src: string,
  mode: "all" | "x" | "y",
  grow: number,
  maxEdge: number,
): Promise<Frame> {
  const image = await loadImage(src);
  let width = image.naturalWidth;
  let height = image.naturalHeight;
  if (mode !== "y") width = Math.round(width * (1 + grow));
  if (mode !== "x") height = Math.round(height * (1 + grow));
  const scale = Math.min(1, maxEdge / Math.max(width, height));
  width = Math.max(1, Math.round(width * scale));
  height = Math.max(1, Math.round(height * scale));
  const innerW = Math.round(image.naturalWidth * scale);
  const innerH = Math.round(image.naturalHeight * scale);
  const ox = Math.round((width - innerW) / 2);
  const oy = Math.round((height - innerH) / 2);
  const { node, ctx } = canvas(width, height);
  ctx.filter = "blur(26px)";
  ctx.drawImage(image, -32, -32, width + 64, height + 64);
  ctx.filter = "none";
  ctx.drawImage(image, ox, oy, innerW, innerH);
  return { url: jpeg(node), width, height };
}

function cropDetail(image: CanvasImageSource, sx: number, sy: number, size: number, out: number, smooth: boolean) {
  const { node, ctx } = canvas(out, out);
  ctx.imageSmoothingEnabled = smooth;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, sx, sy, size, size, 0, 0, out, out);
  return jpeg(node, 0.9);
}

export async function upscaleFrame(src: string, factor: 2 | 4, maxEdge: number) {
  const image = await loadImage(src);
  const long = Math.max(image.naturalWidth, image.naturalHeight);
  const target = Math.min(long * factor, maxEdge);
  if (target <= long + 8) throw new LimitError("limit");
  const scale = target / long;
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const { node, ctx } = canvas(width, height);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(image, 0, 0, width, height);
  const crop = Math.round(Math.min(image.naturalWidth, image.naturalHeight) * 0.36);
  const sx = Math.round((image.naturalWidth - crop) / 2);
  const sy = Math.round((image.naturalHeight - crop) / 2);
  const previewBefore = cropDetail(image, sx, sy, crop, 900, false);
  const previewAfter = cropDetail(node, Math.round(sx * scale), Math.round(sy * scale), Math.round(crop * scale), 900, true);
  return {
    frame: { url: jpeg(node), width, height } satisfies Frame,
    previewBefore,
    previewAfter,
  };
}

function cornerInk(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const sample = ctx.getImageData(Math.max(0, width - 48), Math.max(0, height - 32), 24, 16).data;
  let sum = 0;
  let count = 0;
  for (let index = 0; index < sample.length; index += 4) {
    sum += 0.2126 * sample[index] + 0.7152 * sample[index + 1] + 0.0722 * sample[index + 2];
    count += 1;
  }
  return sum / Math.max(1, count) > 150 ? "#141414" : "#f4f4f4";
}

export async function renderExport(
  src: string,
  options: { mime: string; edge: number; watermark: boolean },
) {
  const image = await loadImage(src);
  const long = Math.max(image.naturalWidth, image.naturalHeight);
  const scale = Math.min(1, options.edge / long);
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const { node, ctx } = canvas(width, height);
  ctx.drawImage(image, 0, 0, width, height);
  if (options.watermark) {
    const size = Math.max(14, Math.round(width * 0.02));
    ctx.font = `500 ${size}px Onest, sans-serif`;
    ctx.fillStyle = cornerInk(ctx, width, height);
    ctx.textBaseline = "bottom";
    ctx.fillText("Augen", width - ctx.measureText("Augen").width - size, height - size * 0.7);
  }
  const quality = options.mime === "image/png" ? undefined : 0.92;
  const blob = await new Promise<Blob | null>((resolve) => node.toBlob(resolve, options.mime, quality));
  if (!blob) throw new Error("export");
  return blob;
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  track("download", { file: filename, size: blob.size });
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function fileStamp() {
  const now = new Date();
  const part = (value: number) => String(value).padStart(2, "0");
  return `${now.getFullYear()}${part(now.getMonth() + 1)}${part(now.getDate())}-${part(now.getHours())}${part(now.getMinutes())}`;
}

export function backgroundColor(text: string, fallback: string) {
  const query = text.toLowerCase();
  if (/бел|white/.test(query)) return "#f3f3f3";
  if (/чёрн|черн|black/.test(query)) return "#141414";
  if (/сер|gray|grey/.test(query)) return "#8e8e8e";
  if (/песок|sand|беж|beige/.test(query)) return "#cbb89a";
  if (/син|blue/.test(query)) return "#d5dbe3";
  return fallback;
}
