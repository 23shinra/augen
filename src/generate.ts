import { track } from "./api";
import { frameImage } from "./imageOps";
import { LIMITS } from "./plans";
import type { Frame } from "./types";

const IMAGE_URL = "https://gen.pollinations.ai/image/";
const MODEL = "tongyi-mai/z-image-turbo";
const TRANSLATE_URL = "https://api.mymemory.translated.net/get";

const AREA = 1024 * 1024;
const MAX_WAIT = 2 * 60_000;
const REQUEST_TIMEOUT = 90_000;
/** Свой генератор может быть медленным: сервер сам ждёт до GENERATOR_TIMEOUT. */
const REMOTE_TIMEOUT = 15 * 60_000;
/** MyMemory принимает до 500 байт за запрос, кириллица занимает два байта. */
const TRANSLATE_CHUNK = 240;

export type GenerateErrorKind = "nokey" | "key" | "balance" | "busy" | "network" | "failed" | "credits" | "session" | "offline";

export class GenerateError extends Error {
  constructor(readonly kind: GenerateErrorKind) {
    super(kind);
  }
}

export type GenerateStatus = {
  done: number;
  total: number;
  /** Секунд до следующей попытки, если сервис попросил подождать. */
  wait: number;
};

type Options = {
  prompt: string;
  ratio: number;
  count: number;
  apiKey: string;
  /** Кадр рисует своя машина генерации: ключ не нужен, токены списывает сервер. */
  remote: boolean;
  /** Остаток токенов после кадра со своей машины. */
  onCredits: (credits: number) => void;
  signal: AbortSignal;
  onStatus: (status: GenerateStatus) => void;
};

function sleep(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const stop = () => {
      window.clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = window.setTimeout(() => {
      signal.removeEventListener("abort", stop);
      resolve();
    }, ms);
    signal.addEventListener("abort", stop, { once: true });
  });
}

async function request(url: string, signal: AbortSignal, init?: RequestInit, timeout = REQUEST_TIMEOUT) {
  try {
    return await fetch(url, {
      ...init,
      signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]),
    });
  } catch (error) {
    if (signal.aborted) throw error;
    throw new GenerateError("network");
  }
}

function splitText(text: string) {
  const parts: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).flatMap((item) => item.match(/.{1,200}/gu) ?? [])) {
    if (line && line.length + word.length + 1 > TRANSLATE_CHUNK) {
      parts.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) parts.push(line);
  return parts;
}

/** Модель надёжнее понимает английский. Если переводчик недоступен, уходит исходная фраза. */
async function toEnglish(text: string, signal: AbortSignal) {
  if (!/[а-яё]/i.test(text)) return text;
  try {
    return await translate(text, signal);
  } catch (error) {
    if (signal.aborted) throw error;
    return text;
  }
}

async function translate(text: string, signal: AbortSignal) {
  const parts = await Promise.all(
    splitText(text).map(async (part) => {
      const query = new URLSearchParams({ q: part, langpair: "ru|en" });
      const response = await request(`${TRANSLATE_URL}?${query}`, signal);
      const body = (await response.json().catch(() => null)) as {
        responseStatus?: number | string;
        responseData?: { translatedText?: string };
      } | null;
      const translated = body?.responseData?.translatedText;
      if (!response.ok || Number(body?.responseStatus) !== 200 || !translated) throw new Error("translate");
      return translated;
    }),
  );
  return parts.join(" ");
}

function dimensions(ratio: number) {
  const snap = (value: number) => Math.round(value / 16) * 16;
  return { width: snap(Math.sqrt(AREA * ratio)), height: snap(Math.sqrt(AREA / ratio)) };
}

type Send = () => Promise<Response>;

