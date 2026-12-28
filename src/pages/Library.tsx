import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { Glide } from "../components/Motion";
import { Link, useNavigate } from "react-router-dom";
import { Footer, Top } from "../components/Chrome";
import { Dialog } from "../components/Dialog";
import { copy, formatDate, formatInt, selectedLabel } from "../i18n";
import { downloadBlob, fileStamp } from "../imageOps";
import { useApp } from "../store";
import { useSwipe } from "../touch";
import type { Work } from "../types";
import { makeZip } from "../zip";
import { eveningPhoto } from "../photos";
import "../styles/library.css";

function extension(blob: Blob) {
  if (blob.type === "image/png") return "png";
  if (blob.type === "image/webp") return "webp";
  return "jpg";
}

async function frameBlob(url: string) {
  const response = await fetch(url);
  if (!response.ok) throw new Error("frame");
  return response.blob();
}

/** Пропорция кадра для ряда. Крайние значения сдерживаем, чтобы ряд не ломался. */
function rowRatio(width: number, height: number) {
  const ratio = width / height;
  return Number.isFinite(ratio) && ratio > 0 ? Math.min(2.6, Math.max(0.5, ratio)) : 1;
}

const SKELETON = [1.5, 0.8, 1.5, 1, 0.67, 1.78, 1.5, 0.8];

export function Library() {
  const navigate = useNavigate();
  const { ready, settings, works, openWork, removeWorks } = useApp();
  const t = copy[settings.lang];
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | "generated" | "edited">("all");
  const [selected, setSelected] = useState<string[]>([]);
  const [open, setOpen] = useState<Work | null>(null);
  const [confirm, setConfirm] = useState(false);

  useEffect(() => {
    document.title = `${t.library} — Augen`;
  }, [t.library]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(null);
    };
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return works.filter((work) => {
      if (filter !== "all" && work.kind !== filter) return false;
      if (q && !work.prompt.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [filter, query, works]);

  function toggle(id: string) {
    setSelected((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  }

  async function download() {
    const chosen = works.filter((work) => selected.includes(work.id));
    if (chosen.length === 0) return;
    if (chosen.length === 1) {
      const blob = await frameBlob(chosen[0].url);
      downloadBlob(blob, `augen-${fileStamp()}.${extension(blob)}`);
      return;
    }
    const files = await Promise.all(
      chosen.map(async (work, index) => {
        const blob = await frameBlob(work.url);
        return {
          name: `augen-${index + 1}.${extension(blob)}`,
          data: new Uint8Array(await blob.arrayBuffer()),
        };
      }),
    );
    downloadBlob(new Blob([makeZip(files)]), `augen-${fileStamp()}.zip`);
  }

  const step = (by: number) => {
    const at = open ? shown.findIndex((work) => work.id === open.id) : -1;
    if (at >= 0) setOpen(shown[(at + by + shown.length) % shown.length]);
  };
  const swipe = useSwipe({ left: () => step(1), right: () => step(-1), down: () => setOpen(null) });

  return (
    <>
      <Top />
      <main id="content" className="page">
        <div className="lib-head">
          <h1>
            {t.library}
            {works.length > 0 ? <span className="lib-count">{formatInt(works.length, settings.lang)}</span> : null}
          </h1>
        </div>
        {works.length > 0 ? (
          <div className="lib-tools">
            <Glide className="seg">
              {(
                [
                  ["all", t.all],
                  ["generated", t.generated],
                  ["edited", t.edited],
                ] as const
              ).map(([id, label]) => (
                <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                  {label}
                </button>
              ))}
            </Glide>
            <div className="lib-search">
              <svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <circle cx="8.8" cy="8.8" r="5.3" />
                <path d="m12.8 12.8 4 4" />
              </svg>
              <input
                type="text"
                role="searchbox"
                value={query}
                placeholder={t.search}
                aria-label={t.search}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
          </div>
        ) : null}

        {!ready ? (
          <div className="lib-grid" aria-hidden>
            {SKELETON.map((ratio, index) => (
              <div key={index} className="card skel" style={{ "--r": ratio } as CSSProperties} />
            ))}
          </div>
        ) : works.length === 0 ? (
          <section className="lib-empty">
            <img {...eveningPhoto(window.innerWidth - 40, Math.min(620, window.innerHeight * 0.64))} alt="" />
            <div>
              <h2>{t.emptyLib}</h2>
              <Link to="/studio" className="btn large">
                {t.emptyAction}
              </Link>
            </div>
          </section>
        ) : shown.length === 0 ? (
          <p className="lib-none">{t.noResults}</p>
        ) : (
          <div className={selected.length > 0 ? "lib-grid selecting" : "lib-grid"}>
            {shown.map((work) => {
              const picked = selected.includes(work.id);
              return (
                <article
                  className={picked ? "card picked" : "card"}
                  key={work.id}
                  style={{ "--r": rowRatio(work.width, work.height) } as CSSProperties}
                >
                  <button type="button" className="shot" onClick={() => setOpen(work)}>
                    <img src={work.thumb || work.url} alt={work.prompt} />
                  </button>
                  <button
                    type="button"
                    className="check"
                    aria-pressed={picked}
                    aria-label={`${t.select}: ${work.prompt}`}
                    onClick={() => toggle(work.id)}
                  >
                    <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                      <path d="m2.8 7.4 2.8 2.8 5.6-6" />
                    </svg>
                  </button>
                  <div className="card-text">
                    <p title={work.prompt}>{work.prompt}</p>
                    <time dateTime={new Date(work.at).toISOString()}>{formatDate(work.at, settings.lang)}</time>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {selected.length > 0 ? (
          <div className="lib-bar" role="region" aria-label={selectedLabel(settings.lang, selected.length)}>
            <span aria-live="polite">{selectedLabel(settings.lang, selected.length)}</span>
            <button type="button" className="btn primary" onClick={() => void download()}>
              {t.download}
            </button>
            <button type="button" className="btn" onClick={() => setConfirm(true)}>
              {t.remove}
            </button>
            <button type="button" className="icon-btn" aria-label={t.clearSelection} title={t.clearSelection} onClick={() => setSelected([])}>
              <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                <path d="m4.5 4.5 9 9M13.5 4.5l-9 9" />
              </svg>
            </button>
          </div>
        ) : null}
      </main>
      <Footer />
      {open ? (
        <div
          className="viewer lib-viewer"
          role="dialog"
          aria-modal="true"
          aria-label={open.prompt}
          {...swipe}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(null);
          }}
        >
          <button type="button" className="viewer-close textbtn" onClick={() => setOpen(null)}>
            {t.close}
          </button>
          <img key={open.id} src={open.url} alt={open.prompt} />
          <div className="viewer-meta">
            <div>
              <h2>{open.prompt}</h2>
              <p>
                <span>{formatDate(open.at, settings.lang)}</span>
                <span>
                  {open.width} × {open.height}
                </span>
              </p>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                openWork(open);
                navigate("/studio");
              }}
            >
              {t.open}
            </button>
          </div>
        </div>
      ) : null}
      {confirm ? (
        <Dialog title={t.remove} closeLabel={t.close} onClose={() => setConfirm(false)}>
          <p>{t.confirmDelete}</p>
          <div className="dialog-actions">
            <button type="button" className="btn" onClick={() => setConfirm(false)}>
              {t.discard}
            </button>
            <button
              type="button"
              className="btn ink"
              onClick={() => {
                removeWorks(selected);
                setSelected([]);
                setConfirm(false);
              }}
            >
              {t.remove}
            </button>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}
