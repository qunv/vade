import { useCallback, useSyncExternalStore } from "react";
import type { AppSettings } from "../core/settings/settings";
import { usePlatform } from "./PlatformContext";

export function useSettings(): [AppSettings, (patch: Partial<AppSettings>) => void] {
  const { settings } = usePlatform();
  const value = useSyncExternalStore(settings.subscribe, settings.get, settings.get);
  const save = useCallback((patch: Partial<AppSettings>) => void settings.save(patch), [settings]);
  return [value, save];
}
