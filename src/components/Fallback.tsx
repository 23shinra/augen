import { Component, type ReactNode } from "react";
import { refreshFiles } from "../resilience";

/** Последний рубеж: вместо пустого экрана — объяснение и кнопка. */
export class Fallback extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const en = document.documentElement.lang === "en";
    return (
      <main className="fallback" role="alert">
        <h1>{en ? "The page did not load" : "Страница не загрузилась"}</h1>
        <p>{en ? "Check your connection and reload." : "Проверьте соединение и обновите страницу."}</p>
        <button type="button" className="btn primary large" onClick={() => void refreshFiles().then(() => window.location.reload())}>
          {en ? "Reload" : "Обновить"}
        </button>
      </main>
    );
  }
}
