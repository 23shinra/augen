import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { Link, Navigate, useLocation } from "react-router-dom";
import { ApiError, call } from "../api";
import { ThemeButton } from "../components/Chrome";
import { Dialog } from "../components/Dialog";
import { copy } from "../i18n";
import { photo, preview } from "../photos";
import { useApp } from "../store";
import type { User } from "../types";
import "../styles/login.css";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const KNOWN = "augen-known";
const PORTRAIT = "/media/portrait.jpg";

type Way = { next?: string; state?: unknown } | null;

/** Вход и регистрация. Портрет наводится на резкость, пока заполняются поля. */
export function Login() {
  const { user, settings, signIn, setLang } = useApp();
  const t = copy[settings.lang];
  const way = useLocation().state as Way;
  // Кто здесь уже входил, тому сразу вход, новому человеку — регистрация
  const [create, setCreate] = useState(() => !localStorage.getItem(KNOWN));
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");
  const [legal, setLegal] = useState<null | "privacy" | "terms">(null);
  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const [src] = useState(() => {
    const wide = window.innerWidth > 860;
    return wide ? photo(PORTRAIT, window.innerWidth * 0.52, window.innerHeight) : photo(PORTRAIT, window.innerWidth, window.innerHeight * 0.4);
  });

  useEffect(() => {
    document.title = `${create ? t.signUp : t.signIn} — Augen`;
  }, [create, t]);

  // На телефоне клавиатуру сама страница не открывает
  useEffect(() => {
    if (window.matchMedia("(pointer: fine)").matches) (create ? nameRef : emailRef).current?.focus({ preventScroll: true });
  }, [create]);

  if (user) {
    const next = way?.next;
    return <Navigate to={next?.startsWith("/") && !next.startsWith("//") ? next : "/studio"} state={way?.state ?? null} replace />;
  }

  const filled = [...(create ? [name.trim().length > 0] : []), EMAIL.test(email.trim()), password.length >= 8];
  const focus = done ? 1 : (filled.filter(Boolean).length / filled.length) * 0.86;

  function fail(code: string) {
    setError(t.authErrors[code] ?? t.authErrors.server);
    if (code === "name") nameRef.current?.focus();
    else if (code === "email" || code === "taken") emailRef.current?.focus();
    else if (code === "password" || code === "wrong") passwordRef.current?.focus();
  }

  function edit(set: (value: string) => void, value: string) {
    set(value);
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (create && !name.trim()) return fail("name");
    if (!EMAIL.test(email.trim())) return fail("email");
    if (create ? password.length < 8 : !password) return fail("password");
    setBusy(true);
    setError("");
    try {
      const answer = await call<{ user: User }>(create ? "register" : "login", { name, email, password });
      localStorage.setItem(KNOWN, "1");
      setDone(true);
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      window.setTimeout(() => signIn(answer.user), calm ? 0 : 900);
    } catch (reason) {
      setBusy(false);
      fail(reason instanceof ApiError ? reason.code : "server");
    }
  }

  return (
    <main className={`login${done ? " done" : ""}`} style={{ ["--focus" as string]: focus } as CSSProperties}>
      <div className="login-photo">
        <div className="login-shot">
          <img src={src} style={preview(PORTRAIT)} alt="" fetchPriority="high" />
          <div className="login-blur" style={preview(PORTRAIT)} />
          <svg className="login-aim" viewBox="0 0 100 44" preserveAspectRatio="none" fill="none" stroke="#fff" aria-hidden>
            <path d="M0 11V0H9M91 0h9v11M100 33v11h-9M9 44H0V33" />
          </svg>
        </div>
        <Link to="/" className="word">
          Augen
        </Link>
      </div>

      <div className="login-side">
        <div className="login-tools">
          <button type="button" className="textbtn" lang={settings.lang === "ru" ? "en" : "ru"} onClick={() => setLang(settings.lang === "ru" ? "en" : "ru")}>
            {settings.lang === "ru" ? "English" : "Русский"}
          </button>
          <ThemeButton />
        </div>
        <form onSubmit={(event) => void submit(event)} noValidate>
          <h1 key={String(create)}>{create ? t.signUpTitle : t.signInTitle}</h1>
          <p className="login-switch">
            {create ? t.hasAccount : t.noAccount}{" "}
            <button
              type="button"
              className="link"
              onClick={() => {
                setCreate(!create);
                setError("");
              }}
            >
              {create ? t.signIn : t.signUp}
            </button>
          </p>
          <div className={create ? "login-name open" : "login-name"} inert={!create}>
            <div>
              <label className="stack">
                {t.fieldName}
                <input ref={nameRef} type="text" name="name" autoComplete="name" enterKeyHint="next" maxLength={80} value={name} onChange={(event) => edit(setName, event.target.value)} />
              </label>
            </div>
          </div>
          <label className="stack">
            {t.fieldEmail}
            <input
              ref={emailRef}
              type="email"
              name="email"
              autoComplete="username"
              autoCapitalize="none"
              spellCheck={false}
              enterKeyHint="next"
              maxLength={120}
              value={email}
              onChange={(event) => edit(setEmail, event.target.value)}
            />
          </label>
          <div className="login-pass">
            <label className="stack">
              {t.fieldPassword}
              <input
                ref={passwordRef}
                type={visible ? "text" : "password"}
                name="password"
                autoComplete={create ? "new-password" : "current-password"}
                autoCapitalize="none"
                spellCheck={false}
                enterKeyHint="go"
                maxLength={200}
                placeholder={create ? t.passwordHint : undefined}
                value={password}
                onChange={(event) => edit(setPassword, event.target.value)}
              />
            </label>
            <button type="button" className="icon-btn" aria-label={visible ? t.hidePassword : t.showPassword} onClick={() => setVisible(!visible)}>
              <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M2 11s3.2-5.6 9-5.6S20 11 20 11s-3.2 5.6-9 5.6S2 11 2 11Z" />
                <circle cx="11" cy="11" r="2.6" />
                <path className={visible ? "slash off" : "slash"} d="M4 18 18 4" pathLength={1} />
              </svg>
            </button>
          </div>
          <p className="login-error" role="alert">
            {error}
          </p>
          <button type="submit" className="btn primary large" disabled={busy}>
            {create ? t.signUp : t.signIn}
          </button>
          {create ? (
            <p className="meta">
              {t.consent[0]}
              <button type="button" className="link" onClick={() => setLegal("terms")}>
                {t.consent[1]}
              </button>
              {t.consent[2]}
              <button type="button" className="link" onClick={() => setLegal("privacy")}>
                {t.consent[3]}
              </button>
              {t.consent[4]}
            </p>
          ) : null}
        </form>
      </div>
      {legal ? (
        <Dialog title={legal === "privacy" ? t.privacy : t.terms} closeLabel={t.close} onClose={() => setLegal(null)}>
          <p>{legal === "privacy" ? t.privacyBody : t.termsBody}</p>
        </Dialog>
      ) : null}
    </main>
  );
}
