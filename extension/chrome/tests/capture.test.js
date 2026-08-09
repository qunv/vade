import test from "node:test";
import assert from "node:assert/strict";
import { buildCapturePayload, inferItemType, normalizeSelectedText } from "../lib/capture.js";
import { normalizeApiBaseUrl, permissionPatternForBaseUrl } from "../lib/settings.js";
import { unwrapResponse } from "../lib/api.js";

test("capture normalization and type inference", () => {
  assert.equal(normalizeSelectedText("  Hello\n  world  "), "Hello world");
  assert.equal(inferItemType("resilient"), "WORD");
  assert.equal(inferItemType("look up"), "PHRASE");
  const payload = buildCapturePayload({
    text: "  Resilient ", sourceLanguage: " EN ", translationLanguage: " VI ",
    clientCaptureId: "11111111-1111-4111-8111-111111111111", capturedAt: "2026-08-08T14:00:00.000Z"
  });
  assert.equal(payload.text, "Resilient");
  assert.equal(payload.source_language, "en");
  assert.equal(payload.translation_language, "vi");
  assert.equal(payload.item_type, "WORD");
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
