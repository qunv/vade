// Ported from extension/chrome/lib/theme.js. public/theme-init.js applies the
// cached mode before first paint; keep THEME_CACHE_KEY in sync with it.
export const THEME_MODES = Object.freeze(["system", "light", "dark"] as const);
export type ThemeMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = "light" | "dark";
export const THEME_CACHE_KEY = "vade.theme";

export function normalizeThemeMode(value: unknown): ThemeMode {
  const mode = String(value ?? "")
    .trim()
    .toLowerCase();
  return (THEME_MODES as readonly string[]).includes(mode) ? (mode as ThemeMode) : "system";
}

export function resolveTheme(mode: ThemeMode, prefersDark: boolean): ResolvedTheme {
  if (mode === "system") return prefersDark ? "dark" : "light";
  return mode;
}
