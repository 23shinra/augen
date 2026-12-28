import { useEffect, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { Glide, Range, Roll } from "../components/Motion";
import { Logo, Mark } from "../components/Logo";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Icon } from "../components/Icons";
import { SiteMenu, ThemeButton } from "../components/Chrome";
import { Compare } from "../components/Compare";
import { Dialog } from "../components/Dialog";
import { copy, formatInt, tokensLabel } from "../i18n";
import { LIMITS } from "../plans";
import {
  applyGrade,
  backgroundColor,
  cssFilter,
  downloadBlob,
  expandFrame,
  fileStamp,
  fileToFrame,
  gradeFromText,
  LimitError,
  maskHasInk,
  removeMasked,
  renderExport,
  replaceMasked,
  upscaleFrame,
} from "../imageOps";
import { GenerateError, generateFrames, type GenerateErrorKind, type GenerateStatus } from "../generate";
import { takePlate } from "../handoff";
import { runProgress } from "../progress";
import { ApiError } from "../api";
import { useApp } from "../store";
import { useKeyboardFit } from "../touch";
import { RATIO_PARTS, RATIOS, ratioValue, type Frame, type Kind, type Ratio, type Tool } from "../types";
import "../styles/studio.css";

const TOOLS: Tool[] = ["generate", "edit", "remove", "background", "expand", "upscale", "retouch"];
const SWATCHES = ["#e7e2da", "#f4f4f4", "#161616", "#8d8d8d", "#cbb89a"];
const MASK_TOOLS = new Set<Tool>(["edit", "remove", "background"]);

type Point = { x: number; y: number };
type ErrorKind = GenerateErrorKind | "file" | "size";
type Phase =
  | { type: "idle" }
  | { type: "loading"; progress: number }
  | { type: "generating"; status: GenerateStatus }
  | { type: "error"; kind: ErrorKind }
  | {
      type: "preview";
      before: string;
      after: string;
      commit: Frame;
      prompt: string;
      op: Tool;
      kind: Kind;
      note?: string;
    };

let handoffUsed = false;

const stroke = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
};

function RatioShape({ ratio }: { ratio: Ratio }) {
  const [w, h] = RATIO_PARTS[ratio];
  const k = 17 / Math.max(w, h);
  return (
    <svg width="20" height="20" {...stroke}>
      <rect
        className="ratio-shape"
        x={12 - (w * k) / 2}
        y={12 - (h * k) / 2}
        width={w * k}
        height={h * k}
        rx="2"
        style={{ x: `${12 - (w * k) / 2}px`, y: `${12 - (h * k) / 2}px`, width: `${w * k}px`, height: `${h * k}px` } as CSSProperties}
      />
    </svg>
  );
}

/** Сетка вариантов: широкие кадры в два столбца, вертикальные в ряд. */
function choiceGrid(frames: Frame[]) {
  const [{ width, height }] = frames;
  const n = frames.length;
  const wide = width > height;
  const cols = wide && n > 2 ? 2 : n;
  const narrow = wide && n === 2 ? 1 : 2;
  return {
    ["--rw" as string]: width,
    ["--rh" as string]: height,
    ["--cols" as string]: cols,
    ["--rows" as string]: Math.ceil(n / cols),
    ["--cols-s" as string]: narrow,
    ["--rows-s" as string]: Math.ceil(n / narrow),
  };
}

