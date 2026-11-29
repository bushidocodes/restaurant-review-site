// @vitest-environment node

/**
 * HTTP coverage for restaurant create, favorite updates, review validation,
 * and deleting a restaurant without leaving its reviews behind.
 */

import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import express from "express";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { openDatabase } from "./db.ts";
import { createApiRouter, handleApiError } from "./routes.ts";
import type { Restaurant, Review } from "./types.ts";

interface TestServer {
  base: string;
  close: () => Promise<void>;
}

interface ApiResult<T> {
  status: number;
  body: T;
}

async function startServer(): Promise<TestServer> {
  const { db } = openDatabase();
  const app = express();
  app.use(express.json());
  app.use(createApiRouter(db));
  app.use(handleApiError);

  const server: Server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => {
    server.once("listening", () => resolve());
  });
  const address = server.address() as AddressInfo;

  return {
    base: `http://127.0.0.1:${address.port}`,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((err) => {
          db.close();
          if (err) reject(err);
          else resolve();
        });
        server.closeAllConnections();
      })
  };
}

async function api<T>(
  base: string,
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<ApiResult<T>> {
  const hasBody = Object.hasOwn(init, "body");
  const response = await fetch(`${base}${path}`, {
    method: init.method ?? "GET",
    headers: hasBody ? { "content-type": "application/json" } : undefined,
    body: hasBody ? JSON.stringify(init.body) : undefined
  });
  const text = await response.text();
  return {
    status: response.status,
    body: (text.length > 0 ? JSON.parse(text) : null) as T
  };
}

describe("restaurant routes", () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await startServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it("creates a restaurant", async () => {
    const result = await api<Restaurant>(server.base, "/restaurants", {
      method: "POST",
      body: { name: "Test Cafe", cuisine_type: "Coffee" }
    });

    expect(result.status).toBe(201);
    expect(result.body.id).toBeGreaterThan(0);
    expect(result.body.name).toBe("Test Cafe");
    expect(result.body.cuisine_type).toBe("Coffee");
    expect(result.body.is_favorite).toBe(false);
  });

  it("updates only is_favorite", async () => {
    const before = await api<Restaurant>(server.base, "/restaurants/1");
    expect(before.status).toBe(200);
    expect(before.body.is_favorite).toBe(false);

    const updated = await api<Restaurant>(server.base, "/restaurants/1", {
      method: "PUT",
      body: { is_favorite: true }
    });

    expect(updated.status).toBe(200);
    expect(updated.body.is_favorite).toBe(true);
    expect(updated.body.name).toBe(before.body.name);
    expect(updated.body.neighborhood).toBe(before.body.neighborhood);
    expect(updated.body.address).toBe(before.body.address);
    expect(updated.body.cuisine_type).toBe(before.body.cuisine_type);
  });

  it("returns 404 when the restaurant does not exist", async () => {
    const missing = await api(server.base, "/restaurants/99999");
    const update = await api(server.base, "/restaurants/99999", {
      method: "PUT",
      body: { is_favorite: true }
    });
    const removed = await api(server.base, "/restaurants/99999", {
      method: "DELETE"
    });

    expect(missing.status).toBe(404);
    expect(update.status).toBe(404);
    expect(removed.status).toBe(404);
  });

  it("does not reattach reviews when the highest id is reused", async () => {
    const original = await api<Review[]>(
      server.base,
      "/reviews?restaurant_id=10"
    );
    expect(original.status).toBe(200);
    expect(original.body.length).toBeGreaterThan(0);
    const oldIds = new Set(original.body.map((review) => review.id));

    const others = await api<Review[]>(server.base, "/reviews");
    const kept = others.body.filter((review) => review.restaurant_id !== 10);

    const deleted = await api(server.base, "/restaurants/10", {
      method: "DELETE"
    });
    expect(deleted.status).toBe(200);

    const orphaned = await api<Review[]>(
      server.base,
      "/reviews?restaurant_id=10"
    );
    expect(orphaned.body).toEqual([]);

    const created = await api<Restaurant>(server.base, "/restaurants", {
      method: "POST",
      body: { name: "Replacement" }
    });
    expect(created.status).toBe(201);
    expect(created.body.id).toBe(10);
    expect(created.body.name).toBe("Replacement");

    const reattached = await api<Review[]>(
      server.base,
      `/reviews?restaurant_id=${created.body.id}`
    );
    expect(reattached.body).toEqual([]);

    const remaining = await api<Review[]>(server.base, "/reviews");
    expect(remaining.body.filter((review) => oldIds.has(review.id))).toEqual(
      []
    );
    expect(
      remaining.body.filter((review) => review.restaurant_id !== 10)
    ).toEqual(kept);
  });
});

