import test from "node:test";
import assert from "node:assert/strict";
import { applyThemeMode, initializeTheme, normalizeThemeMode, resolveTheme } from "../lib/theme.js";

test("theme modes normalize and resolve predictably", () => {
  assert.equal(normalizeThemeMode("DARK"), "dark");
  assert.equal(normalizeThemeMode("light"), "light");
  assert.equal(normalizeThemeMode("unknown"), "system");
  assert.equal(resolveTheme("system", false), "light");
  assert.equal(resolveTheme("system", true), "dark");
  assert.equal(resolveTheme("light", true), "light");
  assert.equal(resolveTheme("dark", false), "dark");
});

test("applyThemeMode updates semantic root state and cache", () => {
  const root = { dataset: {}, style: {} };
  const cache = new Map();
  const storageLike = { setItem(key, value) { cache.set(key, value); } };
  const state = applyThemeMode("dark", { root, media: { matches: false }, cache: storageLike });
  assert.deepEqual(state, { mode: "dark", resolved: "dark" });
  assert.equal(root.dataset.themePreference, "dark");
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.style.colorScheme, "dark");
  assert.equal(cache.get("vade.theme"), "dark");
});

test("system theme follows OS changes while explicit overrides stay fixed", async () => {
  const root = { dataset: {}, style: {} };
  const cache = { setItem() {} };
  let mediaListener = null;
  const media = {
    matches: false,
    addEventListener(_name, listener) { mediaListener = listener; },
    removeEventListener() {}
  };
  let storageListener = null;
  const storageEvents = { addListener(listener) { storageListener = listener; }, removeListener() {} };
  const storage = { async get() { return { settings: { themeMode: "system" } }; } };
  await initializeTheme({ storage, storageEvents, root, media, cache });
  assert.equal(root.dataset.theme, "light");
  media.matches = true;
  mediaListener();
  assert.equal(root.dataset.theme, "dark");
  storageListener({ settings: { newValue: { themeMode: "light" } } }, "local");
  assert.equal(root.dataset.theme, "light");
  media.matches = true;
  mediaListener();
  assert.equal(root.dataset.theme, "light");
});