export function Studio() {
  const navigate = useNavigate();
  const location = useLocation();
  const app = useApp();
  const { ready, settings, apiKey, remote, setCredits, project, spend, setLang, setTitle, setRatio, selectVersion, addVersion } = app;
  // Генерация идёт долго: к её концу проект и баланс могли измениться.
  const latest = useRef(app);
  latest.current = app;
  const t = copy[settings.lang];
  const current = project.versions[project.index];

  const [tool, setTool] = useState<Tool>("generate");
  const [prompt, setPrompt] = useState("");
  const [count, setCount] = useState(1);
  const [phase, setPhase] = useState<Phase>({ type: "idle" });
  const [choices, setChoices] = useState<Frame[] | null>(null);
  const [pending, setPending] = useState("");
  const [menu, setMenu] = useState(false);
  const [over, setOver] = useState(false);
  const [hint, setHint] = useState(false);
  const [mode, setMode] = useState<"brush" | "lasso">("brush");
  const [brush, setBrush] = useState(64);
  const [lasso, setLasso] = useState<Point[]>([]);
  const [swatch, setSwatch] = useState(SWATCHES[0]);
  const [expandMode, setExpandMode] = useState<"all" | "x" | "y">("all");
  const [grow, setGrow] = useState(0.35);
  const [factor, setFactor] = useState<2 | 4>(2);
  const [grade, setGrade] = useState({ exposure: 0, contrast: 0, temperature: 0, smooth: 0 });
  const [exportOpen, setExportOpen] = useState(false);
  const [mime, setMime] = useState("image/jpeg");
  const [edge, setEdge] = useState(0);

  const maskRef = useRef<HTMLCanvasElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const cursorRef = useRef<HTMLDivElement>(null);
  const drawing = useRef(false);
  const studioRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLElement>(null);
  const freehand = useRef<Point[]>([]);
  const last = useRef<Point>({ x: 0, y: 0 });
  const runId = useRef(0);
  const alive = useRef(true);
  const abort = useRef<AbortController | null>(null);

  useEffect(() => {
    document.title = `${t.navSpace} — Augen`;
  }, [t.navSpace]);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      abort.current?.abort();
    };
  }, []);

  useEffect(() => {
    setCount((value) => Math.min(value, LIMITS.variants));
  }, []);

  useEffect(() => {
    if (!ready || handoffUsed) return;
    const state = location.state as { prompt?: string } | null;
    if (!state?.prompt) return;
    handoffUsed = true;
    const phrase = state.prompt;
    const plate = takePlate(phrase);
    setPrompt(phrase);
    if (plate && project.versions.length === 0) {
      void (async () => {
        try {
          await addVersion(plate, { prompt: phrase, kind: "generated", op: "generate" });
        } catch {
          setPhase({ type: "error", kind: "failed" });
        }
      })();
    }
    navigate("/studio", { replace: true, state: null });
  }, [addVersion, location.state, navigate, project.versions.length, ready]);

  useKeyboardFit(studioRef);

  // На узком экране инструменты листаются: выбранный всегда на виду
  useEffect(() => {
    const rail = railRef.current;
    const button = rail?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!rail || !button || rail.scrollWidth <= rail.clientWidth) return;
    rail.scrollTo({ left: button.offsetLeft - (rail.clientWidth - button.offsetWidth) / 2, behavior: "smooth" });
  }, [tool]);

  // Без кадра править нечего: остаётся только создание.
  useEffect(() => {
    if (!current) setTool("generate");
  }, [current]);

  useEffect(() => {
    setLasso([]);
  }, [current?.url]);

  useEffect(() => {
    if (phase.type !== "idle" || mode !== "brush" || !MASK_TOOLS.has(tool)) {
      if (cursorRef.current) cursorRef.current.style.display = "none";
    }
  }, [phase.type, mode, tool]);

  useEffect(() => {
    const image = imgRef.current;
    const mask = maskRef.current;
    if (!image || !mask) return;
    const fit = () => {
      const rect = image.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (mask.width !== width || mask.height !== height) {
        // Смена размера стирает холст: переносим отмеченную область на новый
        const kept = document.createElement("canvas");
        kept.width = mask.width;
        kept.height = mask.height;
        kept.getContext("2d")?.drawImage(mask, 0, 0);
        mask.width = width;
        mask.height = height;
        mask.getContext("2d")?.drawImage(kept, 0, 0, width, height);
        setLasso((points) => (points.length ? [] : points));
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(image);
    return () => observer.disconnect();
  }, [current?.url, tool, phase.type]);

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(false);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setMenu(false);
      if (exportOpen) setExportOpen(false);
      else if (phase.type === "preview") setPhase({ type: "idle" });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [exportOpen, phase.type]);

  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const file = event.clipboardData?.files?.[0];
      if (!file || !file.type.startsWith("image/")) return;
      event.preventDefault();
      void importFile(file);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  });

  function ctx2d() {
    const mask = maskRef.current;
    if (!mask) return null;
    const ctx = mask.getContext("2d");
    if (!ctx) return null;
    const rect = mask.getBoundingClientRect();
    const dpr = rect.width ? mask.width / rect.width : 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return ctx;
  }

  function clearMask() {
    const mask = maskRef.current;
    const ctx = mask?.getContext("2d");
    if (mask && ctx) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, mask.width, mask.height);
    }
    setLasso([]);
  }

  function rasterize(points: Point[]) {
    const ctx = ctx2d();
    if (!ctx || points.length < 3) return;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    points.slice(1).forEach((point) => ctx.lineTo(point.x, point.y));
    ctx.closePath();
    ctx.fill();
    setLasso([]);
    setHint(false);
  }

  function pointer(event: PointerEvent<HTMLCanvasElement>) {
    const rect = maskRef.current!.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  }

  function moveCursor(event: PointerEvent<HTMLCanvasElement>) {
    const cursor = cursorRef.current;
    if (!cursor) return;
    cursor.style.display = "block";
    cursor.style.left = `${event.clientX}px`;
    cursor.style.top = `${event.clientY}px`;
    cursor.style.width = `${brush}px`;
    cursor.style.height = `${brush}px`;
  }

  async function importFile(file: File) {
    try {
      const frame = await fileToFrame(file, Math.min(LIMITS.maxEdge, 3200));
      await addVersion(frame, {
        prompt: file.name.replace(/\.[^.]+$/, "") || t.uploaded,
        kind: "edited",
        op: "upload",
      });
      setChoices(null);
      setPhase({ type: "idle" });
    } catch {
      setPhase({ type: "error", kind: "file" });
    }
  }

  async function generate(text: string) {
    const phrase = text.trim();
    if (!phrase) {
      inputRef.current?.focus();
      return;
    }
    const variants = Math.min(count, LIMITS.variants);
    const price = 2 * variants;
    if (settings.credits < price) {
      setPhase({ type: "error", kind: "credits" });
      return;
    }
    const id = ++runId.current;
    setHint(false);
    setChoices(null);
    setPhase({ type: "generating", status: { done: 0, total: variants, wait: 0 } });
    abort.current?.abort();
    const controller = new AbortController();
    abort.current = controller;
    try {
      const frames = await generateFrames({
        prompt: phrase,
        ratio: ratioValue(project.ratio),
        count: variants,
        apiKey,
        remote,
        onCredits: setCredits,
        signal: controller.signal,
        onStatus: (status) => {
          if (runId.current === id) setPhase({ type: "generating", status });
        },
      });
      if (runId.current !== id || controller.signal.aborted) return;
      // За кадры со своей машины токены уже списал сервер
      if (!remote && !(await latest.current.spend(2 * frames.length, "generate"))) {
        setPhase({ type: "error", kind: "credits" });
        return;
      }
      if (frames.length === 1) {
        await latest.current.addVersion(frames[0], { prompt: phrase, kind: "generated", op: "generate" });
        setPhase({ type: "idle" });
      } else {
        setChoices(frames);
        setPending(phrase);
        setPhase({ type: "idle" });
      }
    } catch (error) {
      if (runId.current !== id || controller.signal.aborted) return;
      setPhase({ type: "error", kind: error instanceof GenerateError ? error.kind : error instanceof ApiError ? "network" : "failed" });
    }
  }

  function cancelGenerate() {
    runId.current += 1;
    abort.current?.abort();
    setPhase({ type: "idle" });
  }

  async function applyTool() {
    if (!current || busy) return;
    const price = tool === "upscale" ? 4 : 2;
    if (settings.credits < price) {
      setPhase({ type: "error", kind: "credits" });
      return;
    }
    let maskCopy: HTMLCanvasElement | null = null;
    if (MASK_TOOLS.has(tool)) {
      if (lasso.length >= 3) rasterize(lasso);
      const mask = maskRef.current;
      if (!mask || !maskHasInk(mask)) {
        setHint(true);
        if (phase.type === "error") setPhase({ type: "idle" });
        return;
      }
      maskCopy = document.createElement("canvas");
      maskCopy.width = mask.width;
      maskCopy.height = mask.height;
      maskCopy.getContext("2d")!.drawImage(mask, 0, 0);
    }
    const id = ++runId.current;
    setHint(false);
    setPhase({ type: "loading", progress: 0 });
    try {
      await runProgress(
        1100,
        (value) => {
          if (runId.current === id) setPhase({ type: "loading", progress: value });
        },
        () => alive.current && runId.current === id,
      );
      if (runId.current !== id) return;
      const phrase = prompt.trim() || t.tools[tool];
      let commit: Frame;
      let before = current.url;
      let after = current.url;
      let note: string | undefined;
      if (tool === "edit") {
        commit = await applyGrade(current.url, gradeFromText(prompt), maskCopy);
        after = commit.url;
      } else if (tool === "remove") {
        commit = await removeMasked(current.url, maskCopy!);
        after = commit.url;
      } else if (tool === "background") {
        commit = await replaceMasked(current.url, maskCopy!, backgroundColor(prompt, swatch));
        after = commit.url;
      } else if (tool === "expand") {
        commit = await expandFrame(current.url, expandMode, grow, LIMITS.maxEdge);
        after = commit.url;
      } else if (tool === "upscale") {
        const scaled = await upscaleFrame(current.url, factor, LIMITS.maxEdge);
        commit = scaled.frame;
        before = scaled.previewBefore;
        after = scaled.previewAfter;
        note = `${t.fragment} · ${current.width} × ${current.height} → ${commit.width} × ${commit.height}`;
      } else {
        commit = await applyGrade(current.url, { ...grade, saturate: 1 });
        after = commit.url;
      }
      if (!(await spend(price, tool))) {
        setPhase({ type: "error", kind: "credits" });
        return;
      }
      if (runId.current !== id) return;
      clearMask();
      setPhase({
        type: "preview",
        before,
        after,
        commit,
        prompt: phrase,
        op: tool,
        kind: "edited",
        note,
      });
    } catch (error) {
      if (runId.current !== id) return;
      setPhase({ type: "error", kind: error instanceof LimitError ? "size" : error instanceof ApiError ? "network" : "failed" });
    }
  }

  function run() {
    if (busy) return;
    if (tool === "generate") void generate(prompt);
    else void applyTool();
  }

  async function keep() {
    if (phase.type !== "preview") return;
    try {
      await addVersion(phase.commit, { prompt: phase.prompt, kind: phase.kind, op: phase.op });
      setPhase({ type: "idle" });
    } catch {
      setPhase({ type: "error", kind: "failed" });
    }
  }

  async function pick(frame: Frame) {
    await addVersion(frame, { prompt: pending, kind: "generated", op: "generate" });
    setChoices(null);
    setPending("");
  }

  const busy = phase.type === "loading" || phase.type === "generating";
  const reviewing = phase.type === "preview";
  const byTouch = window.matchMedia("(pointer: coarse), (max-width: 860px)").matches;
  const showPrompt = tool === "generate" || tool === "edit" || tool === "background";
  const placeholder = tool === "edit" ? t.promptEdit : tool === "background" ? t.promptBg : t.promptMain;
  const price = tool === "generate" ? 2 * Math.min(count, LIMITS.variants) : tool === "upscale" ? 4 : 2;
  const [baseW, baseH] = RATIO_PARTS[project.ratio];
  const skelW = phase.type === "generating" || !current ? baseW : current.width;
  const skelH = phase.type === "generating" || !current ? baseH : current.height;
  const native = current ? Math.max(current.width, current.height) : 0;
  const allowed = Math.min(native, LIMITS.maxEdge);
  const half = Math.round(allowed / 2);
  const live = tool === "retouch" && phase.type === "idle" && current ? cssFilter({ ...grade, saturate: 1 }) : undefined;

  const errorCopy =
    phase.type === "error"
      ? phase.kind === "credits"
        ? { text: t.errCredits, act: t.toPlans }
        : phase.kind === "file"
          ? { text: t.errFile, act: t.anotherFile }
          : phase.kind === "size"
            ? { text: t.errSize, act: t.close }
            : phase.kind === "nokey"
              ? { text: t.errNoKey, act: t.connect }
              : phase.kind === "session"
              ? { text: t.errSession, act: t.signIn }
              : phase.kind === "offline"
              ? { text: t.errOffline, act: t.retry }
              : phase.kind === "key"
              ? { text: t.errKey, act: t.toKey }
              : phase.kind === "balance"
                ? { text: t.errBalance, act: t.toKey }
                : phase.kind === "busy"
                  ? { text: t.errBusy, act: t.retry }
                  : phase.kind === "network"
                    ? { text: t.errNetwork, act: t.retry }
                    : { text: t.errFailed, act: t.retry }
      : null;
  const statusCopy =
    phase.type === "generating"
      ? `${phase.status.wait > 0 ? `${t.waiting}: ${phase.status.wait}` : t.drawing}${
          phase.status.total > 1 ? ` · ${phase.status.done + 1} / ${phase.status.total}` : ""
        }`
      : "";

  return (
    <div ref={studioRef} className={`studio${tool === "generate" ? "" : " panel"}${reviewing ? " reviewing" : ""}`}>
      <header className="studio-top">
        <Link to="/" className="word" aria-label="Augen">
          <Logo />
        </Link>
        <h1>
          <input
            className="bare"
            aria-label={t.projectName}
            value={project.title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </h1>
        <div className="grow">
          <Link to="/account" className="credit-link" aria-label={tokensLabel(settings.lang, settings.credits)}>
            <span className="credit-full">
              <Roll text={tokensLabel(settings.lang, settings.credits)} order={settings.credits} />
            </span>
            <span className="credit-short">
              <Roll text={formatInt(settings.credits, settings.lang)} order={settings.credits} />
            </span>
          </Link>
          <div className="lang-mini">
            <button type="button" aria-pressed={settings.lang === "ru"} onClick={() => setLang("ru")}>
              RU
            </button>
            <button type="button" aria-pressed={settings.lang === "en"} onClick={() => setLang("en")}>
              EN
            </button>
          </div>
          <ThemeButton />
          <button
            type="button"
            className="btn"
            disabled={!current}
            onClick={() => {
              setEdge(allowed);
              setExportOpen(true);
            }}
          >
            {t.export}
          </button>
          <SiteMenu />
        </div>
      </header>

      <Glide as="nav" box={railRef} className="rail" aria-label={t.navSpace}>
        {TOOLS.map((item) => (
          <button
            key={item}
            type="button"
            className="iconbtn"
            aria-pressed={tool === item}
            disabled={item !== "generate" && !current}
            onClick={() => {
              setTool(item);
              setHint(false);
            }}
          >
            <Icon name={item} />
            <span>{t.tools[item]}</span>
          </button>
        ))}
      </Glide>

      <div
        className={over ? "canvas over" : "canvas"}
        onDragOver={(event) => {
          event.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(event) => {
          event.preventDefault();
          setOver(false);
          const file = event.dataTransfer.files?.[0];
          if (file) void importFile(file);
        }}
      >
        {phase.type === "loading" ? (
          <div className="fit skeleton" style={{ ["--rw" as string]: skelW, ["--rh" as string]: skelH }}>
            <div className="meter" style={{ width: `${phase.progress}%` }} />
            <span className="num">{phase.progress}%</span>
          </div>
        ) : null}

        {phase.type === "generating" ? (
          <div className="fit skeleton" style={{ ["--rw" as string]: skelW, ["--rh" as string]: skelH }}>
            <div className="meter pulse" />
            <Mark className="skeleton-eye" />
            <span className="num">
              <Roll text={statusCopy} />
            </span>
            <button type="button" className="textbtn skeleton-cancel" onClick={cancelGenerate}>
              {t.cancel}
            </button>
          </div>
        ) : null}

        {phase.type === "error" && errorCopy ? (
          <div className="notice">
            <p>{errorCopy.text}</p>
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (phase.kind === "session" || phase.kind === "credits" || phase.kind === "nokey" || phase.kind === "key" || phase.kind === "balance") navigate("/account");
                else if (phase.kind === "size") setPhase({ type: "idle" });
                else if (phase.kind === "file") fileRef.current?.click();
                else run();
              }}
            >
              {errorCopy.act}
            </button>
          </div>
        ) : null}

        {phase.type === "idle" && choices ? (
          <div className="choices" style={choiceGrid(choices)}>
            <p>{t.chooseOne}</p>
            <div className="choices-row">
              {choices.map((frame, index) => (
                <button type="button" key={frame.url} style={{ ["--i" as string]: index }} onClick={() => void pick(frame)}>
                  <img src={frame.url} alt={pending} />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {phase.type === "preview" ? (
          <div
            className="fit"
            style={{
              ["--rw" as string]: phase.op === "upscale" ? 1 : phase.commit.width,
              ["--rh" as string]: phase.op === "upscale" ? 1 : phase.commit.height,
            }}
          >
            <Compare before={phase.before} after={phase.after} alt={phase.prompt} beforeLabel={t.before} afterLabel={t.after} />
          </div>
        ) : null}

        {!busy && phase.type !== "error" && phase.type !== "preview" && !choices && current ? (
          <div className="frame">
            <img
              ref={imgRef}
              className="stage-img"
              src={current.url}
              alt={current.prompt}
              style={live ? { filter: live } : undefined}
            />
            {live && grade.smooth > 0 ? (
              <img
                className="stage-img"
                alt=""
                src={current.url}
                style={{
                  position: "absolute",
                  inset: 0,
                  width: "100%",
                  height: "100%",
                  filter: `${live} blur(12px)`,
                  opacity: grade.smooth,
                  pointerEvents: "none",
                }}
              />
            ) : null}
            {MASK_TOOLS.has(tool) ? (
              <>
                <canvas
                  ref={maskRef}
                  className={mode === "lasso" ? "mask lasso" : "mask brush"}
                  onPointerDown={(event) => {
                    if (mode === "lasso") {
                      const point = pointer(event);
                      if (event.pointerType !== "mouse") {
                        event.currentTarget.setPointerCapture(event.pointerId);
                        drawing.current = true;
                        freehand.current = [point];
                      }
                      setLasso((points) => {
                        if (points.length >= 3) {
                          const first = points[0];
                          const dx = first.x - point.x;
                          const dy = first.y - point.y;
                          if (dx * dx + dy * dy < 196) {
                            rasterize(points);
                            return [];
                          }
                        }
                        return [...points, point];
                      });
                      return;
                    }
                    event.currentTarget.setPointerCapture(event.pointerId);
                    drawing.current = true;
                    const point = pointer(event);
                    last.current = point;
                    const ctx = ctx2d();
                    if (!ctx) return;
                    ctx.fillStyle = "#fff";
                    ctx.beginPath();
                    ctx.arc(point.x, point.y, brush / 2, 0, Math.PI * 2);
                    ctx.fill();
                    setHint(false);
                  }}
                  onPointerMove={(event) => {
                    if (mode === "brush") moveCursor(event);
                    // Пальцем и пером область обводят одним движением
                    if (mode === "lasso" && drawing.current) {
                      const point = pointer(event);
                      const from = freehand.current[freehand.current.length - 1];
                      if (Math.hypot(point.x - from.x, point.y - from.y) < 5) return;
                      freehand.current.push(point);
                      setLasso([...freehand.current]);
                      return;
                    }
                    if (!drawing.current || mode !== "brush") return;
                    const point = pointer(event);
                    const ctx = ctx2d();
                    if (!ctx) return;
                    ctx.strokeStyle = "#fff";
                    ctx.lineWidth = brush;
                    ctx.lineCap = "round";
                    ctx.lineJoin = "round";
                    ctx.beginPath();
                    ctx.moveTo(last.current.x, last.current.y);
                    ctx.lineTo(point.x, point.y);
                    ctx.stroke();
                    last.current = point;
                  }}
                  onPointerUp={() => {
                    drawing.current = false;
                    if (mode === "lasso" && freehand.current.length > 3) rasterize(freehand.current);
                    freehand.current = [];
                    if (cursorRef.current) cursorRef.current.style.display = "none";
                  }}
                  onPointerCancel={() => {
                    drawing.current = false;
                    freehand.current = [];
                  }}
                  onPointerLeave={() => {
                    drawing.current = false;
                    if (cursorRef.current) cursorRef.current.style.display = "none";
                  }}
                  onDoubleClick={() => {
                    if (lasso.length >= 3) rasterize(lasso);
                  }}
                />
                <svg className="lasso-svg" viewBox={`0 0 ${maskRef.current?.clientWidth || 100} ${maskRef.current?.clientHeight || 100}`}>
                  {lasso.length > 0 ? (
                    <polyline
                      points={lasso.map((point) => `${point.x},${point.y}`).join(" ")}
                      fill="none"
                      stroke="#fff"
                      strokeWidth="1.5"
                    />
                  ) : null}
                </svg>
              </>
            ) : null}
          </div>
        ) : null}

        {!busy && phase.type !== "error" && phase.type !== "preview" && !choices && !current ? (
          <div className="empty">
            <button type="button" className="empty-file" onClick={() => fileRef.current?.click()}>
              <span className="empty-icon">
                <svg width="26" height="26" {...stroke}>
                  <path d="M12 15.5V4.5M7.5 8.5 12 4l4.5 4.5M4.5 15v2.5a2.5 2.5 0 0 0 2.5 2.5h10a2.5 2.5 0 0 0 2.5-2.5V15" />
                </svg>
              </span>
              {over ? t.dropNow : byTouch ? t.dropTouch : t.drop}
            </button>
            <p>{t.dropOr}</p>
            <div className="empty-examples">
              {t.examples.map((example, index) => (
                <button
                  type="button"
                  key={example}
                  style={{ ["--i" as string]: index }}
                  onClick={() => {
                    setPrompt(example);
                    void generate(example);
                  }}
                >
                  {example}
                </button>
              ))}
            </div>
          </div>
        ) : null}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (file) void importFile(file);
          }}
        />
        <p className="sr" aria-live="polite">
          {phase.type === "loading" ? `${phase.progress}%` : errorCopy?.text || (busy ? t.drawing : "")}
        </p>
      </div>

      <div ref={cursorRef} className="brush-cursor" />

      <div className="strip">
        {current && !busy ? (
          <div className="status">
            <span>
              {current.width} × {current.height}
            </span>
            <span>
              {project.index + 1} / {project.versions.length}
            </span>
            {phase.type === "preview" && phase.note ? <span>{phase.note}</span> : null}
          </div>
        ) : null}
        {project.versions.length > 0 ? (
          <Glide key={project.id} className="versions" role="group" aria-label={t.history}>
            {project.versions.map((version, index) => (
              <button
                type="button"
                key={version.id}
                aria-current={index === project.index}
                aria-label={`${index + 1}`}
                onClick={() => {
                  selectVersion(index);
                  setChoices(null);
                  setPhase({ type: "idle" });
                  clearMask();
                }}
              >
                <img src={version.thumb || version.url} alt="" />
              </button>
            ))}
          </Glide>
        ) : null}
      </div>

      {tool !== "generate" ? (
        <aside className="inspector">
          <header>
            <h2 key={tool}>{t.tools[tool]}</h2>
            <span className="inspector-cost">{tokensLabel(settings.lang, price)}</span>
            <button type="button" className="textbtn" onClick={() => setTool("generate")}>
              {t.close}
            </button>
          </header>
          <div className="inspector-body" key={tool}>
            {MASK_TOOLS.has(tool) ? (
              <>
                <Glide className="seg">
                  <button type="button" aria-pressed={mode === "brush"} onClick={() => setMode("brush")}>
                    {t.brush}
                  </button>
                  <button type="button" aria-pressed={mode === "lasso"} onClick={() => setMode("lasso")}>
                    {t.lasso}
                  </button>
                </Glide>
                {mode === "brush" ? (
                  <label className="slider">
                    <span>{t.brushSize}</span>
                    <span>{brush}</span>
                    <Range min={16} max={160} value={brush} onChange={(event) => setBrush(Number(event.target.value))} />
                  </label>
                ) : (
                  <button type="button" className="textbtn" onClick={() => rasterize(lasso)}>
                    {t.closePath}
                  </button>
                )}
                <button type="button" className="textbtn" onClick={clearMask}>
                  {t.resetMask}
                </button>
              </>
            ) : null}

            {tool === "background" ? (
              <div>
                <div className="field-label">{t.swatch}</div>
                <div className="swatches" style={{ marginTop: 8 }}>
                  {SWATCHES.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={color}
                      aria-pressed={swatch === color}
                      style={{ background: color }}
                      onClick={() => setSwatch(color)}
                    />
                  ))}
                </div>
              </div>
            ) : null}

            {tool === "expand" ? (
              <>
                <Glide className="seg">
                  <button type="button" aria-pressed={expandMode === "all"} onClick={() => setExpandMode("all")}>
                    {t.expandAll}
                  </button>
                  <button type="button" aria-pressed={expandMode === "x"} onClick={() => setExpandMode("x")}>
                    {t.expandX}
                  </button>
                  <button type="button" aria-pressed={expandMode === "y"} onClick={() => setExpandMode("y")}>
                    {t.expandY}
                  </button>
                </Glide>
                <label className="slider">
                  <span>{t.expandAmount}</span>
                  <span>{Math.round(grow * 100)}%</span>
                  <Range
                    min={15}
                    max={60}
                    value={Math.round(grow * 100)}
                    onChange={(event) => setGrow(Number(event.target.value) / 100)}
                  />
                </label>
              </>
            ) : null}

            {tool === "upscale" ? (
              <Glide className="seg">
                <button type="button" aria-pressed={factor === 2} onClick={() => setFactor(2)}>
                  2×
                </button>
                <button type="button" aria-pressed={factor === 4} onClick={() => setFactor(4)}>
                  4×
                </button>
              </Glide>
            ) : null}

            {tool === "retouch" ? (
              <>
                {(
                  [
                    ["exposure", t.exposure, -40, 40],
                    ["contrast", t.contrast, -30, 40],
                    ["temperature", t.temperature, -80, 80],
                    ["smooth", t.smooth, 0, 60],
                  ] as const
                ).map(([key, label, min, max]) => (
                  <label className="slider" key={key}>
                    <span>{label}</span>
                    <span>
                      {Math.round(grade[key] * 100) > 0 && key !== "smooth" ? "+" : ""}
                      {Math.round(grade[key] * 100)}
                    </span>
                    <Range
                      min={min}
                      max={max}
                      value={Math.round(grade[key] * (key === "smooth" ? 100 : 100))}
                      onChange={(event) =>
                        setGrade((currentGrade) => ({ ...currentGrade, [key]: Number(event.target.value) / 100 }))
                      }
                    />
                  </label>
                ))}
              </>
            ) : null}
          </div>
        </aside>
      ) : null}

      <form
        className="promptbar"
        onSubmit={(event) => {
          event.preventDefault();
          if (reviewing) void keep();
          else run();
        }}
      >
        {reviewing ? (
          <p className="bar-note">{phase.type === "preview" ? phase.prompt : ""}</p>
        ) : hint ? (
          <p className="bar-warn" role="alert">{t.markArea}</p>
        ) : showPrompt ? (
          <input
            ref={inputRef}
            value={prompt}
            maxLength={400}
            placeholder={placeholder}
            aria-label={placeholder}
            onChange={(event) => setPrompt(event.target.value)}
          />
        ) : (
          <p className="bar-note">{current?.prompt}</p>
        )}
        <div className="prompt-controls">
          {!reviewing && tool === "generate" ? (
            <>
              <div className="menu-wrap" onPointerDown={(event) => event.stopPropagation()}>
                <button type="button" className="quiet" aria-expanded={menu} aria-label={t.ratioLabel} onClick={() => setMenu((value) => !value)}>
                  <RatioShape ratio={project.ratio} />
                  <Roll text={project.ratio} order={ratioValue(project.ratio)} />
                  <svg className="chevron" width="14" height="14" {...stroke}>
                    <path d="M6 14.5 12 8.5l6 6" />
                  </svg>
                </button>
                <Glide className="menu" data-open={menu || undefined} inert={!menu} role="group" aria-label={t.ratioLabel}>
                    {RATIOS.map((ratio, index) => (
                      <button
                        type="button"
                        key={ratio}
                        style={{ ["--i" as string]: RATIOS.length - index }}
                        aria-pressed={project.ratio === ratio}
                        onClick={() => {
                          setRatio(ratio);
                          setMenu(false);
                        }}
                      >
                        <RatioShape ratio={ratio} />
                        {ratio}
                      </button>
                    ))}
                </Glide>
              </div>
              <div className="stepper">
                <svg key={count} className="stack-icon" width="20" height="20" {...stroke}>
                  <rect x="3.5" y="7.5" width="13" height="13" rx="2.5" />
                  <path d="M7.5 3.5H18a2.5 2.5 0 0 1 2.5 2.5v10.5" />
                </svg>
                <button type="button" className="quiet" aria-label={t.less} disabled={count <= 1} onClick={() => setCount((value) => Math.max(1, value - 1))}>
                  <svg width="16" height="16" {...stroke}>
                    <path d="M6 12h12" />
                  </svg>
                </button>
                <Roll text={String(Math.min(count, LIMITS.variants))} order={count} />
                <button
                  type="button"
                  className="quiet"
                  aria-label={count >= LIMITS.variants ? t.moreLocked : t.more}
                  title={count >= LIMITS.variants ? t.moreLocked : t.more}
                  disabled={count >= LIMITS.variants}
                  onClick={() => setCount((value) => Math.min(LIMITS.variants, value + 1))}
                >
                  <svg width="16" height="16" {...stroke}>
                    <path d="M6 12h12M12 6v12" />
                  </svg>
                </button>
              </div>
            </>
          ) : null}
          {!reviewing ? <span className="cost">
              <Roll text={tokensLabel(settings.lang, price)} order={price} />
            </span> : null}
          {reviewing ? (
            <>
              <button type="button" className="btn" onClick={() => setPhase({ type: "idle" })}>
                {t.discard}
              </button>
              <button type="submit" className="btn primary">
                {t.keep}
              </button>
            </>
          ) : (
            <button type="submit" className={busy ? "btn primary working" : "btn primary"} disabled={busy || (tool !== "generate" && !current)}>
              <Roll text={t.acts[tool]} />
            </button>
          )}
        </div>
      </form>

      {exportOpen && current ? (
        <Dialog title={t.exportTitle} closeLabel={t.close} onClose={() => setExportOpen(false)}>
          <div className="field-label">{t.format}</div>
          <Glide className="seg">
            {[
              ["image/jpeg", "JPG"],
              ["image/png", "PNG"],
              ["image/webp", "WebP"],
            ].map(([value, label]) => (
              <button key={value} type="button" aria-pressed={mime === value} onClick={() => setMime(value)}>
                {label}
              </button>
            ))}
          </Glide>
          <div className="field-label">{t.exportSize}</div>
          <Glide className="seg">
            <button type="button" aria-pressed={edge === allowed} onClick={() => setEdge(allowed)}>
              {t.inFrame} {allowed}
            </button>
            {half >= 800 ? (
              <button type="button" aria-pressed={edge === half} onClick={() => setEdge(half)}>
                {t.smaller} {half}
              </button>
            ) : null}
          </Glide>
          {LIMITS.watermark ? <p className="meta">{t.watermarkNote}</p> : null}
          {LIMITS.maxEdge < native ? (
            <p className="meta">
              {t.edgeLimit}: {LIMITS.maxEdge} px
            </p>
          ) : null}
          <div className="dialog-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                void (async () => {
                  try {
                    const blob = await renderExport(current.url, {
                      mime,
                      edge: edge || allowed,
                      watermark: LIMITS.watermark,
                    });
                    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
                    downloadBlob(blob, `augen-${fileStamp()}.${ext}`);
                    setExportOpen(false);
                  } catch {
                    setExportOpen(false);
                    setPhase({ type: "error", kind: "failed" });
                  }
                })();
              }}
            >
              {t.download}
            </button>
          </div>
        </Dialog>
      ) : null}
    </div>
  );
}
