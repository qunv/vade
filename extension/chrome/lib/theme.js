import { STORAGE } from "./constants.js";

export const THEME_MODES = Object.freeze(["system", "light", "dark"]);
export const THEME_CACHE_KEY = "vade.theme";

export function normalizeThemeMode(value) {
  const mode = String(value || "").trim().toLowerCase();
  return THEME_MODES.includes(mode) ? mode : "system";
}

export function resolveTheme(mode, prefersDark = false) {
  const normalized = normalizeThemeMode(mode);
  if (normalized === "system") return prefersDark ? "dark" : "light";
  return normalized;
}

export function applyThemeMode(mode, options = {}) {
  const root = options.root || globalThis.document?.documentElement;
  const media = options.media || globalThis.matchMedia?.("(prefers-color-scheme: dark)");
  const cache = options.cache === undefined ? globalThis.localStorage : options.cache;
  const normalized = normalizeThemeMode(mode);
  const resolved = resolveTheme(normalized, Boolean(media?.matches));
  if (root) {
    root.dataset.themePreference = normalized;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
  }
  try { cache?.setItem?.(THEME_CACHE_KEY, normalized); } catch {}
  return { mode: normalized, resolved };
}

export async function initializeTheme(options = {}) {
  const storage = options.storage || globalThis.chrome?.storage?.local;
  const storageEvents = options.storageEvents || globalThis.chrome?.storage?.onChanged;
  const root = options.root || globalThis.document?.documentElement;
  const media = options.media || globalThis.matchMedia?.("(prefers-color-scheme: dark)");
  const cache = options.cache === undefined ? globalThis.localStorage : options.cache;

  let mode = normalizeThemeMode(options.mode);
  if (storage?.get) {
    try {
      const stored = await storage.get(STORAGE.SETTINGS);
      mode = normalizeThemeMode(stored?.[STORAGE.SETTINGS]?.themeMode);
    } catch {}
  }
  applyThemeMode(mode, { root, media, cache });

  const handleSystemTheme = () => {
    if ((root?.dataset?.themePreference || mode) !== "system") return;
    applyThemeMode("system", { root, media, cache });
  };
  media?.addEventListener?.("change", handleSystemTheme);

  const handleStorageChange = (changes, areaName) => {
    if (areaName && areaName !== "local") return;
    const next = changes?.[STORAGE.SETTINGS]?.newValue;
    if (!next) return;
    mode = normalizeThemeMode(next.themeMode);
    applyThemeMode(mode, { root, media, cache });
  };
  storageEvents?.addListener?.(handleStorageChange);

  return {
    mode,
    resolved: root?.dataset?.theme || resolveTheme(mode, Boolean(media?.matches)),
    destroy() {
      media?.removeEventListener?.("change", handleSystemTheme);
      storageEvents?.removeListener?.(handleStorageChange);
    }
  };
}
