import { useEffect, useSyncExternalStore } from "react";
import { resolveTheme } from "../core/theme/theme";
import { useSettings } from "./settings";

const DARK_QUERY = "(prefers-color-scheme: dark)";

function subscribeToSystemTheme(onChange: () => void) {
  const media = window.matchMedia?.(DARK_QUERY);
  media?.addEventListener("change", onChange);
  return () => media?.removeEventListener("change", onChange);
}

const prefersDark = () => window.matchMedia?.(DARK_QUERY).matches ?? false;

/** Mirrors public/theme-init.js: keeps <html data-theme> in sync with the setting and the OS. */
export function ThemeSync() {
  const [{ themeMode }] = useSettings();
  const systemDark = useSyncExternalStore(subscribeToSystemTheme, prefersDark, () => false);
  useEffect(() => {
    const root = document.documentElement;
    const resolved = resolveTheme(themeMode, systemDark);
    root.dataset.themePreference = themeMode;
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;
  }, [themeMode, systemDark]);
  return null;
}
