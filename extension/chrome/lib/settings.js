import { DEFAULT_SETTINGS, STORAGE } from "./constants.js";
import { normalizeThemeMode } from "./theme.js";
import { normalizeLocalePreference } from "./i18n.js";

export function normalizeApiBaseUrl(value) {
  const url = new URL(String(value || "").trim());
  const localhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localhost)) {
    throw new Error("API URL must use HTTPS, except localhost development URLs");
  }
  url.pathname = url.pathname.replace(/\/$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

export async function loadSettings(storage = chrome.storage.local) {
  const stored = await storage.get(STORAGE.SETTINGS);
  return { ...DEFAULT_SETTINGS, ...(stored[STORAGE.SETTINGS] || {}) };
}

export async function saveSettings(settings, storage = chrome.storage.local) {
  const stored = await storage.get(STORAGE.SETTINGS);
  const source = { ...DEFAULT_SETTINGS, ...(stored[STORAGE.SETTINGS] || {}), ...(settings || {}) };
  const next = {
    apiBaseUrl: normalizeApiBaseUrl(source.apiBaseUrl),
    sourceLanguage: String(source.sourceLanguage || "").trim().toLowerCase(),
    translationLanguage: String(source.translationLanguage || "").trim().toLowerCase(),
    savePageUrl: source.savePageUrl !== false,
    savePageTitle: source.savePageTitle !== false,
    saveContext: source.saveContext !== false,
    smartCaptureEnabled: source.smartCaptureEnabled === true,
    themeMode: normalizeThemeMode(source.themeMode),
    uiLocale: normalizeLocalePreference(source.uiLocale)
  };
  if (!next.sourceLanguage || !next.translationLanguage) {
    throw new Error("Source and translation languages are required");
  }
  await storage.set({ [STORAGE.SETTINGS]: next });
  return next;
}

export function permissionPatternForBaseUrl(apiBaseUrl) {
  const url = new URL(normalizeApiBaseUrl(apiBaseUrl));
  return `${url.origin}/*`;
}
