import { useState, type MouseEvent } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
import { copy } from "../i18n";
import { useApp } from "../store";
import { Dialog } from "./Dialog";

export function Top() {
  const { settings, setTheme } = useApp();
  const t = copy[settings.lang];
  const location = useLocation();
  const goPricing = (event: MouseEvent<HTMLAnchorElement>) => {
    if (location.pathname !== "/") return;
    event.preventDefault();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    document.getElementById("pricing")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  };
  return (
    <header className="top">
      <a className="skip" href="#content">
        {t.skip}
      </a>
      <div className="top-inner">
        <Link to="/" className="word">
          Augen
        </Link>
        <nav>
          <NavLink to="/studio">{t.navSpace}</NavLink>
          <NavLink to="/library">{t.navLibrary}</NavLink>
          <a href="/#pricing" onClick={goPricing}>
            {t.navPricing}
          </a>
          <NavLink to="/account">{t.navAccount}</NavLink>
        </nav>
        <div className="top-actions">
          <button
            type="button"
            className="theme-btn"
            aria-label={t.themeSwitch}
            onClick={() => setTheme(settings.theme === "light" ? "dark" : "light")}
          >
            {settings.theme === "light" ? t.themeLight : t.themeDark}
          </button>
          <Link to="/studio" className="btn primary">
            {t.start}
          </Link>
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  const { settings, setLang } = useApp();
  const t = copy[settings.lang];
  const [legal, setLegal] = useState<null | "privacy" | "terms">(null);
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <div className="word">Augen</div>
        </div>
        <div className="footer-col">
          <Link to="/studio">{t.navSpace}</Link>
          <Link to="/library">{t.navLibrary}</Link>
          <Link to="/account">{t.navAccount}</Link>
          <a href="/#pricing">{t.navPricing}</a>
        </div>
        <div className="footer-col">
          <button type="button" onClick={() => setLegal("privacy")}>
            {t.privacy}
          </button>
          <button type="button" onClick={() => setLegal("terms")}>
            {t.terms}
          </button>
        </div>
        <div className="lang">
          <button type="button" aria-pressed={settings.lang === "ru"} onClick={() => setLang("ru")}>
            Русский
          </button>
          <button type="button" aria-pressed={settings.lang === "en"} onClick={() => setLang("en")}>
            English
          </button>
        </div>
      </div>
      {legal ? (
        <Dialog title={legal === "privacy" ? t.privacy : t.terms} closeLabel={t.close} onClose={() => setLegal(null)}>
          <p>{legal === "privacy" ? t.privacyBody : t.termsBody}</p>
        </Dialog>
      ) : null}
    </footer>
  );
}
