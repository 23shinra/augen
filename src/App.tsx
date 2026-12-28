import { Navigate, Route, Routes } from "react-router-dom";
import { Account } from "./pages/Account";
import { Landing } from "./pages/Landing";
import { Library } from "./pages/Library";
import { Studio } from "./pages/Studio";

export function App() {
  return (
    <Routes>
      <Route path="/" element={<Landing />} />
      <Route path="/studio" element={<Studio />} />
      <Route path="/library" element={<Library />} />
      <Route path="/account" element={<Account />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
