import test from "node:test";
import assert from "node:assert/strict";
import {
  DEFAULT_UI_LOCALE,
  SYSTEM_UI_LOCALE,
  applyDocumentLocale,
  createI18n,
  localeDirection,
  normalizeLocalePreference,
  resolveLocale,
  initializeI18n,
  localizeDocument
} from "../lib/i18n.js";

test("locale preference normalization keeps system and supported base locales", () => {
  assert.equal(normalizeLocalePreference(undefined), SYSTEM_UI_LOCALE);
  assert.equal(normalizeLocalePreference(" SYSTEM "), SYSTEM_UI_LOCALE);
  assert.equal(normalizeLocalePreference("en-US"), "en");
  assert.equal(normalizeLocalePreference("vi_VN"), "vi");
  assert.equal(normalizeLocalePreference("fr-FR"), SYSTEM_UI_LOCALE);
});

test("system locale resolves browser preferences and falls back to English", () => {
  assert.equal(resolveLocale("system", ["fr-FR", "vi-VN", "en-US"]), "vi");
  assert.equal(resolveLocale("system", ["fr-FR"]), DEFAULT_UI_LOCALE);
  assert.equal(resolveLocale("fr-FR", ["vi-VN"]), DEFAULT_UI_LOCALE);
  assert.equal(resolveLocale("en-GB", ["vi-VN"]), "en");
});

test("runtime translation supports English fallback, named interpolation and plurals", () => {
  const en = createI18n({ preference: "en", browserLocales: [], root: null });
  assert.equal(en.t("common.save"), "Save");
  assert.equal(en.plural("review.summary.cardsCompleted", 1), "1 card completed");
  assert.equal(en.plural("review.summary.cardsCompleted", 3), "3 cards completed");

  const vi = createI18n({ preference: "vi", browserLocales: [], root: null });
  assert.equal(vi.t("common.save"), "Lưu");
  assert.equal(vi.plural("review.summary.cardsCompleted", 3), "Đã hoàn thành 3 thẻ");
  assert.equal(vi.t("missing.translation.key"), "missing.translation.key");
});

test("initializeI18n reads stored UI locale and reacts to locale changes", async () => {
  let listener = null;
  let reloads = 0;
  const root = { lang: "", dir: "", dataset: {} };
  const storage = { async get() { return { settings: { uiLocale: "vi" } }; } };
  const storageEvents = { addListener(fn) { listener = fn; }, removeListener() {} };
  const controller = await initializeI18n({ storage, storageEvents, root, browserLocales: ["en-US"], onChange: () => { reloads += 1; } });
  assert.equal(controller.locale, "vi");
  assert.equal(root.lang, "vi");
  listener({ settings: { newValue: { uiLocale: "en" } } }, "local");
  assert.equal(controller.locale, "en");
  assert.equal(reloads, 1);
  controller.destroy();
});

test("static document localization updates text and translated attributes", () => {
  const text = { dataset: { i18n: "nav.today" }, textContent: "Today", setAttribute() {} };
  const placeholder = { dataset: { i18nPlaceholder: "capture.termPlaceholder" }, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
  const title = { dataset: { i18nTitle: "popup.browserSettings" }, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
  const aria = { dataset: { i18nAriaLabel: "nav.primary" }, attrs: {}, setAttribute(name, value) { this.attrs[name] = value; } };
  const lists = { "[data-i18n]": [text], "[data-i18n-placeholder]": [placeholder], "[data-i18n-title]": [title], "[data-i18n-aria-label]": [aria] };
  const root = { querySelectorAll(selector) { return lists[selector] || []; } };
  localizeDocument(root, createI18n({ preference: "vi", browserLocales: [], root: null }));
  assert.equal(text.textContent, "Hôm nay");
  assert.equal(placeholder.attrs.placeholder, "ví dụ: resilient");
  assert.equal(title.attrs.title, "Cài đặt trình duyệt");
  assert.equal(aria.attrs["aria-label"], "Điều hướng chính");
});

test("document locale metadata and Intl formatters use the resolved UI locale", () => {
  const root = { lang: "", dir: "", dataset: {} };
  const i18n = createI18n({ preference: "vi", browserLocales: [], root });
  assert.equal(root.lang, "vi");
  assert.equal(root.dir, "ltr");
  assert.equal(root.dataset.uiLocale, "vi");
  assert.equal(localeDirection("vi"), "ltr");
  assert.equal(applyDocumentLocale("en", root), "en");
  assert.equal(root.lang, "en");

  const date = new Date("2026-08-13T12:00:00Z");
  assert.equal(i18n.formatDate(date, { dateStyle: "medium", timeZone: "UTC" }), new Intl.DateTimeFormat("vi", { dateStyle: "medium", timeZone: "UTC" }).format(date));
  assert.equal(i18n.formatWeekday(date, { weekday: "short", timeZone: "UTC" }), new Intl.DateTimeFormat("vi", { weekday: "short", timeZone: "UTC" }).format(date));
  assert.equal(i18n.formatNumber(12345.6), new Intl.NumberFormat("vi").format(12345.6));
});
