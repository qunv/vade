import { normalizeLocalePreference } from "../i18n/i18n";
import type { LocalePreference } from "../i18n/types";
import { normalizeThemeMode, type ThemeMode } from "../theme/theme";

/** Per-device preferences. Never contains tokens or other secrets. */
export interface AppSettings {
  readonly themeMode: ThemeMode;
  readonly uiLocale: LocalePreference;
  readonly sourceLanguage: string;
  readonly translationLanguage: string;
}

export const DEFAULT_SETTINGS: AppSettings = Object.freeze({
  themeMode: "system",
  uiLocale: "system",
  sourceLanguage: "en",
  translationLanguage: "vi",
});

export function normalizeSettings(raw: unknown): AppSettings {
  const value = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  const language = (input: unknown, fallback: string) =>
    typeof input === "string" && /^[a-z]{2,3}$/.test(input) ? input : fallback;
  return {
    themeMode: normalizeThemeMode(value.themeMode),
    uiLocale: normalizeLocalePreference(value.uiLocale),
    sourceLanguage: language(value.sourceLanguage, DEFAULT_SETTINGS.sourceLanguage),
    translationLanguage: language(value.translationLanguage, DEFAULT_SETTINGS.translationLanguage),
  };
}
