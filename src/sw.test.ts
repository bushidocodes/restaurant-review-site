import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteItems, getItems, writeItem } from "./js/utils";
import { handleReviewsGet, restaurantsListMatcher } from "./sw";

// sw.ts precaches `self.__WB_MANIFEST` at import. Vite injects that array in
// the production build; tests have to provide one before the module loads.
vi.hoisted(() => {
  (globalThis as { __WB_MANIFEST?: unknown[] }).__WB_MANIFEST = [];
});

beforeEach(async () => {
  await deleteItems("reviews");
  await deleteItems("sync-reviews");
  Object.defineProperty(window, "clients", {
    configurable: true,
    value: { matchAll: vi.fn().mockResolvedValue([]) }
  });
});

function dispatchReviewSync(): Promise<unknown> {
  let synced: Promise<unknown> | undefined;
  const event = new Event("sync");
  Object.defineProperties(event, {
    tag: { value: "sync-new-reviews" },
    lastChance: { value: false },
    waitUntil: {
      value: (promise: Promise<unknown>) => {
        synced = promise;
      }
    }
  });
  window.dispatchEvent(event);
  if (!synced) {
    throw new Error("sync listener did not pass a promise to waitUntil");
  }
  return synced;
}

describe("background sync", () => {
  it("rejects waitUntil when a queued review fails to post, so the browser retries", async () => {
    await writeItem("sync-reviews", {
      localId: 7,
      restaurant_id: 1,
      name: "Offline",
      rating: 4,
      comments: "Saved on the device"
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockRejectedValue(new TypeError("Failed to fetch"))
    );

    const pending = dispatchReviewSync();

    await expect(pending).rejects.toThrow(/Unable to sync reviews/);
    const drafts = await getItems("sync-reviews");
    expect(drafts.map((draft) => draft.name)).toEqual(["Offline"]);
  });
});

describe("GET /restaurants route", () => {
  it("matches the restaurants collection only on the API origin", () => {
    expect(
      restaurantsListMatcher({
        url: new URL("http://localhost:1337/restaurants")
      })
    ).toBe(true);
    expect(
      restaurantsListMatcher({
        url: new URL("https://evil.example/restaurants")
      })
    ).toBe(false);
    expect(
      restaurantsListMatcher({
        url: new URL("http://localhost:1337/restaurants/1")
      })
    ).toBe(false);
  });
});

describe("GET /reviews/ cache", () => {
  it("replaces that restaurant's cached reviews and leaves other restaurants alone", async () => {
    await writeItem("reviews", {
      id: 1,
      restaurant_id: 1,
      name: "Old",
      rating: 2,
      comments: "Removed on the server",
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z"
    });
    await writeItem("reviews", {
      id: 2,
      restaurant_id: 2,
      name: "Keep",
      rating: 5,
      comments: "Another restaurant",
      createdAt: "2020-01-01T00:00:00.000Z",
      updatedAt: "2020-01-01T00:00:00.000Z"
    });

    const fresh = [
      {
        id: 9,
        restaurant_id: 1,
        name: "New",
        rating: 5,
        comments: "Still served",
        createdAt: "2024-01-01T00:00:00.000Z",
        updatedAt: "2024-01-02T00:00:00.000Z"
      }
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(fresh), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
      )
    );

    const url = new URL("http://localhost:1337/reviews/?restaurant_id=1");
    const response = await handleReviewsGet({
      request: new Request(url),
      url
    });
    expect(response.ok).toBe(true);

    await vi.waitFor(async () => {
      const cached = await getItems("reviews");
      expect(cached.map((review) => review.id).sort((a, b) => a - b)).toEqual([
        2, 9
      ]);
    });

    const cached = await getItems("reviews");
    expect(cached.find((review) => review.id === 9)).toMatchObject({
      restaurant_id: 1,
      name: "New"
    });
    expect(cached.find((review) => review.id === 2)?.name).toBe("Keep");
  });

  it("writes API reviews straight into IndexedDB with their date strings", async () => {
    const createdAt = "2024-01-01T00:00:00.000Z";
    const updatedAt = "2024-01-02T00:00:00.000Z";
    const fresh = [
      {
        id: 9,
        restaurant_id: 1,
        name: "New",
        rating: 5,
        comments: "Still served",
        createdAt,
        updatedAt
      }
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(JSON.stringify(fresh), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        })
      )
    );

    const url = new URL("http://localhost:1337/reviews/?restaurant_id=1");
    await handleReviewsGet({ request: new Request(url), url });

    await vi.waitFor(async () => {
      const cached = await getItems("reviews");
      expect(cached).toContainEqual(
        expect.objectContaining({ id: 9, createdAt, updatedAt })
      );
    });
  });
});
