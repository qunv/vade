import { describe, expect, it } from "vitest";
import { catalogKeys, createI18n, normalizeLocalePreference, resolveLocale } from "./i18n";
import { EN_LOCALE } from "./locales/en";
import { VI_LOCALE } from "./locales/vi";

describe("i18n catalogs", () => {
  it("keep identical key sets in en and vi", () => {
    const en = new Set(catalogKeys("en"));
    const vi = new Set(catalogKeys("vi"));
    expect([...en].filter((key) => !vi.has(key))).toEqual([]);
    expect([...vi].filter((key) => !en.has(key))).toEqual([]);
  });

  it("use the same plural shape and placeholders in both locales", () => {
    for (const [key, en] of Object.entries(EN_LOCALE.messages)) {
      const vi = VI_LOCALE.messages[key];
      expect(typeof vi, key).toBe(typeof en);
      const placeholders = (m: unknown) =>
        [...JSON.stringify(m).matchAll(/\{([a-zA-Z0-9_]+)\}/g)].map((x) => x[1]).sort();
      expect(new Set(placeholders(vi)), key).toEqual(new Set(placeholders(en)));
    }
  });
});

describe("createI18n", () => {
  it("translates, interpolates and falls back to the key", () => {
    const vi = createI18n("vi");
    expect(vi.t("auth.signIn")).toBe(VI_LOCALE.messages["auth.signIn"]);
    expect(vi.t("missing.key")).toBe("missing.key");
    expect(createI18n("en").t("home.dueReady", { count: 3 })).toBe(
      "{count} reviews are ready.".replace("{count}", "3"),
    );
  });

  it("selects plural forms", () => {
    const en = createI18n("en");
    expect(en.plural("home.dueReady", 1)).toBe("1 review is ready.");
    expect(en.plural("home.dueReady", 4)).toBe("4 reviews are ready.");
  });

  it("formats dates and rejects invalid ones", () => {
    const en = createI18n("en");
    expect(en.formatDate("2026-11-19T00:00:00Z", { timeZone: "UTC", dateStyle: "medium" })).toBe("Nov 19, 2026");
    expect(en.formatDate("not a date")).toBe("");
  });
});

describe("locale preference", () => {
  it("normalizes preferences", () => {
    expect(normalizeLocalePreference("vi-VN")).toBe("vi");
    expect(normalizeLocalePreference("fr")).toBe("system");
    expect(normalizeLocalePreference(undefined)).toBe("system");
  });

  it("resolves system preference from browser locales", () => {
    expect(resolveLocale("system", ["fr-FR", "vi-VN"])).toBe("vi");
    expect(resolveLocale("system", ["fr-FR"])).toBe("en");
    expect(resolveLocale("vi", ["en-US"])).toBe("vi");
  });
});

describe("focus area count", () => {
  it("uses the singular for one area in English", () => {
    const en = createI18n("en");
    expect(en.plural("mistakes.groupTitle", 1)).toBe("1 focus area");
    expect(en.plural("mistakes.groupTitle", 2)).toBe("2 focus areas");
    expect(createI18n("vi").plural("mistakes.groupTitle", 1)).toBe("1 điểm cần tập trung");
  });
});
