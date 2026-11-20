// Extension device settings, stored under the legacy `settings` key so an upgrade from
// the vanilla extension keeps the user's choices. Ported from extension/chrome/lib/settings.js.
import { normalizeSettings, type AppSettings } from "../settings/settings";

export const EXTENSION_SETTINGS_KEY = "settings";
// Build-time constant: http://localhost:18081 in dev/tests, the release API URL in release builds.
export const DEFAULT_API_BASE_URL: string = __VADE_DEFAULT_API_URL__;

export interface ExtensionSettings extends AppSettings {
  readonly apiBaseUrl: string;
  readonly savePageUrl: boolean;
  readonly savePageTitle: boolean;
  readonly saveContext: boolean;
  readonly smartCaptureEnabled: boolean;
}

export const DEFAULT_EXTENSION_SETTINGS: ExtensionSettings = Object.freeze({
  ...normalizeSettings({}),
  apiBaseUrl: DEFAULT_API_BASE_URL,
  savePageUrl: true,
  savePageTitle: true,
  saveContext: true,
  smartCaptureEnabled: false,
});

export class InvalidApiBaseUrlError extends Error {
  constructor() {
    super("API URL must use HTTPS, except localhost development URLs");
    this.name = "InvalidApiBaseUrlError";
  }
}

/** HTTPS only, except http://localhost and http://127.0.0.1 for development. */
export function normalizeApiBaseUrl(value: unknown): string {
  let url: URL;
  try {
    url = new URL(String(value ?? "").trim());
  } catch {
    throw new InvalidApiBaseUrlError();
  }
  const localhost = url.hostname === "localhost" || url.hostname === "127.0.0.1";
  if (url.protocol !== "https:" && !(url.protocol === "http:" && localhost)) throw new InvalidApiBaseUrlError();
  if (url.username || url.password) throw new InvalidApiBaseUrlError();
  url.pathname = url.pathname.replace(/\/$/, "");
  url.search = "";
  url.hash = "";
  return url.toString().replace(/\/$/, "");
}

/** Host permission pattern Chrome must grant before the worker may call this API. */
export function permissionPatternForBaseUrl(apiBaseUrl: string): string {
  return `${new URL(normalizeApiBaseUrl(apiBaseUrl)).origin}/*`;
}

/** Lenient read: anything malformed falls back to its default instead of breaking the popup. */
export function normalizeExtensionSettings(raw: unknown): ExtensionSettings {
  const value = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
  let apiBaseUrl = DEFAULT_API_BASE_URL;
  try {
    apiBaseUrl = normalizeApiBaseUrl(value.apiBaseUrl ?? DEFAULT_API_BASE_URL);
  } catch {
    // keep the default
  }
  return {
    ...normalizeSettings(value),
    apiBaseUrl,
    savePageUrl: value.savePageUrl !== false,
    savePageTitle: value.savePageTitle !== false,
    saveContext: value.saveContext !== false,
    smartCaptureEnabled: value.smartCaptureEnabled === true,
  };
}

/** Strict write: an invalid API URL is rejected rather than silently replaced. */
export function mergeExtensionSettings(
  current: ExtensionSettings,
  patch: Partial<ExtensionSettings>,
): ExtensionSettings {
  const apiBaseUrl = patch.apiBaseUrl === undefined ? current.apiBaseUrl : normalizeApiBaseUrl(patch.apiBaseUrl);
  return normalizeExtensionSettings({ ...current, ...patch, apiBaseUrl });
}
