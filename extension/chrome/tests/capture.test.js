import test from "node:test";
import assert from "node:assert/strict";
import { applyCapturePrivacy, buildCapturePayload, inferItemType, normalizeItemType, normalizePreferredSense, normalizeSelectedText } from "../lib/capture.js";
import { normalizeApiBaseUrl, permissionPatternForBaseUrl, saveSettings } from "../lib/settings.js";
import { unwrapResponse } from "../lib/api.js";

test("capture normalization and type inference", () => {
  assert.equal(normalizeSelectedText("  Hello\n  world  "), "Hello world");
  assert.equal(inferItemType("resilient"), "WORD");
  assert.equal(inferItemType("look up"), "PHRASE");
  assert.equal(normalizeItemType("collocation", "under pressure"), "COLLOCATION");
  const payload = buildCapturePayload({
    text: "  Resilient ", sourceLanguage: " EN ", translationLanguage: " VI ",
    clientCaptureId: "11111111-1111-4111-8111-111111111111", capturedAt: "2026-08-08T14:00:00.000Z"
  });
  assert.equal(payload.text, "Resilient");
  assert.equal(payload.source_language, "en");
  assert.equal(payload.translation_language, "vi");
  assert.equal(payload.item_type, "WORD");
});

test("capture persists an optional preferred canonical sense in event metadata", () => {
  const preferred = normalizePreferredSense({ position: 2, part_of_speech: " noun ", definition_en: " a sudden episode   of pain " });
  assert.deepEqual(preferred, { position: 2, part_of_speech: "noun", definition_en: "a sudden episode of pain" });
  const payload = buildCapturePayload({
    text: "attack", sourceLanguage: "en", translationLanguage: "vi",
    metadata: { extension_version: "0.1.0" }, preferredSense: preferred
  });
  assert.deepEqual(payload.metadata.preferred_sense, preferred);
  assert.equal(payload.metadata.extension_version, "0.1.0");
  assert.equal(normalizePreferredSense({ position: 0 }), null);
});

test("capture privacy strips disabled source metadata before queueing", () => {
  const source = { pageUrl: "https://example.com/private", pageTitle: "Private page", contextSentence: "Sensitive surrounding text", contextBefore: "before", contextAfter: "after", anchorData: { start_offset: 4, end_offset: 12 } };
  const filtered = applyCapturePrivacy(source, { savePageUrl: false, savePageTitle: false, saveContext: false });
  assert.equal(filtered.pageUrl, null);
  assert.equal(filtered.pageTitle, null);
  assert.equal(filtered.contextSentence, null);
  assert.equal(filtered.contextBefore, null);
  assert.equal(filtered.contextAfter, null);
  assert.deepEqual(filtered.anchorData, {});
  const payload = buildCapturePayload({ text: "resilient", sourceLanguage: "en", translationLanguage: "vi", sourceType: "WEB", ...filtered });
  assert.equal(payload.page_url, null);
  assert.equal(payload.page_title, null);
  assert.equal(payload.context_sentence, null);
  assert.deepEqual(payload.anchor_data, {});
});

test("capture privacy settings persist with backward-compatible defaults", async () => {
  const state = {};
  const storage = { async get(key) { return { [key]: state[key] }; }, async set(values) { Object.assign(state, structuredClone(values)); } };
  const saved = await saveSettings({ apiBaseUrl: "https://api.example.com", sourceLanguage: "en", translationLanguage: "vi", savePageUrl: false, savePageTitle: true, saveContext: false, smartCaptureEnabled: true }, storage);
  assert.equal(saved.savePageUrl, false);
  assert.equal(saved.savePageTitle, true);
  assert.equal(saved.saveContext, false);
  assert.equal(saved.smartCaptureEnabled, true);
  assert.equal(saved.themeMode, "system");
  assert.equal(saved.uiLocale, "system");
  assert.equal(state.settings.saveContext, false);
});

test("partial browser settings updates preserve an explicit theme", async () => {
  const state = { settings: { apiBaseUrl: "https://api.example.com", sourceLanguage: "en", translationLanguage: "vi", themeMode: "dark", uiLocale: "vi", savePageUrl: true, savePageTitle: true, saveContext: true, smartCaptureEnabled: false } };
  const storage = { async get(key) { return { [key]: structuredClone(state[key]) }; }, async set(values) { Object.assign(state, structuredClone(values)); } };
  const saved = await saveSettings({ saveContext: false }, storage);
  assert.equal(saved.themeMode, "dark");
  assert.equal(saved.uiLocale, "vi");
  assert.equal(saved.saveContext, false);
  assert.equal(saved.apiBaseUrl, "https://api.example.com");
});

test("API base URL allows HTTPS or localhost HTTP only", () => {
  assert.equal(normalizeApiBaseUrl("https://api.example.com/"), "https://api.example.com");
  assert.equal(normalizeApiBaseUrl("http://localhost:8080/"), "http://localhost:8080");
  assert.throws(() => normalizeApiBaseUrl("http://api.example.com"));
  assert.equal(permissionPatternForBaseUrl("https://api.example.com/v1"), "https://api.example.com/*");
});

test("response wrapper is transport tolerant", () => {
  assert.deepEqual(unwrapResponse({ data: { id: 1 } }), { id: 1 });
  assert.deepEqual(unwrapResponse({ result: { id: 2 } }), { id: 2 });
  assert.deepEqual(unwrapResponse({ id: 3 }), { id: 3 });
});
