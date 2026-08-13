import { EN_LOCALE } from "../locales/en.js";
import { VI_LOCALE } from "../locales/vi.js";
import { STORAGE } from "./constants.js";

export const DEFAULT_UI_LOCALE = "en";
export const SYSTEM_UI_LOCALE = "system";

const CATALOGS = Object.freeze({ en: EN_LOCALE, vi: VI_LOCALE });
export const SUPPORTED_UI_LOCALES = Object.freeze(Object.keys(CATALOGS));

export function normalizeLocalePreference(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.toLowerCase() === SYSTEM_UI_LOCALE) return SYSTEM_UI_LOCALE;
  return supportedLocale(raw) || SYSTEM_UI_LOCALE;
}

export function resolveLocale(preference = SYSTEM_UI_LOCALE, browserLocales = defaultBrowserLocales()) {
  const raw = String(preference || "").trim();
  if (raw && raw.toLowerCase() !== SYSTEM_UI_LOCALE) return supportedLocale(raw) || DEFAULT_UI_LOCALE;
  for (const candidate of Array.isArray(browserLocales) ? browserLocales : [browserLocales]) {
    const matched = supportedLocale(candidate);
    if (matched) return matched;
  }
  return DEFAULT_UI_LOCALE;
}

export function localeDirection(locale) {
  return CATALOGS[supportedLocale(locale) || DEFAULT_UI_LOCALE]?.dir || "ltr";
}

export function applyDocumentLocale(locale, root = globalThis.document?.documentElement) {
  const resolved = supportedLocale(locale) || DEFAULT_UI_LOCALE;
  if (!root) return resolved;
  root.lang = resolved;
  root.dir = localeDirection(resolved);
  if (root.dataset) root.dataset.uiLocale = resolved;
  return resolved;
}

let activeI18n = null;

export function getI18n() {
  return activeI18n || (activeI18n = createI18n({ root: null }));
}

export async function initializeI18n(options = {}) {
  const storage = options.storage || globalThis.chrome?.storage?.local;
  const storageEvents = options.storageEvents || globalThis.chrome?.storage?.onChanged;
  const root = options.root || globalThis.document?.documentElement;
  const browserLocales = options.browserLocales || defaultBrowserLocales();
  let preference = normalizeLocalePreference(options.preference);
  if (storage?.get) {
    try {
      const stored = await storage.get(STORAGE.SETTINGS);
      preference = normalizeLocalePreference(stored?.[STORAGE.SETTINGS]?.uiLocale);
    } catch {}
  }
  activeI18n = createI18n({ preference, browserLocales, root });
  localizeDocument(options.documentRoot || globalThis.document, activeI18n);

  const handleStorageChange = (changes, areaName) => {
    if (areaName && areaName !== "local") return;
    const next = changes?.[STORAGE.SETTINGS]?.newValue;
    if (!next) return;
    const previousLocale = activeI18n.locale;
    preference = normalizeLocalePreference(next.uiLocale);
    activeI18n = createI18n({ preference, browserLocales, root });
    localizeDocument(options.documentRoot || globalThis.document, activeI18n);
    if (activeI18n.locale !== previousLocale) options.onChange?.(activeI18n);
  };
  storageEvents?.addListener?.(handleStorageChange);

  return {
    get locale() { return activeI18n.locale; },
    get preference() { return preference; },
    get i18n() { return activeI18n; },
    destroy() { storageEvents?.removeListener?.(handleStorageChange); }
  };
}

export function localizeDocument(root = globalThis.document, i18n = getI18n()) {
  if (!root?.querySelectorAll || !i18n) return;
  for (const element of root.querySelectorAll("[data-i18n]")) element.textContent = i18n.t(element.dataset.i18n);
  for (const element of root.querySelectorAll("[data-i18n-placeholder]")) element.setAttribute("placeholder", i18n.t(element.dataset.i18nPlaceholder));
  for (const element of root.querySelectorAll("[data-i18n-title]")) element.setAttribute("title", i18n.t(element.dataset.i18nTitle));
  for (const element of root.querySelectorAll("[data-i18n-aria-label]")) element.setAttribute("aria-label", i18n.t(element.dataset.i18nAriaLabel));
}

export function createI18n({ preference = SYSTEM_UI_LOCALE, browserLocales = defaultBrowserLocales(), root = globalThis.document?.documentElement } = {}) {
  const locale = resolveLocale(preference, browserLocales);
  const dir = localeDirection(locale);
  const pluralRules = new Intl.PluralRules(locale);
  applyDocumentLocale(locale, root);

  return Object.freeze({
    locale,
    dir,
    t(key, params = {}) {
      const entry = messageEntry(locale, key);
      if (typeof entry === "string") return interpolate(entry, params);
      if (entry && typeof entry === "object") return interpolate(entry.other || firstMessage(entry) || key, params);
      return key;
    },
    plural(key, count, params = {}) {
      const entry = messageEntry(locale, key);
      const category = pluralRules.select(Number(count));
      const fallbackEntry = EN_LOCALE.messages[key];
      let template = null;
      if (entry && typeof entry === "object") template = entry[category] || entry.other || firstMessage(entry);
      if (!template && fallbackEntry && typeof fallbackEntry === "object") template = fallbackEntry[category] || fallbackEntry.other || firstMessage(fallbackEntry);
      if (!template && typeof entry === "string") template = entry;
      if (!template && typeof fallbackEntry === "string") template = fallbackEntry;
      return interpolate(template || key, { ...params, count });
    },
    formatNumber(value, options = {}) {
      return new Intl.NumberFormat(locale, options).format(value);
    },
    formatDate(value, options = { dateStyle: "medium" }) {
      const date = asDate(value);
      return date ? new Intl.DateTimeFormat(locale, options).format(date) : "";
    },
    formatWeekday(value, options = { weekday: "short" }) {
      const date = asDate(value);
      return date ? new Intl.DateTimeFormat(locale, options).format(date) : "";
    }
  });
}

function messageEntry(locale, key) {
  return CATALOGS[locale]?.messages?.[key] ?? EN_LOCALE.messages[key];
}

function firstMessage(entry) {
  return Object.values(entry || {}).find((value) => typeof value === "string") || "";
}

function interpolate(template, params) {
  return String(template).replace(/\{([a-zA-Z0-9_]+)\}/g, (match, name) => (
    Object.prototype.hasOwnProperty.call(params, name) ? String(params[name]) : match
  ));
}

function supportedLocale(value) {
  const raw = String(value || "").trim().replace(/_/g, "-");
  if (!raw) return "";
  let language = "";
  try {
    language = new Intl.Locale(raw).language.toLowerCase();
  } catch {
    language = raw.toLowerCase().split("-")[0];
  }
  return Object.prototype.hasOwnProperty.call(CATALOGS, language) ? language : "";
}

function defaultBrowserLocales() {
  if (Array.isArray(globalThis.navigator?.languages) && globalThis.navigator.languages.length) return globalThis.navigator.languages;
  return globalThis.navigator?.language ? [globalThis.navigator.language] : [];
}

function asDate(value) {
  if (value instanceof Date) return Number.isFinite(value.getTime()) ? value : null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
