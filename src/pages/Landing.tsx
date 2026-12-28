import { Fragment, useEffect, useRef, useState } from "react";
import { Mark } from "../components/Logo";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { LivingPhoto } from "../components/LivingPhoto";
import { Compare } from "../components/Compare";
import { EnterLink, Footer, Top } from "../components/Chrome";
import { copy, formatInt, tokensLabel, type Copy } from "../i18n";
import { capabilityMedia, gallery, galleryRows } from "../media";
import { PACKS, TOKEN_PRICE } from "../plans";
import { GenerateError, generateFrames } from "../generate";
import { offerPlate } from "../handoff";
import { useScrollMotion, useTypedPlaceholder } from "../motion";
import { useApp } from "../store";
import type { PackId } from "../types";
import { eveningPhoto, heroPhoto, photo, preloadLater, preview, rowPhoto, wholePhoto } from "../photos";
import { useSwipe } from "../touch";
import "../styles/landing.css";

function packRows(t: Copy) {
  return [
    [t.fCredit, t.onBalance],
    [t.fSpend, t.onUse],
    [t.fPay, t.oneTime],
  ];
}

/** Кадр первого экрана и фраза, которая ему соответствует. */
const HERO_PHOTO = heroPhoto();
const HERO_EXAMPLE = 2;

/** Порядок появления соседних элементов. */
const order = (index: number) => ({ ["--i" as string]: index });

/* Размер блока сравнения из landing.css: .cap-stage */
const stagePhoto = (src: string) =>
  window.innerWidth <= 860
    ? photo(src, window.innerWidth, window.innerWidth * 0.92)
    : photo(src, Math.min(1520, window.innerWidth), Math.min(780, window.innerWidth * 0.52));

/* Лента без общего широкого слоя: каждое фото едет само по одному и тому же пути,
   а сдвиг по времени ставит его на своё место. Всё в долях высоты ряда. */
const SHOT_GAP = 0.045;
type Shots = (typeof galleryRows)[number];
const rowLength = (row: Shots) => row.reduce((sum, item) => sum + item.ratio + SHOT_GAP, 0);
const widest = (row: Shots) => Math.max(...row.map((item) => item.ratio)) + SHOT_GAP;

function rowSpan(row: Shots) {
  return {
    ["--from" as string]: rowLength(row) - widest(row),
    ["--to" as string]: -widest(row),
    ["--time" as string]: `${(rowLength(row) * 7).toFixed(1)}s`,
  };
}

function ride(row: Shots, index: number, back: boolean) {
  const passed = (rowLength(row.slice(0, index)) + widest(row)) / rowLength(row);
  const phase = (back ? passed : 1 - passed + 1) % 1;
  return {
    ["--ratio" as string]: row[index].ratio,
    animationDelay: `${(-phase * rowLength(row) * 7).toFixed(2)}s`,
  };
}

