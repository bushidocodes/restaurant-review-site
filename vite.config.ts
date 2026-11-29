import path from "path";
import { fileURLToPath } from "url";
import { defineConfig } from "vite";
import { imagetools } from "vite-imagetools";
import { VitePWA } from "vite-plugin-pwa";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Multi-page PWA. `root` is `src/`, so HTML entry points, the service-worker
// source and the `public/` static dir all live under `src/`. The build emits to
// the repo-root `dist/`, which `serve.ts` serves in production.
export default defineConfig({
  root: "src",
  // Vite dev server. `pnpm start` serves the production UI on port 7000;
  // leave CORS_ORIGIN unset locally so both origins can call the API.
  server: { port: 5173 },
  // The shared `.env` (also read by restaurant-server) lives at the repo root,
  // one level up from `root`. `API_` is exposed to client code via import.meta.env
  // (CORS_ORIGIN has no exposed prefix, so it stays server-only).
  envDir: __dirname,
  envPrefix: ["VITE_", "API_"],
  build: {
    outDir: path.resolve(__dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: path.resolve(__dirname, "src/index.html"),
        restaurant: path.resolve(__dirname, "src/restaurant.html")
      }
    }
  },
  plugins: [
    imagetools(),
    VitePWA({
      // Bring-your-own service worker: vite-plugin-pwa compiles src/sw.ts and
      // injects the precache manifest into self.__WB_MANIFEST.
      strategies: "injectManifest",
      srcDir: ".",
      filename: "sw.ts",
      // The app registers /sw.js itself (main.ts / restaurant_info.ts), and ships
      // its own src/public/manifest.json — so let the plugin do neither.
      injectRegister: false,
      manifest: false,
      injectManifest: {
        // Precache the app shell only (both HTML pages, JS, CSS) plus the web
        // manifest. Restaurant photos are runtime-cached (StaleWhileRevalidate in
        // sw.ts), matching the previous webpack InjectManifest scope.
        globPatterns: ["**/*.{js,css,html}", "manifest.json"]
      },
      // No service worker in dev: the precaching SW serves stale navigations,
      // masking source edits and interfering with HMR. It's exercised in the
      // production build instead (the app only registers it when PROD).
      devOptions: { enabled: false }
    })
  ]
});
