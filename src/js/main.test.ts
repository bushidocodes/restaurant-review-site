import { afterEach, describe, expect, it, vi } from "vitest";
import indexHtml from "../index.html?raw";

function mountHomePage(): void {
  document.body.innerHTML = new DOMParser().parseFromString(
    indexHtml,
    "text/html"
  ).body.innerHTML;
}

describe("home page service worker", () => {
  afterEach(() => {
    vi.resetModules();
    Reflect.deleteProperty(navigator, "serviceWorker");
    Reflect.deleteProperty(window, "SyncManager");
  });

  it("does not wait on serviceWorker.ready when no worker is registered", async () => {
    mountHomePage();
    const ready = Promise.resolve({
      sync: { register: vi.fn() }
    });
    const then = vi.spyOn(ready, "then");
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { ready, register: vi.fn() }
    });
    // Background Sync is present, so the only reason to skip `ready` is that
    // dev never calls register() — and an unregistered `ready` never settles.
    Object.defineProperty(window, "SyncManager", {
      configurable: true,
      value: class SyncManager {}
    });

    await import("./main");

    expect(then).not.toHaveBeenCalled();
  });
});
