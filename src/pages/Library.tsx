import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Footer, Top } from "../components/Chrome";
import { Dialog } from "../components/Dialog";
import { copy, formatDate, selectedLabel } from "../i18n";
import { downloadBlob, fileStamp } from "../imageOps";
import { useApp } from "../store";
import type { Work } from "../types";
import { makeZip } from "../zip";

function extension(url: string) {
  if (url.startsWith("data:image/png")) return "png";
  if (url.startsWith("data:image/webp")) return "webp";
  return "jpg";
}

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
      const response = await fetch(chosen[0].url);
      downloadBlob(await response.blob(), `augen-${fileStamp()}.${extension(chosen[0].url)}`);
      return;
    }
    const files = await Promise.all(
      chosen.map(async (work, index) => {
        const response = await fetch(work.url);
        return {
          name: `augen-${index + 1}.${extension(work.url)}`,
          data: new Uint8Array(await response.arrayBuffer()),
        };
      }),
    );
    downloadBlob(new Blob([makeZip(files)]), `augen-${fileStamp()}.zip`);
  }

  return (
    <>
      <Top />
      <main id="content" className="page">
        <div className="lib-head">
          <h1>{t.library}</h1>
          <input
            type="text"
            role="searchbox"
            value={query}
            placeholder={t.search}
            aria-label={t.search}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <div className="lib-tools">
          <div className="seg" role="tablist">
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
          </div>
          {selected.length > 0 ? (
            <div className="lib-actions">
              <span className="meta">{selectedLabel(settings.lang, selected.length)}</span>
              <button type="button" className="btn" onClick={() => void download()}>
                {t.download}
              </button>
              <button type="button" className="btn" onClick={() => setConfirm(true)}>
                {t.remove}
              </button>
            </div>
          ) : null}
        </div>

        {!ready ? (
          <div className="skel-grid">
            {Array.from({ length: 8 }, (_, index) => (
              <div key={index} className="skel" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="empty-block">
            <p>{works.length === 0 ? t.emptyLib : t.noResults}</p>
            {works.length === 0 ? (
              <Link to="/studio" className="link">
                {t.emptyAction}
              </Link>
            ) : null}
          </div>
        ) : (
          <div className={selected.length > 0 ? "lib-grid selecting" : "lib-grid"}>
            {shown.map((work) => (
              <div className="card" key={work.id}>
                <button
                  type="button"
                  className="check"
                  aria-pressed={selected.includes(work.id)}
                  aria-label={t.select}
                  onClick={() => toggle(work.id)}
                />
                <button type="button" className="shot" onClick={() => setOpen(work)}>
                  <img src={work.thumb || work.url} alt={work.prompt} />
                </button>
              </div>
            ))}
          </div>
        )}
      </main>
      <Footer />
      {open ? (
        <div
          className="viewer"
          role="dialog"
          aria-modal="true"
          aria-label={open.prompt}
          onClick={(event) => {
            if (event.target === event.currentTarget) setOpen(null);
          }}
        >
          <button type="button" className="viewer-close textbtn" onClick={() => setOpen(null)}>
            {t.close}
          </button>
          <img src={open.url} alt={open.prompt} />
          <div className="viewer-meta">
            <strong>{open.prompt}</strong>
            <span>{formatDate(open.at, settings.lang)}</span>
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
