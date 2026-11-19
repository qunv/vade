import { describe, expect, it, vi } from "vitest";
import { createWebKvStore } from "./kv";
import { createWebSettingsStore } from "./settings";

describe("web settings", () => {
  it("normalizes, persists and notifies", () => {
    const storage = window.localStorage;
    storage.clear();
    const store = createWebSettingsStore(createWebKvStore(storage), storage);
    expect(store.get()).toMatchObject({ themeMode: "system", uiLocale: "system" });

    const listener = vi.fn();
    store.subscribe(listener);
    store.save({ themeMode: "dark", uiLocale: "vi" });
    expect(listener).toHaveBeenCalledWith(expect.objectContaining({ themeMode: "dark", uiLocale: "vi" }));
    expect(storage.getItem("vade.theme")).toBe("dark");

    const reloaded = createWebSettingsStore(createWebKvStore(storage), storage);
    expect(reloaded.get()).toMatchObject({ themeMode: "dark", uiLocale: "vi" });
  });

  it("ignores corrupt or unknown values", () => {
    const storage = window.localStorage;
    storage.setItem("vade.settings", JSON.stringify({ themeMode: "neon", uiLocale: "fr", sourceLanguage: "<script>" }));
    const store = createWebSettingsStore(createWebKvStore(storage), storage);
    expect(store.get()).toEqual({
      themeMode: "system",
      uiLocale: "system",
      sourceLanguage: "en",
      translationLanguage: "vi",
    });
  });

  it("keeps working when storage throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    const kv = createWebKvStore(broken);
    kv.set("a", { b: 1 });
    expect(kv.get("a")).toEqual({ b: 1 });
    const store = createWebSettingsStore(kv, broken);
    expect(store.save({ themeMode: "light" }).themeMode).toBe("light");
  });
});