describe("review creation", () => {
  let server: TestServer;

  beforeEach(async () => {
    server = await startServer();
  });

  afterEach(async () => {
    await server.close();
  });

  it("creates a review for an existing restaurant", async () => {
    const result = await api<Review>(server.base, "/reviews", {
      method: "POST",
      body: {
        restaurant_id: 1,
        name: "Ada",
        rating: 5,
        comments: "Great!"
      }
    });

    expect(result.status).toBe(201);
    expect(result.body.restaurant_id).toBe(1);
    expect(result.body.name).toBe("Ada");
    expect(result.body.rating).toBe(5);
    expect(result.body.comments).toBe("Great!");
  });

  it("allows a review with no rating", async () => {
    const result = await api<Review>(server.base, "/reviews", {
      method: "POST",
      body: { restaurant_id: 1, name: "Ada" }
    });

    expect(result.status).toBe(201);
    expect(result.body.rating).toBeNull();
  });

  it.each([
    [null, "Bad request"],
    [[], "Request body must be a JSON object"],
    ["abc", "Bad request"],
    [42, "Bad request"]
  ])("returns 400 when the JSON body is %j", async (body, error) => {
    const before = await api<Review[]>(server.base, "/reviews");
    const result = await api<{ error: string }>(server.base, "/reviews", {
      method: "POST",
      body
    });
    const after = await api<Review[]>(server.base, "/reviews");

    expect(result.status).toBe(400);
    expect(result.body.error).toBe(error);
    expect(after.body).toEqual(before.body);
  });

  it.each(["abc", 1.5, true, 0, -3])(
    "rejects restaurant_id %s without saving a review",
    async (restaurantId) => {
      const before = await api<Review[]>(server.base, "/reviews");
      const result = await api(server.base, "/reviews", {
        method: "POST",
        body: { restaurant_id: restaurantId, name: "Ada", rating: 4 }
      });
      const after = await api<Review[]>(server.base, "/reviews");

      expect(result.status).toBe(400);
      expect(after.body).toEqual(before.body);
    }
  );

  it("rejects an unknown restaurant id", async () => {
    const before = await api<Review[]>(server.base, "/reviews");
    const result = await api(server.base, "/reviews", {
      method: "POST",
      body: { restaurant_id: 99999, name: "Ada", rating: 4 }
    });
    const after = await api<Review[]>(server.base, "/reviews");

    expect(result.status).toBe(404);
    expect(after.body).toEqual(before.body);
  });

  it.each(["", "   ", 12])("rejects name %s", async (name) => {
    const result = await api(server.base, "/reviews", {
      method: "POST",
      body: { restaurant_id: 1, name, rating: 4 }
    });
    expect(result.status).toBe(400);
  });

  it.each([0, 6, 1.5, "5", -1])("rejects rating %s", async (rating) => {
    const before = await api<Review[]>(server.base, "/reviews");
    const result = await api(server.base, "/reviews", {
      method: "POST",
      body: { restaurant_id: 1, name: "Ada", rating }
    });
    const after = await api<Review[]>(server.base, "/reviews");

    expect(result.status).toBe(400);
    expect(after.body).toEqual(before.body);
  });

  it.each([1, 5])("accepts rating %s", async (rating) => {
    const result = await api<Review>(server.base, "/reviews", {
      method: "POST",
      body: { restaurant_id: 1, name: "Ada", rating }
    });

    expect(result.status).toBe(201);
    expect(result.body.rating).toBe(rating);
  });
});
