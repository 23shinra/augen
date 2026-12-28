import { useEffect, useRef, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Compare } from "../components/Compare";
import { Footer, Top } from "../components/Chrome";
import { copy, formatInt, tokensLabel, type Copy } from "../i18n";
import { capabilityMedia, gallery } from "../media";
import { PACKS, TOKEN_PRICE } from "../plans";
import { GenerateError, generateFrames } from "../generate";
import { offerPlate } from "../handoff";
import { useApp } from "../store";

function packRows(t: Copy) {
  return [
    [t.fCredit, t.onBalance],
    [t.fSpend, t.onUse],
    [t.fPay, t.oneTime],
  ];
}

export function Landing() {
  const { settings, apiKey, buyPack } = useApp();
  const t = copy[settings.lang];
  const location = useLocation();
  const [prompt, setPrompt] = useState("");
  const [shown, setShown] = useState("/media/concrete.jpg");
  const [caption, setCaption] = useState(t.examples[0]);
  const [armed, setArmed] = useState(false);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState("");
  const [needKey, setNeedKey] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const [cap, setCap] = useState(0);
  const [viewer, setViewer] = useState<number | null>(null);

  useEffect(() => {
    document.title = "Augen";
    return () => abort.current?.abort();
  }, []);

  useEffect(() => {
    if (!armed) setCaption(t.examples[0]);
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

  async function assemble(text: string) {
    const phrase = text.trim();
    if (!phrase || loading) return;
    const controller = new AbortController();
    abort.current = controller;
    setLoading(true);
    setNote(t.drawing);
    setNeedKey(false);
    try {
      const [frame] = await generateFrames({
        prompt: phrase,
        ratio: 3 / 2,
        count: 1,
        apiKey,
        signal: controller.signal,
        onStatus: ({ wait }) => setNote(wait > 0 ? `${t.waiting}: ${wait}` : t.drawing),
      });
      setShown(frame.url);
      setCaption(phrase);
      setArmed(true);
      setNote("");
      offerPlate(phrase, frame);
    } catch (error) {
      if (controller.signal.aborted) return;
      const kind = error instanceof GenerateError ? error.kind : "failed";
      setNeedKey(kind === "nokey" || kind === "key" || kind === "balance");
      setNote(
        { nokey: t.errNoKey, key: t.errKey, balance: t.errBalance, busy: t.errBusy, network: t.errNetwork, failed: t.errFailed }[kind],
      );
    } finally {
      setLoading(false);
    }
  }

  const handoff = armed || prompt.trim() ? { prompt: prompt.trim() || caption } : undefined;
  const active = capabilityMedia[cap];
  const activeCopy = t.caps[cap];

  return (
    <>
      <Top />
      <main id="content">
        <div className="wrap">
          <section className="hero">
            <h1>Augen</h1>
            <div className="hero-lead">
              <p>{t.promise}</p>
              <Link to="/studio" state={handoff} className="btn primary">
                {t.start}
              </Link>
            </div>
            <div className="hero-demo">
              <div>
                <form
                  className="hero-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void assemble(prompt);
                  }}
                >
                  <input
                    value={prompt}
                    onChange={(event) => setPrompt(event.target.value)}
                    placeholder={t.promptPlaceholder}
                    aria-label={t.promptPlaceholder}
                    maxLength={280}
                  />
                  <button type="submit">{t.assemble}</button>
                </form>
                <div className="hero-examples">
                  {t.examples.map((example) => (
                    <button
                      type="button"
                      key={example}
                      onClick={() => {
                        setPrompt(example);
                        void assemble(example);
                      }}
                    >
                      {example}
                    </button>
                  ))}
                </div>
              </div>
              <figure>
                <div className="hero-frame">
                  {loading ? <div className="meter pulse" /> : null}
                  <img key={shown} className="fadein" src={shown} alt={caption} />
                </div>
                <figcaption aria-live="polite">{note || caption}
                  {needKey ? (
                    <>
                      {" "}
                      <Link to="/account">{t.toKey}</Link>
                    </>
                  ) : null}
                </figcaption>
              </figure>
            </div>
          </section>

          <section className="section" aria-labelledby="caps-title">
            <p className="section-label" id="caps-title">
              {t.capabilities}
            </p>
            <div className="caps">
              <div className="cap-list" role="listbox" aria-label={t.capabilities}>
                {t.caps.map((item, index) => (
                  <button
                    type="button"
                    key={item.title}
                    aria-pressed={cap === index}
                    onClick={() => setCap(index)}
                    onMouseEnter={() => setCap(index)}
                  >
                    <strong>
                      0{index + 1} {item.title}
                    </strong>
                    <span>{item.text}</span>
                  </button>
                ))}
              </div>
              <div className="cap-stage">
                <Compare
                  key={active.id}
                  before={
                    active.before ? (
                      active.before
                    ) : (
                      <div className="plate-text">
                        <p>{activeCopy.phrase}</p>
                      </div>
                    )
                  }
                  after={active.after}
                  alt={activeCopy.title}
                  beforeLabel={t.before}
                  afterLabel={t.after}
                />
              </div>
            </div>
          </section>
        </div>

        <section className="gallery-block" aria-labelledby="gallery-title">
          <div className="wrap">
            <p className="section-label" id="gallery-title">
              {t.gallery}
            </p>
          </div>
          <div className="gallery">
            {gallery.map((item, index) => (
              <button type="button" className="shot" key={item.src} onClick={() => setViewer(index)}>
                <img src={item.src} alt={item.alt[settings.lang]} />
              </button>
            ))}
          </div>
        </section>

        <div className="wrap">
          <section className="section" aria-labelledby="how-title">
            <p className="section-label" id="how-title">
              {t.how}
            </p>
            <div className="how">
              {t.steps.map((step) => (
                <article key={step.n}>
                  <div className="num">{step.n}</div>
                  <h3>{step.title}</h3>
                  <p>{step.text}</p>
                </article>
              ))}
            </div>
          </section>

          <section className="section" id="pricing" aria-labelledby="plans-title">
            <p className="section-label" id="plans-title">
              {t.plansTitle}
            </p>
            <div className="plans">
              {PACKS.map((pack) => (
                <article key={pack.id} className={pack.main ? "plan main" : "plan"}>
                  <p className="plan-kicker">{t.perOnce}</p>
                  <h3>{tokensLabel(settings.lang, pack.tokens)}</h3>
                  <p className="plan-price">
                    {formatInt(pack.price, settings.lang)}
                    <span>₸</span>
                  </p>
                  <p className="plan-period">
                    {formatInt(TOKEN_PRICE, settings.lang)} ₸ {t.eachToken}
                  </p>
                  <ul>
                    {packRows(t).map(([label, value]) => (
                      <li key={label}>
                        <span>{label}</span>
                        <span>{value}</span>
                      </li>
                    ))}
                  </ul>
                  <Link to="/account" className={pack.main ? "btn primary" : "btn"} onClick={() => buyPack(pack.id)}>
                    {t.buy}
                  </Link>
                </article>
              ))}
            </div>
          </section>

          <section className="close-band">
            <p>{t.closeLine}</p>
            <Link to="/studio" className="btn primary">
              {t.start}
            </Link>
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
          onClick={(event) => {
            if (event.target === event.currentTarget) setViewer(null);
          }}
        >
          <button type="button" className="textbtn viewer-close" onClick={() => setViewer(null)}>
            {t.close}
          </button>
          <img src={gallery[viewer].src} alt={gallery[viewer].alt[settings.lang]} />
        </div>
      ) : null}
    </>
  );
}
