import { beforeEach, describe, expect, it } from "vitest";
import { deleteItem, deleteItems, getItem, getItems, writeItem } from "./utils";

const STORE = "restaurants";

beforeEach(async () => {
  await deleteItems(STORE);
  await deleteItems("reviews");
  await deleteItems("sync-reviews");
});

// ---------------------------------------------------------------------------
// writeItem / getItem
// ---------------------------------------------------------------------------

describe("writeItem / getItem", () => {
  it("stores and retrieves an item by numeric id", async () => {
    const restaurant = {
      id: 1,
      name: "Tacos El Gordo",
      neighborhood: "Manhattan"
    };
    await writeItem(STORE, restaurant);
    const result = await getItem(STORE, 1);
    expect(result).toEqual(restaurant);
  });

  it("getItem coerces a string id to number", async () => {
    await writeItem(STORE, { id: 7, name: "Pasta Palace" });
    const result = await getItem(STORE, "7");
    expect(result).toEqual({ id: 7, name: "Pasta Palace" });
  });

  it("writeItem overwrites an existing item (put semantics)", async () => {
    await writeItem(STORE, { id: 1, name: "Original" });
    await writeItem(STORE, { id: 1, name: "Updated" });
    const result = await getItem(STORE, 1);
    expect(result?.name).toBe("Updated");
  });

  it("returns undefined for a missing key", async () => {
    const result = await getItem(STORE, 999);
    expect(result).toBeUndefined();
  });
});

// ---------------------------------------------------------------------------
// getItems
// ---------------------------------------------------------------------------

describe("getItems", () => {
  it("returns an empty array for an empty store", async () => {
    const result = await getItems(STORE);
    expect(result).toEqual([]);
  });

  it("returns all stored items", async () => {
    await writeItem(STORE, { id: 1, name: "A" });
    await writeItem(STORE, { id: 2, name: "B" });
    const result = await getItems(STORE);
    expect(result).toHaveLength(2);
    expect(result.map((r) => r.id)).toEqual(expect.arrayContaining([1, 2]));
  });
});

// ---------------------------------------------------------------------------
// deleteItem
// ---------------------------------------------------------------------------

describe("deleteItem", () => {
  it("removes only the targeted item", async () => {
    await writeItem(STORE, { id: 1, name: "Keep" });
    await writeItem(STORE, { id: 2, name: "Remove" });
    await deleteItem(STORE, 2);
    const result = await getItems(STORE);
    expect(result).toHaveLength(1);
    expect(result[0]?.id).toBe(1);
  });

  it("is a no-op when the key does not exist", async () => {
    await writeItem(STORE, { id: 1, name: "A" });
    await deleteItem(STORE, 999);
    expect(await getItems(STORE)).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------
// deleteItems
// ---------------------------------------------------------------------------

describe("deleteItems", () => {
  it("clears all items from the store", async () => {
    await writeItem(STORE, { id: 1, name: "A" });
    await writeItem(STORE, { id: 2, name: "B" });
    await deleteItems(STORE);
    expect(await getItems(STORE)).toEqual([]);
  });

  it("is a no-op on an already-empty store", async () => {
    await expect(deleteItems(STORE)).resolves.not.toThrow();
  });
});
