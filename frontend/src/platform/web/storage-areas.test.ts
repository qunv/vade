import { describe, expect, it } from "vitest";
import { scopedStorageArea } from "../../core/storage-area";
import { createIndexedDbArea, createWebStorageArea } from "./storage-areas";

describe("web storage areas", () => {
  it("round-trips JSON through sessionStorage under a prefix", async () => {
    window.sessionStorage.clear();
    window.sessionStorage.setItem("other", "untouched");
    const area = createWebStorageArea(window.sessionStorage, "vade.study.");
    await area.set({ a: { n: 1 }, b: [2] });
    expect(await area.get(null)).toStrictEqual({ a: { n: 1 }, b: [2] });
    expect(await area.get(["a", "missing"])).toStrictEqual({ a: { n: 1 } });
    await area.remove("a");
    expect(await area.get(null)).toStrictEqual({ b: [2] });
    expect(window.sessionStorage.getItem("other")).toBe("untouched");
  });

  it("keeps each user's data apart", async () => {
    window.sessionStorage.clear();
    const shared = createWebStorageArea(window.sessionStorage, "vade.");
    const ann = scopedStorageArea(shared, "user:ann:");
    const bob = scopedStorageArea(shared, "user:bob:");
    await ann.set({ reviewOutbox: 1 });
    await bob.set({ reviewOutbox: 2 });
    expect(await ann.get(null)).toStrictEqual({ reviewOutbox: 1 });
    expect(await bob.get("reviewOutbox")).toStrictEqual({ reviewOutbox: 2 });
    await ann.remove("reviewOutbox");
    expect(await bob.get(null)).toStrictEqual({ reviewOutbox: 2 });
  });

  it("falls back to memory without IndexedDB", async () => {
    const area = createIndexedDbArea(undefined);
    await area.set({ k: { v: true } });
    expect(await area.get(null)).toStrictEqual({ k: { v: true } });
  });
});
