// Applies the cached theme before first paint (classic script, no inline JS under CSP).
// Keep the key in sync with THEME_CACHE_KEY in src/core/theme/theme.ts.
(() => {
  const key = "vade.theme";
  const valid = new Set(["system", "light", "dark"]);
  let mode = "system";
  try {
    const cached = localStorage.getItem(key);
    if (valid.has(cached)) mode = cached;
  } catch {
    // Storage may be blocked; fall back to the system theme.
  }
  const prefersDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches === true;
  const resolved = mode === "system" ? (prefersDark ? "dark" : "light") : mode;
  const root = document.documentElement;
  root.dataset.themePreference = mode;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
})();
