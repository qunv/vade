import { describe, expect, it } from "vitest";
import {
  applyCapturePrivacy,
  buildCapturePayload,
  inferItemType,
  normalizeItemType,
  normalizePreferredSense,
  normalizeSelectedText,
} from "./capture";

// The original suite also exercised lib/settings.js (settings persistence, API base URL rules) and
// lib/api.js (unwrapResponse). Those depend on chrome storage / transport code that is not part of
// core, so they are intentionally not ported here:
//   - "capture privacy settings persist with backward-compatible defaults"
//   - "partial browser settings updates preserve an explicit theme"
//   - "API base URL allows HTTPS or localhost HTTP only"
//   - "response wrapper is transport tolerant"
describe("capture", () => {
  it("capture normalization and type inference", () => {
    expect(normalizeSelectedText("  Hello\n  world  ")).toBe("Hello world");
    expect(inferItemType("resilient")).toBe("WORD");
    expect(inferItemType("look up")).toBe("PHRASE");
    expect(normalizeItemType("collocation", "under pressure")).toBe("COLLOCATION");
    const payload = buildCapturePayload({
      text: "  Resilient ",
      sourceLanguage: " EN ",
      translationLanguage: " VI ",
      clientCaptureId: "11111111-1111-4111-8111-111111111111",
      capturedAt: "2026-08-08T14:00:00.000Z",
    });
    expect(payload.text).toBe("Resilient");
    expect(payload.source_language).toBe("en");
    expect(payload.translation_language).toBe("vi");
    expect(payload.item_type).toBe("WORD");
  });

  it("capture persists an optional preferred canonical sense in event metadata", () => {
    const preferred = normalizePreferredSense({
      position: 2,
      part_of_speech: " noun ",
      definition_en: " a sudden episode   of pain ",
    });
    expect(preferred).toStrictEqual({ position: 2, part_of_speech: "noun", definition_en: "a sudden episode of pain" });
    const payload = buildCapturePayload({
      text: "attack",
      sourceLanguage: "en",
      translationLanguage: "vi",
      metadata: { extension_version: "0.1.0" },
      preferredSense: preferred,
    });
    expect(payload.metadata.preferred_sense).toStrictEqual(preferred);
    expect(payload.metadata.extension_version).toBe("0.1.0");
    expect(normalizePreferredSense({ position: 0 })).toBe(null);
  });

  it("capture privacy strips disabled source metadata before queueing", () => {
    const source = {
      pageUrl: "https://example.com/private",
      pageTitle: "Private page",
      contextSentence: "Sensitive surrounding text",
      contextBefore: "before",
      contextAfter: "after",
      anchorData: { start_offset: 4, end_offset: 12 },
    };
    const filtered = applyCapturePrivacy(source, { savePageUrl: false, savePageTitle: false, saveContext: false });
    expect(filtered.pageUrl).toBe(null);
    expect(filtered.pageTitle).toBe(null);
    expect(filtered.contextSentence).toBe(null);
    expect(filtered.contextBefore).toBe(null);
    expect(filtered.contextAfter).toBe(null);
    expect(filtered.anchorData).toStrictEqual({});
    const payload = buildCapturePayload({
      text: "resilient",
      sourceLanguage: "en",
      translationLanguage: "vi",
      sourceType: "WEB",
      ...filtered,
    });
    expect(payload.page_url).toBe(null);
    expect(payload.page_title).toBe(null);
    expect(payload.context_sentence).toBe(null);
    expect(payload.anchor_data).toStrictEqual({});
  });
});
