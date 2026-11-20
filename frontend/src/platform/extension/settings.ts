import {
  EXTENSION_SETTINGS_KEY,
  mergeExtensionSettings,
  normalizeExtensionSettings,
  type ExtensionSettings,
} from "../../core/extension/settings";
import type { SettingsStore } from "../../core/ports";
import type { AppSettings } from "../../core/settings/settings";
import type { StorageArea } from "../../core/storage-area";

export interface ExtensionSettingsStore extends SettingsStore {
  getExtension(): ExtensionSettings;
  /** Validates and persists; rejects an invalid API URL. */
  saveExtension(patch: Partial<ExtensionSettings>): Promise<ExtensionSettings>;
}

type StorageChange = Record<string, { newValue?: unknown }>;
type ChangeEvent = {
  addListener(listener: (changes: StorageChange, area: string) => void): void;
  removeListener(listener: (changes: StorageChange, area: string) => void): void;
};

export async function loadExtensionSettings(area: StorageArea = chrome.storage.local): Promise<ExtensionSettings> {
  const stored = await area.get(EXTENSION_SETTINGS_KEY);
  return normalizeExtensionSettings(stored[EXTENSION_SETTINGS_KEY]);
}

export async function saveExtensionSettings(
  patch: Partial<ExtensionSettings>,
  area: StorageArea = chrome.storage.local,
): Promise<ExtensionSettings> {
  const next = mergeExtensionSettings(await loadExtensionSettings(area), patch);
  await area.set({ [EXTENSION_SETTINGS_KEY]: next });
  return next;
}

/**
 * Synchronous SettingsStore for React (theme, locale) over chrome.storage.local.
 * Load the initial value with loadExtensionSettings() before rendering. Changes
 * made elsewhere (another popup, the worker) arrive through storage.onChanged.
 */
export function createExtensionSettingsStore(
  initial: ExtensionSettings,
  area: StorageArea = chrome.storage.local,
  onChanged: ChangeEvent = chrome.storage.onChanged,
): ExtensionSettingsStore {
  let current = initial;
  const listeners = new Set<(settings: AppSettings) => void>();
  const publish = (next: ExtensionSettings) => {
    current = next;
    for (const listener of listeners) listener(current);
  };
  const handleChange = (changes: StorageChange, areaName: string) => {
    const change = changes[EXTENSION_SETTINGS_KEY];
    if (areaName === "local" && change) publish(normalizeExtensionSettings(change.newValue));
  };
  onChanged.addListener(handleChange);
  return {
    get: () => current,
    getExtension: () => current,
    save(patch) {
      const next = mergeExtensionSettings(current, patch);
      publish(next);
      void area.set({ [EXTENSION_SETTINGS_KEY]: next });
      return next;
    },
    async saveExtension(patch) {
      const next = mergeExtensionSettings(current, patch);
      await area.set({ [EXTENSION_SETTINGS_KEY]: next });
      publish(next);
      return next;
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}