/** Pollinations: запрос прямо из браузера с ключом пользователя. */
function fromPollinations(prompt: string, ratio: number, apiKey: string, signal: AbortSignal): Send {
  const { width, height } = dimensions(ratio);
  const query = new URLSearchParams({
    width: String(width),
    height: String(height),
    seed: String(Math.floor(Math.random() * 2_147_483_647)),
    model: MODEL,
  });
  const url = `${IMAGE_URL}${encodeURIComponent(prompt)}?${query}`;
  return () => request(url, signal, { headers: { Authorization: `Bearer ${apiKey}` } });
}

/** Своя машина: запрос идёт на сервер сайта, а он передаёт его дальше. */
function fromGenerator(prompt: string, original: string, ratio: number, signal: AbortSignal): Send {
  const body = JSON.stringify({ prompt, original, ...dimensions(ratio) });
  return () => request("/api/generate", signal, { method: "POST", headers: { "Content-Type": "application/json" }, body }, REMOTE_TIMEOUT);
}

async function requestImage(
  send: Send,
  remote: boolean,
  ratio: number,
  signal: AbortSignal,
  onWait: (seconds: number) => void,
  onCredits: (credits: number) => void,
): Promise<Frame> {
  const deadline = Date.now() + MAX_WAIT;

  for (;;) {
    onWait(0);
    const response = await send();
    if (response.ok) {
      const blob = await response.blob().catch((error) => {
        if (signal.aborted) throw error;
        throw new GenerateError("network");
      });
      if (!blob.type.startsWith("image/")) throw new GenerateError("failed");
      const credits = response.headers.get("x-credits");
      if (remote && credits !== null) onCredits(Number(credits));
      const source = URL.createObjectURL(blob);
      try {
        return await frameImage(source, ratio, LIMITS.maxEdge);
      } finally {
        URL.revokeObjectURL(source);
      }
    }

    if (remote && response.status !== 429) {
      const { error } = (await response.json().catch(() => ({}))) as { error?: string };
      throw new GenerateError(error === "session" || error === "credits" || error === "offline" ? error : "failed");
    }
    if (response.status === 401 || response.status === 403) throw new GenerateError("key");
    if (response.status === 402) throw new GenerateError("balance");
    if (response.status !== 429 && response.status < 500) throw new GenerateError("failed");

    const hinted = Number(response.headers.get("retry-after"));
    const seconds = Number.isFinite(hinted) && hinted > 0 ? hinted + 1 : 10;
    if (Date.now() + seconds * 1000 > deadline) throw new GenerateError("busy");
    for (let left = seconds; left > 0; left -= 1) {
      onWait(left);
      await sleep(1000, signal);
    }
  }
}

/** Возвращает хотя бы один кадр или бросает ошибку. Каждая попытка попадает в журнал. */
export async function generateFrames(options: Options) {
  const started = Date.now();
  const detail = { prompt: options.prompt, count: options.count, ratio: Math.round(options.ratio * 100) / 100, page: window.location.pathname };
  try {
    const frames = await collectFrames(options);
    track("generate", { ...detail, ok: true, made: frames.length, ms: Date.now() - started });
    return frames;
  } catch (error) {
    const reason = options.signal.aborted ? "cancelled" : error instanceof GenerateError ? error.kind : "failed";
    track("generate", { ...detail, ok: false, reason, ms: Date.now() - started });
    throw error;
  }
}

/** Готовые варианты не теряются, если следующий не удался. */
async function collectFrames({ prompt, ratio, count, apiKey, remote, onCredits, signal, onStatus }: Options) {
  if (!remote && !apiKey) throw new GenerateError("nokey");
  const english = await toEnglish(prompt, signal);
  const frames: Frame[] = [];
  for (let index = 0; index < count; index += 1) {
    try {
      frames.push(
        await requestImage(
          remote ? fromGenerator(english, prompt, ratio, signal) : fromPollinations(english, ratio, apiKey, signal),
          remote,
          ratio,
          signal,
          (wait) => onStatus({ done: index, total: count, wait }),
          onCredits,
        ),
      );
    } catch (error) {
      if (signal.aborted || frames.length === 0) throw error;
      break;
    }
  }
  return frames;
}
