(() => {
  const key = "vade.theme";
  const valid = new Set(["system", "light", "dark"]);
  let mode = "system";
  try {
    const cached = localStorage.getItem(key);
    if (valid.has(cached)) mode = cached;
  } catch {}
  const prefersDark = globalThis.matchMedia?.("(prefers-color-scheme: dark)")?.matches === true;
  const resolved = mode === "system" ? (prefersDark ? "dark" : "light") : mode;
  const root = document.documentElement;
  root.dataset.themePreference = mode;
  root.dataset.theme = resolved;
  root.style.colorScheme = resolved;
})();
