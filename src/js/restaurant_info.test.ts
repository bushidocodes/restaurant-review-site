import { beforeEach, describe, expect, it, vi } from "vitest";
import restaurantHtml from "../restaurant.html?raw";
import { deleteItems, getItems } from "./utils";

function mountRestaurantPage(): void {
  document.body.innerHTML = new DOMParser().parseFromString(
    restaurantHtml,
    "text/html"
  ).body.innerHTML;
}

const savedReview = {
  id: 50,
  restaurant_id: 1,
  name: "Ada",
  rating: 5,
  comments: "Loved the noodles",
  createdAt: "2024-06-01T00:00:00.000Z",
  updatedAt: "2024-06-01T00:00:00.000Z"
};

beforeEach(async () => {
  mountRestaurantPage();
  window.history.replaceState({}, "", "/restaurant.html?id=1");
  await deleteItems("restaurants");
  await deleteItems("reviews");
  await deleteItems("sync-reviews");
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === "POST") {
        return new Response(JSON.stringify(savedReview), { status: 201 });
      }
      const url = String(input);
      if (url.includes("/reviews/")) {
        return new Response(JSON.stringify([]), { status: 200 });
      }
      return new Response(
        JSON.stringify({
          id: 1,
          name: "Mission Chinese",
          photograph: "1",
          cuisine_type: "Asian",
          address: "171 E Broadway"
        }),
        { status: 200 }
      );
    })
  );
});

describe("restaurant review submission", () => {
  it("stores a successfully posted review so an offline refresh still shows it", async () => {
    await import("./restaurant_info");
    document.dispatchEvent(new Event("DOMContentLoaded"));

    await vi.waitFor(() => {
      expect(document.getElementById("restaurant-name")?.textContent).toBe(
        "Mission Chinese"
      );
    });

    (document.querySelector("#name") as HTMLInputElement).value = "Ada";
    (document.querySelector("#rating") as HTMLInputElement).value = "5";
    (document.querySelector("#comments") as HTMLTextAreaElement).value =
      "Loved the noodles";
    (
      document.querySelector("#create-review-form") as HTMLFormElement
    ).requestSubmit();

    await vi.waitFor(async () => {
      const cached = await getItems("reviews");
      expect(cached).toEqual([expect.objectContaining(savedReview)]);
    });
  });

  it("does not wait on serviceWorker.ready when no worker is registered", async () => {
    vi.resetModules();
    const ready = Promise.resolve({
      sync: { register: vi.fn() }
    });
    const then = vi.spyOn(ready, "then");
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: {
        ready,
        register: vi.fn(),
        addEventListener: vi.fn()
      }
    });
    Object.defineProperty(window, "SyncManager", {
      configurable: true,
      value: class SyncManager {}
    });

    await import("./restaurant_info");
    document.dispatchEvent(new Event("DOMContentLoaded"));

    await vi.waitFor(() => {
      expect(document.getElementById("restaurant-name")?.textContent).toBe(
        "Mission Chinese"
      );
    });
    expect(then).not.toHaveBeenCalled();
  });
});
