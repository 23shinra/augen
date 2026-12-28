import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { Glide } from "./Motion";
import { Logo } from "./Logo";
import { createPortal } from "react-dom";
import { NavLink, useLocation } from "react-router-dom";
import { copy } from "../i18n";
import { useApp } from "../store";

const order = (index: number) => ({ ["--i" as string]: index }) as CSSProperties;

/** Меню телефона: кнопка и экран на всю высоту. На широком окне скрыто стилями. */
export function MenuButton({ onPricing, theme }: { onPricing: (event: MouseEvent<HTMLAnchorElement>) => void; theme: ReactNode }) {
  const { settings, setLang, user } = useApp();
  const t = copy[settings.lang];
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const { pathname } = useLocation();

  useEffect(() => {
    setOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const root = document.getElementById("root");
    const button = buttonRef.current;
    const wide = window.matchMedia("(min-width: 861px)");
    const close = () => setOpen(false);
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (root) root.inert = true;
    closeRef.current?.focus({ preventScroll: true });
    document.addEventListener("keydown", onKey);
    wide.addEventListener("change", close);
    return () => {
      document.body.style.overflow = overflow;
      if (root) root.inert = false;
      document.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", close);
      button?.focus({ preventScroll: true });
    };
  }, [open]);

  const close = () => setOpen(false);
  return (
    <>
      <button ref={buttonRef} type="button" className="icon-btn menu-btn" aria-label={t.menu} aria-expanded={open} onClick={() => setOpen(true)}>
        <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
          <path d="M3 8h16M3 14.5h16" />
        </svg>
      </button>
      {open
        ? createPortal(
            <div className="site-menu" role="dialog" aria-modal="true" aria-label={t.menu}>
              <div className="site-menu-top">
                <NavLink to="/" className="word" onClick={close}>
                  <Logo />
                </NavLink>
                <button ref={closeRef} type="button" className="icon-btn" aria-label={t.close} onClick={close}>
                  <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" aria-hidden>
                    <path d="m5 5 12 12M17 5 5 17" />
                  </svg>
                </button>
              </div>
              <nav>
                <NavLink to="/studio" style={order(0)} onClick={close}>
                  {t.navSpace}
                </NavLink>
                <NavLink to="/library" style={order(1)} onClick={close}>
                  {t.navLibrary}
                </NavLink>
                <a
                  href="/#pricing"
                  style={order(2)}
                  onClick={(event) => {
                    close();
                    onPricing(event);
                  }}
                >
                  {t.navPricing}
                </a>
                <NavLink to={user ? "/account" : "/login"} style={order(3)} onClick={close}>
                  {user ? t.navAccount : t.signIn}
                </NavLink>
              </nav>
              <div className="site-menu-foot">
                <Glide className="seg">
                  <button type="button" aria-pressed={settings.lang === "ru"} onClick={() => setLang("ru")}>
                    Русский
                  </button>
                  <button type="button" aria-pressed={settings.lang === "en"} onClick={() => setLang("en")}>
                    English
                  </button>
                </Glide>
                {theme}
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
