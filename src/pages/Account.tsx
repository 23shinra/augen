import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, call } from "../api";
import { Footer, Top } from "../components/Chrome";
import { copy, formatDate, formatInt, tokensLabel } from "../i18n";
import { PACKS } from "../plans";
import { connect, finishConnect } from "../pollinations";
import { useApp } from "../store";
import { photo, preview } from "../photos";
import "../styles/account.css";

export function Account() {
  const { settings, apiKey, remote, saveProfile, setApiKey, buyPack, signOut } = useApp();
  const t = copy[settings.lang];
  const [name, setName] = useState(settings.name);
  const [email, setEmail] = useState(settings.email);
  const navigate = useNavigate();
  const [key, setKey] = useState("");
  const [linking, setLinking] = useState(false);
  const [linkFailed, setLinkFailed] = useState(false);

  useEffect(() => {
    document.title = `${t.navAccount} — Augen`;
  }, [t.navAccount]);

  useEffect(() => {
    setName(settings.name);
    setEmail(settings.email);
  }, [settings.email, settings.name]);

  useEffect(() => {
    const { search } = window.location;
    if (!search) return;
    setLinking(true);
    finishConnect(search)
      .then((token) => {
        if (token) setApiKey(token);
      })
      .catch(() => setLinkFailed(true))
      .finally(() => {
        setLinking(false);
        navigate("/account", { replace: true });
      });
    // Разбор адреса нужен один раз, при возврате со страницы входа.
  }, []);

  // Гость, который выбирал пакет на главной, после входа видит сразу пакеты
  useEffect(() => {
    if (window.location.hash === "#tokens") document.getElementById("tokens")?.scrollIntoView();
  }, []);

  const [saving, setSaving] = useState(false);
  const [failure, setFailure] = useState("");
  const [profileNote, setProfileNote] = useState("");
  const [passwords, setPasswords] = useState({ current: "", next: "" });
  const [passwordNote, setPasswordNote] = useState<{ ok: boolean; text: string } | null>(null);
  const reason = (error: unknown) => t.authErrors[error instanceof ApiError ? error.code : "server"] ?? t.authErrors.server;

  /** Одно действие за раз: двойное нажатие не купит пакет дважды. */
  async function once(work: () => Promise<void>) {
    if (saving) return;
    setSaving(true);
    setFailure("");
    await work();
    setSaving(false);
  }

  const dirty = name !== settings.name || email !== settings.email;

  return (
    <>
      <Top />
      <main id="content" className="page">
        <div className="account-head">
          <h1>{t.navAccount}</h1>
          <button type="button" className="btn" onClick={() => void signOut().catch((error) => setFailure(reason(error)))}>
            {t.signOut}
          </button>
        </div>
        <div className="account">
          <section className="balance">
            <img src={photo("dune", window.innerWidth <= 860 ? window.innerWidth : window.innerWidth / 2, 460)} style={preview("dune")} alt="" />
            <h2>{t.balance}</h2>
            <div>
              <p className="figure">{formatInt(settings.credits, settings.lang)}</p>
              <p>{t.balanceNote}</p>
            </div>
          </section>

          <section id="tokens" className="packs">
            <h2>{t.toPlans}</h2>
            <div>
              {PACKS.map((item) => (
                <button key={item.id} type="button" className={item.main ? "pack main" : "pack"} disabled={saving} onClick={() => void once(() => buyPack(item.id).catch((error) => setFailure(reason(error))))}>
                  <strong>{tokensLabel(settings.lang, item.tokens)}</strong>
                  <span className="price">{formatInt(item.price, settings.lang)} ₸</span>
                  <span className="note">{t.packNotes[item.id]}</span>
                  <span className="act">{t.buy}</span>
                </button>
              ))}
            </div>
            <p className={failure ? "link-error" : "meta"} role={failure ? "alert" : undefined}>{failure || t.paymentNote}</p>
          </section>

          {remote ? null : (
            <section id="key" className="panel">
              <h2>{t.keyTitle}</h2>
              {apiKey ? (
                <div className="connection">
                  <p className="on">{t.connected}</p>
                  <button type="button" className="btn" onClick={() => setApiKey("")}>
                    {t.disconnect}
                  </button>
                </div>
              ) : (
                <>
                  <button type="button" className="btn primary large" disabled={linking} onClick={() => void connect()}>
                    {t.connect}
                  </button>
                  {linkFailed ? (
                    <p className="link-error" role="alert">
                      {t.connectFailed}
                    </p>
                  ) : null}
                  <form
                    className="fields key"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setApiKey(key.trim());
                      setKey("");
                    }}
                  >
                    <label className="stack">
                      {t.keyField}
                      <input
                        type="password"
                        value={key}
                        maxLength={200}
                        autoComplete="off"
                        spellCheck={false}
                        placeholder="sk_…"
                        onChange={(event) => setKey(event.target.value)}
                      />
                    </label>
                    <button type="submit" className="btn" disabled={!key.trim()}>
                      {t.save}
                    </button>
                  </form>
                </>
              )}
              <p className="meta key-note">
                {t.keyNote}
              </p>
            </section>
          )}

          <section className="panel">
            <h2>{t.profile}</h2>
            <form
              className="fields"
              onSubmit={(event) => {
                event.preventDefault();
                void once(async () => {
                  setProfileNote("");
                  try {
                    await saveProfile(name.trim(), email.trim());
                    setProfileNote(t.saved);
                  } catch (error) {
                    setProfileNote(reason(error));
                  }
                });
              }}
            >
              <label className="stack">
                {t.fieldName}
                <input type="text" value={name} maxLength={80} onChange={(event) => setName(event.target.value)} />
              </label>
              <label className="stack">
                {t.fieldEmail}
                <input type="email" value={email} maxLength={120} onChange={(event) => setEmail(event.target.value)} />
              </label>
              <div className="fields-end">
                <button type="submit" className="btn" disabled={!dirty || saving}>
                  {t.save}
                </button>
                <p className="meta" role="status">{profileNote}</p>
              </div>
            </form>
          </section>

          <section className="panel password">
            <h2>{t.changePassword}</h2>
            <form
              className="fields"
              onSubmit={(event) => {
                event.preventDefault();
                void once(async () => {
                  setPasswordNote(null);
                  try {
                    await call("password", passwords);
                    setPasswords({ current: "", next: "" });
                    setPasswordNote({ ok: true, text: t.passwordSaved });
                  } catch (error) {
                    setPasswordNote({ ok: false, text: error instanceof ApiError && error.code === "wrong" ? t.passwordWrong : reason(error) });
                  }
                });
              }}
            >
              <input type="email" name="email" autoComplete="username" value={settings.email} readOnly hidden />
              <label className="stack">
                {t.currentPassword}
                <input
                  type="password"
                  autoComplete="current-password"
                  maxLength={200}
                  value={passwords.current}
                  onChange={(event) => setPasswords({ ...passwords, current: event.target.value })}
                />
              </label>
              <label className="stack">
                {t.newPassword}
                <input
                  type="password"
                  autoComplete="new-password"
                  maxLength={200}
                  placeholder={t.passwordHint}
                  value={passwords.next}
                  onChange={(event) => setPasswords({ ...passwords, next: event.target.value })}
                />
              </label>
              <div className="fields-end">
                <button type="submit" className="btn" disabled={saving || !passwords.current || passwords.next.length < 8}>
                  {t.save}
                </button>
                {passwordNote ? (
                  <p className={passwordNote.ok ? "meta" : "link-error"} role="status">
                    {passwordNote.text}
                  </p>
                ) : null}
              </div>
            </form>
          </section>

          <section className="payments">
            <h2>{t.payments}</h2>
            {settings.payments.length === 0 ? (
              <p className="meta">{t.noPayments}</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>{t.when}</th>
                    <th>{t.tariff}</th>
                    <th className="num">₸</th>
                  </tr>
                </thead>
                <tbody>
                  {settings.payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>{formatDate(payment.at, settings.lang)}</td>
                      <td>{tokensLabel(settings.lang, payment.tokens)}</td>
                      <td className="num">{formatInt(payment.amount, settings.lang)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
