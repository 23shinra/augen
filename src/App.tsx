import { Suspense, useEffect, useLayoutEffect, type ReactNode } from "react";
import { Navigate, Route, Routes, useLocation, useNavigationType } from "react-router-dom";
import { track } from "./api";
import { Fallback } from "./components/Fallback";
import { lazyPage } from "./resilience";
import { useApp } from "./store";

const loadLanding = () => import("./pages/Landing").then((page) => page.Landing);
const loadStudio = () => import("./pages/Studio").then((page) => page.Studio);
const loadLibrary = () => import("./pages/Library").then((page) => page.Library);
const loadLogin = () => import("./pages/Login").then((page) => page.Login);
const loadAccount = () => import("./pages/Account").then((page) => page.Account);

const Landing = lazyPage(loadLanding);
const Studio = lazyPage(loadStudio);
const Library = lazyPage(loadLibrary);
const Account = lazyPage(loadAccount);
const Login = lazyPage(loadLogin);
const Admin = lazyPage(() => import("./pages/Admin").then((page) => page.Admin));

/** Страница только для вошедших. Гость попадает на вход, а после него — туда, куда шёл. */
function Private({ children }: { children: ReactNode }) {
  const { user } = useApp();
  const { pathname, search, hash, state } = useLocation();
  if (user) return children;
  return <Navigate to="/login" replace state={{ next: pathname + search + hash, state }} />;
}

export function App() {
  const { pathname, hash } = useLocation();
  const way = useNavigationType();
  // Новая страница открывается сверху. «Назад» возвращает на прежнее место сам браузер.
  // Скобки важны: в новом Chrome scrollTo возвращает Promise, а React принял бы его за функцию очистки
  useLayoutEffect(() => {
    if (way !== "POP" && !hash) window.scrollTo(0, 0);
  }, [pathname]);
  const admin = pathname.startsWith("/superadmin");
  useEffect(() => {
    if (!admin) track("view", { path: pathname });
  }, [admin, pathname]);
  // Сначала только открытая страница, остальные догружаются следом: переходы остаются мгновенными
  useEffect(() => {
    const timer = window.setTimeout(() => {
      for (const load of [loadLogin, loadStudio, loadLibrary, loadAccount, loadLanding]) load().catch(() => {});
    }, 2500);
    return () => window.clearTimeout(timer);
  }, []);
  return (
    <Fallback page={pathname}>
      <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/studio" element={<Private><Studio /></Private>} />
          <Route path="/library" element={<Private><Library /></Private>} />
          <Route path="/account" element={<Private><Account /></Private>} />
          <Route path="/login" element={<Login />} />
          <Route path="/superadmin/*" element={<Admin />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </Fallback>
  );
}
