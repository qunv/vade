// Port of extension/chrome/lib/i18n.js without the DOM/chrome.storage wiring;
// React binds it through ui/i18n. Missing keys fall back to English, then to the key.
import { EN_LOCALE } from "./locales/en";
import { VI_LOCALE } from "./locales/vi";
import type { I18n, LocaleCatalog, LocalePreference, Message, MessageParams, PluralMessage, UiLocale } from "./types";

export const DEFAULT_UI_LOCALE: UiLocale = "en";
const CATALOGS: Readonly<Record<UiLocale, LocaleCatalog>> = Object.freeze({ en: EN_LOCALE, vi: VI_LOCALE });
export const SUPPORTED_UI_LOCALES = Object.freeze(Object.keys(CATALOGS) as UiLocale[]);

export function normalizeLocalePreference(value: unknown): LocalePreference {
  const raw = String(value ?? "").trim();
  if (!raw || raw.toLowerCase() === "system") return "system";
  return supportedLocale(raw) ?? "system";
}

export function resolveLocale(preference: LocalePreference, browserLocales: readonly string[] = []): UiLocale {
  if (preference !== "system") return preference;
  for (const candidate of browserLocales) {
    const matched = supportedLocale(candidate);
    if (matched) return matched;
  }
  return DEFAULT_UI_LOCALE;
}

export function createI18n(locale: UiLocale): I18n {
  const catalog = CATALOGS[locale];
  const pluralRules = new Intl.PluralRules(locale);
  return Object.freeze({
    locale,
    dir: catalog.dir,
    t(key: string, params: MessageParams = {}) {
      const entry = messageEntry(locale, key);
      if (typeof entry === "string") return interpolate(entry, params);
      if (entry) return interpolate(entry.other ?? firstMessage(entry) ?? key, params);
      return key;
    },
    plural(key: string, count: number, params: MessageParams = {}) {
      const entry = messageEntry(locale, key);
      const fallback = EN_LOCALE.messages[key];
      const category = pluralRules.select(count);
      const template =
        pluralTemplate(entry, category) ??
        pluralTemplate(fallback, category) ??
        (typeof entry === "string" ? entry : undefined) ??
        (typeof fallback === "string" ? fallback : undefined) ??
        key;
      return interpolate(template, { ...params, count });
    },
    formatNumber(value: number, options: Intl.NumberFormatOptions = {}) {
      return new Intl.NumberFormat(locale, options).format(value);
    },
    formatDate(value: Date | string | number, options: Intl.DateTimeFormatOptions = { dateStyle: "medium" }) {
      const date = value instanceof Date ? value : new Date(value);
      return Number.isFinite(date.getTime()) ? new Intl.DateTimeFormat(locale, options).format(date) : "";
    },
  });
}

/** Every key the app may render, for tests and tooling. */
export function catalogKeys(locale: UiLocale): string[] {
  return Object.keys(CATALOGS[locale].messages);
}

function messageEntry(locale: UiLocale, key: string): Message | undefined {
  return CATALOGS[locale].messages[key] ?? EN_LOCALE.messages[key];
}

function pluralTemplate(entry: Message | undefined, category: Intl.LDMLPluralRule): string | undefined {
  if (!entry || typeof entry === "string") return undefined;
  return entry[category] ?? entry.other ?? firstMessage(entry);
}

function firstMessage(entry: PluralMessage): string | undefined {
  return Object.values(entry).find((value): value is string => typeof value === "string");
}

function interpolate(template: string, params: MessageParams): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match,
  );
}

function supportedLocale(value: string): UiLocale | undefined {
  const raw = value.trim().replace(/_/g, "-");
  if (!raw) return undefined;
  let language: string;
  try {
    language = new Intl.Locale(raw).language.toLowerCase();
  } catch {
    language = raw.toLowerCase().split("-")[0] ?? "";
  }
  return Object.prototype.hasOwnProperty.call(CATALOGS, language) ? (language as UiLocale) : undefined;
}
