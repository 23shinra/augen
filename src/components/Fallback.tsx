import { Component, type ReactNode } from "react";
import { track } from "../api";
import { refreshFiles } from "../resilience";

type Props = { children: ReactNode; /** Адрес страницы: переход на другую убирает ошибку. */ page: string };

/** Последний рубеж: вместо пустого экрана — объяснение и кнопка. */
export class Fallback extends Component<Props, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown) {
    track("error", { message: String(error).slice(0, 500), path: window.location.pathname });
  }
  componentDidUpdate(before: Props) {
    if (this.state.failed && before.page !== this.props.page) this.setState({ failed: false });
  }
  render() {
    if (!this.state.failed) return this.props.children;
    const en = document.documentElement.lang === "en";
    return (
      <main className="fallback" role="alert">
        <h1>{en ? "The page did not open" : "Страница не открылась"}</h1>
        <p>{en ? "Reload it. If that does not help, check your connection." : "Обновите её. Если не поможет, проверьте соединение."}</p>
        <button type="button" className="btn primary large" onClick={() => void refreshFiles().then(() => window.location.reload())}>
          {en ? "Reload" : "Обновить"}
        </button>
      </main>
    );
  }
}
