import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Footer, Top } from "../components/Chrome";
import { copy, formatDate, formatInt, tokensLabel } from "../i18n";
import { PACKS } from "../plans";
import { connect, finishConnect } from "../pollinations";
import { useApp } from "../store";

export function Account() {
  const { settings, apiKey, saveProfile, setApiKey, buyPack } = useApp();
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

  const dirty = name !== settings.name || email !== settings.email;

  return (
    <>
      <Top />
      <main id="content" className="page">
        <h1>{t.navAccount}</h1>
        <div className="account">
          <section className="span">
            <h2>{t.profile}</h2>
            <form
              className="fields"
              onSubmit={(event) => {
                event.preventDefault();
                saveProfile(name.trim(), email.trim());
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
              <button type="submit" className="btn" disabled={!dirty}>
                {t.save}
              </button>
            </form>
          </section>
          <section className="span" id="key">
            <h2>{t.keyTitle}</h2>
            {apiKey ? (
              <div className="connection">
                <p>{t.connected}</p>
                <button type="button" className="btn" onClick={() => setApiKey("")}>
                  {t.disconnect}
                </button>
              </div>
            ) : (
              <>
                <button type="button" className="btn primary" disabled={linking} onClick={() => void connect()}>
                  {t.connect}
                </button>
                {linkFailed ? (
                  <p className="meta" role="alert">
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
            <p className="meta" style={{ marginTop: 12 }}>
              {t.keyNote}
            </p>
          </section>
          <section>
            <h2>{t.balance}</h2>
            <p className="figure">{formatInt(settings.credits, settings.lang)}</p>
            <p className="meta">{t.balanceNote}</p>
          </section>
          <section id="tokens">
            <h2>{t.plansTitle}</h2>
            <div className="plan-rows">
              {PACKS.map((item) => (
                <button key={item.id} type="button" onClick={() => buyPack(item.id)}>
                  <span>{tokensLabel(settings.lang, item.tokens)}</span>
                  <span>
                    {formatInt(item.price, settings.lang)} ₸ · {t.perOnce}
                  </span>
                </button>
              ))}
            </div>
          </section>
          <section className="span">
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
            <p className="meta" style={{ marginTop: 12 }}>
              {t.paymentNote}
            </p>
          </section>
        </div>
      </main>
      <Footer />
    </>
  );
}
