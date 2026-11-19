import type { KvStore, SettingsStore } from "../../core/ports";
import { normalizeSettings, type AppSettings } from "../../core/settings/settings";
import { THEME_CACHE_KEY } from "../../core/theme/theme";

const SETTINGS_KEY = "settings";

export function createWebSettingsStore(kv: KvStore, storage: Storage | undefined): SettingsStore {
  let current = normalizeSettings(kv.get(SETTINGS_KEY));
  const listeners = new Set<(settings: AppSettings) => void>();
  return {
    get: () => current,
    save(patch) {
      current = normalizeSettings({ ...current, ...patch });
      kv.set(SETTINGS_KEY, current);
      try {
        // theme-init.js reads this raw key before the bundle loads.
        storage?.setItem(THEME_CACHE_KEY, current.themeMode);
      } catch {
        // ignore
      }
      for (const listener of listeners) listener(current);
      return current;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