export function Landing() {
  const { settings, apiKey, remote, setCredits, buyPack, user } = useApp();
  const navigate = useNavigate();
  const t = copy[settings.lang];
  const location = useLocation();
  const [prompt, setPrompt] = useState("");
  const [shown, setShown] = useState(HERO_PHOTO);
  const [previous, setPrevious] = useState("");
  const [caption, setCaption] = useState(t.examples[HERO_EXAMPLE]);
  const [armed, setArmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const [needKey, setNeedKey] = useState(false);
  const [needUser, setNeedUser] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const [cap, setCap] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);
  const mainRef = useRef<HTMLElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  useScrollMotion(mainRef);
  useTypedPlaceholder(fieldRef, t.examples, t.promptPlaceholder);

  useEffect(() => {
    document.title = "Augen";
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    if (!armed) setCaption(t.examples[HERO_EXAMPLE]);
  }, [armed, settings.lang, t.examples]);

  useEffect(() => {
    if (location.hash !== "#pricing") return;
    document.getElementById("pricing")?.scrollIntoView();
  }, [location.hash]);

  useEffect(() => {
    if (viewer === null) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setViewer(null);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [viewer]);

  /** Гость сначала входит и выбирает пакет уже в аккаунте. */
  function buy(id: PackId) {
    if (!user) navigate("/login", { state: { next: "/account#tokens" } });
    else void buyPack(id).catch(() => undefined).then(() => navigate("/account"));
  }

  async function assemble(text: string) {
    const phrase = text.trim();
    if (!phrase || loading) return;
    const controller = new AbortController();
    abort.current = controller;
    setLoading(true);
    setNote(t.drawing);
    setNeedKey(false);
    setNeedUser(false);
    try {
      const [frame] = await generateFrames({
        prompt: phrase,
        ratio: 3 / 2,
        count: 1,
        apiKey,
        remote,
        onCredits: setCredits,
        signal: controller.signal,
        onStatus: ({ wait }) => setNote(wait > 0 ? `${t.waiting}: ${wait}` : t.drawing),
      });
      setPrevious(shown);
      setShown(frame.url);
      setCaption(phrase);
      setArmed(true);
      setNote("");
      offerPlate(phrase, frame);
    } catch (error) {
      if (controller.signal.aborted) return;
      const kind = error instanceof GenerateError ? error.kind : "failed";
      setNeedKey(kind === "nokey" || kind === "key" || kind === "balance");
      setNeedUser(kind === "session" || kind === "credits");
      setNote(
        { nokey: t.errNoKey, key: t.errKey, balance: t.errBalance, busy: t.errBusy, network: t.errNetwork, failed: t.errFailed, credits: t.errCredits, session: t.errSession, offline: t.errOffline }[kind],
      );
    } finally {
      setLoading(false);
    }
  }

  const handoff = armed || prompt.trim() ? { prompt: prompt.trim() || caption } : undefined;
  // Остальные пары сравнения и соседние фото в просмотре — заранее, чтобы открывались сразу
  useEffect(() => preloadLater(capabilityMedia.slice(1).flatMap((item) => [stagePhoto(item.before), stagePhoto(item.after)])), []);
  useEffect(() => {
    if (viewer === null) return;
    for (const by of [1, -1]) new Image().src = wholePhoto(gallery[(viewer + by + gallery.length) % gallery.length].src);
  }, [viewer]);
  const step = (by: number) => setViewer((index) => (index === null ? null : (index + by + gallery.length) % gallery.length));
  const swipe = useSwipe({ left: () => step(1), right: () => step(-1), down: () => setViewer(null) });
  const active = capabilityMedia[cap];
  const activeCopy = t.caps[cap];

  return (
    <>
      <Top over />
      <main id="content" ref={mainRef}>
        <section className={armed ? "hero" : "hero calm"}>
          <div className="hero-photo">
            {previous ? <img src={previous} alt="" /> : null}
            <img key={shown} className={previous ? "fadein" : undefined} src={shown} alt={caption} />
            {armed ? null : <LivingPhoto src={HERO_PHOTO} busy={loading} />}
          </div>
          {loading ? <div className="meter pulse" /> : null}
          <div className="wrap hero-body">
            <h1 aria-label="Augen">
              {[..."Augen"].map((letter, index) => (
                <span key={letter} aria-hidden style={order(index)}>
                  {index === 0 ? <Mark /> : letter}
                </span>
              ))}
            </h1>
            <div className="hero-foot">
              <div className="hero-lead">
                <p>{t.promise}</p>
                <EnterLink state={handoff} className="btn large" />
              </div>
              <div className="hero-ask">
                <form
                  className="hero-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void assemble(prompt);
                  }}
                >
                  <input
                    ref={fieldRef}
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    placeholder={t.promptPlaceholder}
                    aria-label={t.promptPlaceholder}
                    maxLength={280}
                  />
                  <button type="submit" className="btn" disabled={loading}>
                    {t.assemble}
                  </button>
                </form>
                <div className="hero-examples">
                  {t.examples.map((example) => (
                    <button
                      type="button"
                      key={example}
                      disabled={loading}
                      onClick={() => {
                        setPrompt(example);
                        void assemble(example);
                      }}
                    >
                      {example}
                    </button>
                  ))}
                </div>
                <p className="hero-caption" aria-live="polite">
                  {note || caption}
                  {needUser ? (
                    <>
                      {" "}
                      {user ? (
                        <Link to="/account#tokens">{t.toPlans}</Link>
                      ) : (
                        <Link to="/login" state={{ next: "/studio", state: handoff }}>
                          {t.signIn}
                        </Link>
                      )}
                    </>
                  ) : null}
                  {needKey ? (
                    <>
                      {" "}
                      <Link to="/account">{t.toKey}</Link>
                    </>
                  ) : null}
                </p>
              </div>
            </div>
          </div>
        </section>

        <div className="land-flow">
          <section className="wrap land-section" aria-labelledby="caps-title">
            <h2 id="caps-title" data-reveal="">{t.capabilities}</h2>
            <div className="cap-stage" data-reveal="">
              <div className="cap-grow" data-parallax="">
                <Compare
                  key={active.id}
                  before={
                    active.before ? (
                      stagePhoto(active.before)
                    ) : (
                      <div className="plate-text">
                        <p>{activeCopy.phrase}</p>
                      </div>
                    )
                  }
                  after={stagePhoto(active.after)}
                  placeholder={preview(active.after)}
                  alt={activeCopy.title}
                  beforeLabel={t.before}
                  afterLabel={t.after}
                  intro
                />
              </div>
            </div>
            <div className="cap-list" data-reveal="" role="group" aria-labelledby="caps-title">
              {t.caps.map((item, index) => (
                <button type="button" key={item.title} aria-pressed={cap === index} onClick={(event) => {
                    setCap(index);
                    // На телефоне карточки листаются вбок
                    event.currentTarget.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
                  }}
                >
                  <strong>{item.title}</strong>
                  <span>{item.text}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="land-section" aria-labelledby="gallery-title">
            <div className="wrap">
              <h2 id="gallery-title" data-reveal="">{t.gallery}</h2>
            </div>
            <div className={viewer === null ? "gallery" : "gallery paused"}>
              {galleryRows.map((row, rowIndex) => (
                <div className="gallery-row" key={row[0].src} data-reveal="" style={{ ...order(rowIndex), ...rowSpan(row) }}>
                  {row.map((item, index) => (
                    <button
                      type="button"
                      className="land-shot"
                      key={item.src}
                      style={ride(row, index, rowIndex % 2 === 1)}
                      onClick={() => setViewer(gallery.indexOf(item))}
                    >
                      <img {...rowPhoto(item.src, item.ratio)} style={preview(item.src)} alt={item.alt[settings.lang]} decoding="async" fetchPriority="low" />
                    </button>
                  ))}
                </div>
              ))}
            </div>
          </section>

          <section className="wrap land-section" aria-labelledby="how-title">
            <h2 id="how-title" data-reveal="">{t.how}</h2>
            <div className="how">
              {t.steps.map((step, index) => (
                <article key={step.n} data-reveal="" style={order(index)}>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="wrap land-section" id="pricing" aria-labelledby="plans-title">
            <h2 id="plans-title" data-reveal="">{t.plansTitle}</h2>
            <div className="plans">
              {PACKS.map((pack, index) => (
                <article key={pack.id} data-reveal="" style={order(index)} className={pack.main ? "plan main" : "plan"}>
                  <h3>{tokensLabel(settings.lang, pack.tokens)}</h3>
                  <p className="plan-note">{t.packNotes[pack.id]}</p>
                  <p className="plan-price">
                    {formatInt(pack.price, settings.lang)} <span>₸</span>
                  </p>
                  <p className="plan-period">
                    {formatInt(TOKEN_PRICE, settings.lang)} ₸ {t.eachToken}, {t.perOnce}
                  </p>
                  <ul>
                    {packRows(t).map(([label, value]) => (
                      <li key={label}>
                        <span>{label}</span>
                        <span>{value}</span>
                      </li>
                    ))}
                  </ul>
                  <button type="button" className="btn large" onClick={() => buy(pack.id)}>
                    {t.buy}
                  </button>
                </article>
              ))}
            </div>
          </section>

          <section className="close-band" data-parallax="">
            <img {...eveningPhoto(window.innerWidth, window.innerHeight * 0.95)} alt="" decoding="async" fetchPriority="low" />
            <div className="wrap">
              <p data-reveal="">
                {t.closeLine.split(" ").map((word, index) => (
                  <Fragment key={word}>
                    <span style={order(index)}>{word}</span>{" "}
                  </Fragment>
                ))}
              </p>
              <EnterLink className="btn large" />
            </div>
          </section>
        </div>
      </main>
      <Footer />
      {viewer !== null ? (
        <div
          className="viewer"
          role="dialog"
          aria-modal="true"
          aria-label={gallery[viewer].alt[settings.lang]}
          {...swipe}
          onClick={(event) => {
            if (event.target === event.currentTarget) setViewer(null);
          }}
        >
          <button type="button" className="textbtn viewer-close" onClick={() => setViewer(null)}>
            {t.close}
          </button>
          <img
            key={viewer}
            className="viewer-shot"
            style={{ ...preview(gallery[viewer].src), ["--ratio" as string]: gallery[viewer].ratio }}
            src={wholePhoto(gallery[viewer].src)} alt={gallery[viewer].alt[settings.lang]} />
        </div>
      ) : null}
    </>
  );
}
