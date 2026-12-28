import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/** API работает внутри самого Vite: отдельно запускать сервер при разработке не нужно. */
function server(): Plugin {
  const load = async () => {
    process.env.AUGEN_ROOT ??= import.meta.dirname;
    return (await import("./server/api.js")).api;
  };
  return {
    name: "augen-server",
    async configureServer(vite) {
      // Vite отдаёт файлы проекта как есть: база и код сервера наружу не выходят
      vite.middlewares.use((req, res, next) => {
        let path = req.url ?? "";
        try {
          path = decodeURIComponent(path);
        } catch {
          /* проверяем как есть */
        }
        if (!/(^|[\\/])(data|server)[\\/]|(^|[\\/])\.env/i.test(path.split("?")[0])) return next();
        res.statusCode = 404;
        res.end();
      });
      vite.middlewares.use(await load());
    },
    async configurePreviewServer(vite) {
      vite.middlewares.use(await load());
    },
  };
}

export default defineConfig({
  plugins: [react(), server()],
  server: {
    port: 5173,
    strictPort: true,
    fs: { deny: [".env", ".env.*", "*.{crt,pem}", "**/.git/**", "**/data/**", "**/server/**"] },
    watch: { ignored: ["**/data/**"] },
  },
});
