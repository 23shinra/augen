import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "@fontsource/onest/cyrillic-400.css";
import "@fontsource/onest/cyrillic-500.css";
import "@fontsource/onest/latin-400.css";
import "@fontsource/prata/cyrillic-400.css";
import "@fontsource/prata/latin-400.css";
import "@fontsource/onest/latin-500.css";
import "./styles/base.css";
import { trackErrors } from "./api";
import { App } from "./App";
import { retryImages } from "./resilience";
import { Provider } from "./store";

retryImages();
trackErrors();

createRoot(document.getElementById("root")!).render(
  <BrowserRouter>
    <Provider>
      <App />
    </Provider>
  </BrowserRouter>,
);
