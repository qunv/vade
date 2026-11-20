import { describe, expect, it } from "vitest";
import {
  DEFAULT_API_BASE_URL,
  DEFAULT_EXTENSION_SETTINGS,
  InvalidApiBaseUrlError,
  mergeExtensionSettings,
  normalizeApiBaseUrl,
  normalizeExtensionSettings,
  permissionPatternForBaseUrl,
} from "./settings";

describe("extension settings", () => {
  it("keeps legacy values and fills defaults", () => {
    expect(
      normalizeExtensionSettings({
        apiBaseUrl: "https://api.vade.dev/",
        smartCaptureEnabled: true,
        saveContext: false,
      }),
    ).toEqual({
      ...DEFAULT_EXTENSION_SETTINGS,
      apiBaseUrl: "https://api.vade.dev",
      smartCaptureEnabled: true,
      saveContext: false,
    });
    expect(normalizeExtensionSettings(null)).toEqual(DEFAULT_EXTENSION_SETTINGS);
  });

  it("falls back to the default API URL when the stored one is unsafe", () => {
    expect(normalizeExtensionSettings({ apiBaseUrl: "http://evil.example" }).apiBaseUrl).toBe(DEFAULT_API_BASE_URL);
  });

  it("accepts HTTPS or local development API URLs only", () => {
    expect(normalizeApiBaseUrl(" http://127.0.0.1:18081/?x=1#y ")).toBe("http://127.0.0.1:18081");
    expect(() => normalizeApiBaseUrl("http://api.vade.dev")).toThrow(InvalidApiBaseUrlError);
    expect(() => normalizeApiBaseUrl("https://user:pw@api.vade.dev")).toThrow(InvalidApiBaseUrlError);
    expect(() => normalizeApiBaseUrl("not a url")).toThrow(InvalidApiBaseUrlError);
    expect(permissionPatternForBaseUrl("https://api.vade.dev/v1/")).toBe("https://api.vade.dev/*");
  });

  it("rejects an invalid API URL on save instead of replacing it", () => {
    expect(() => mergeExtensionSettings(DEFAULT_EXTENSION_SETTINGS, { apiBaseUrl: "ftp://x" })).toThrow(
      InvalidApiBaseUrlError,
    );
    expect(mergeExtensionSettings(DEFAULT_EXTENSION_SETTINGS, { themeMode: "dark" }).themeMode).toBe("dark");
  });
});
