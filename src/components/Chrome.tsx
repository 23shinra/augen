import { useEffect, useState, type MouseEvent } from "react";
import { Logo } from "./Logo";
import { Link, NavLink } from "react-router-dom";
import { copy } from "../i18n";
import { useApp } from "../store";
import { Dialog } from "./Dialog";
import { MenuButton } from "./Menu";
import { toggleTheme } from "../theme";

/** Кнопка темы: общая для шапки сайта и пространства. */
export function ThemeButton() {
  const { settings, setTheme } = useApp();
  const t = copy[settings.lang];
  const dark = settings.theme === "dark";
  return (
    <button
      type="button"
      className="icon-btn theme-btn"
      aria-label={t.themeSwitch}
      title={t.themeSwitch}
      onClick={() => toggleTheme(setTheme)}
    >
      <svg key={settings.theme} width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {dark ? (
          <>
            <circle cx="10" cy="10" r="3.4" />
            <path d="M10 2v1.8M10 16.2V18M2 10h1.8M16.2 10H18M4.3 4.3l1.3 1.3M14.4 14.4l1.3 1.3M4.3 15.7l1.3-1.3M14.4 5.6l1.3-1.3" />
          </>
        ) : (
          <path d="M16.5 11.8A7 7 0 0 1 8.2 3.5a7 7 0 1 0 8.3 8.3Z" />
        )}
      </svg>
    </button>
  );
}

/** Главная кнопка сайта: гостя ведёт на вход, вошедшего — в редактор. */
export function EnterLink({ className, state }: { className: string; state?: object }) {
  const { user, settings } = useApp();
  const t = copy[settings.lang];
  return user ? (
    <Link to="/studio" state={state} className={className}>
      {t.toStudio}
    </Link>
  ) : (
    <Link to="/login" state={{ next: "/studio", state }} className={className}>
      {t.signIn}
    </Link>
  );
}

/** Меню телефона с переходом к пакетам: внутри главной — прокрутка, с других страниц — ссылка. */
export function SiteMenu() {
  return <MenuButton onPricing={(event) => goPricing(event, true)} theme={<ThemeButton />} />;
}

function goPricing(event: MouseEvent<HTMLAnchorElement>, fromMenu = false) {
  if (window.location.pathname !== "/") return;
  event.preventDefault();
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const go = () => document.getElementById("pricing")?.scrollIntoView({ behavior: reduced ? "auto" : "smooth" });
  // Пока меню открыто, страница не прокручивается: ждём, пока оно закроется
  if (fromMenu) window.setTimeout(go, 60);
  else go();
}

/** over: шапка лежит на фотографии первого экрана и становится плотной после прокрутки. */
export function Top({ over = false }: { over?: boolean }) {
  const { settings, user } = useApp();
  const t = copy[settings.lang];
  const [atTop, setAtTop] = useState(true);
  useEffect(() => {
    if (!over) return;
    const onScroll = () => setAtTop(window.scrollY < window.innerHeight * 0.6);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, [over]);
  return (
    <header className={over && atTop ? "top over" : "top"}>
      <a className="skip" href="#content">
        {t.skip}
      </a>
      <div className="top-inner">
        <Link to="/" className="word">
          <Logo />
        </Link>
        <nav>
          <NavLink to="/studio">{t.navSpace}</NavLink>
          <NavLink to="/library">{t.navLibrary}</NavLink>
          <a href="/#pricing" onClick={(event) => goPricing(event)}>
            {t.navPricing}
          </a>
          {user ? <NavLink to="/account">{t.navAccount}</NavLink> : null}
        </nav>
        <div className="top-actions">
          <ThemeButton />
          <EnterLink className="btn primary" />
          <SiteMenu />
        </div>
      </div>
    </header>
  );
}

export function Footer() {
  const { settings, setLang, user } = useApp();
  const t = copy[settings.lang];
  const [legal, setLegal] = useState<null | "privacy" | "terms">(null);
  return (
    <footer className="footer">
      <div className="footer-inner">
        <div>
          <div className="word"><Logo /></div>
        </div>
        <div className="footer-col">
          <Link to="/studio">{t.navSpace}</Link>
          <Link to="/library">{t.navLibrary}</Link>
          <Link to={user ? "/account" : "/login"}>{user ? t.navAccount : t.signIn}</Link>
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
        <div className="footer-col">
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
