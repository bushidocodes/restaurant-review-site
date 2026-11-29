/** Register the production service worker. No-op in dev, where none is installed. */
export function registerProductionServiceWorker(): void {
  // SW ships only in the production build; `type: "module"` matches the
  // worker vite-plugin-pwa emits. No SW in dev — avoids stale precache.
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  navigator.serviceWorker
    .register("/sw.js", { type: "module" })
    .then(() => console.log("[App] Service Worker Registered"))
    .catch((err) =>
      console.warn("[App] Service Worker registration failed:", err)
    );
}

/**
 * Ask the active worker to flush queued reviews.
 * Gated like registration: in dev `ready` never settles because no worker
 * was registered. Background Sync is Chromium-only, so check for it first.
 */
export function registerPendingReviewSync(): void {
  if (!("serviceWorker" in navigator) || !import.meta.env.PROD) return;
  if (!("SyncManager" in window)) return;
  navigator.serviceWorker.ready
    .then((sw) => sw.sync.register("sync-new-reviews"))
    .catch(() => {});
}

export function bindMapToggle(loadMap: () => void): void {
  const toggleMapBtn = document.querySelector("#maptoggle") as HTMLElement;
  const mapContainer = document.querySelector("#map-container") as HTMLElement;

  toggleMapBtn.addEventListener("click", () => {
    if (window.state.mapClosed) {
      mapContainer.style.height = "50vh";
      window.state.mapClosed = false;
      toggleMapBtn.setAttribute("aria-pressed", "true");
      if (!window.state.map) loadMap();
    } else {
      mapContainer.style.height = "0vh";
      window.state.mapClosed = true;
      toggleMapBtn.setAttribute("aria-pressed", "false");
    }
  });
}
