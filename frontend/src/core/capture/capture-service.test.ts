import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { ApiError } from "../api/errors";
import { createMemoryStorageArea } from "../storage-area";
import { createCaptureService, normalizeSenseTerm, shouldPreviewSenses } from "./capture-service";

function setup(handler: (path: string, body: Record<string, unknown>) => unknown) {
  const bodies: { path: string; body: Record<string, unknown> }[] = [];
  const api: ApiClient = {
    request: vi.fn(async (path: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
      bodies.push({ path, body });
      return handler(path, body);
    }) as ApiClient["request"],
  };
  const service = createCaptureService({
    api,
    outboxStorage: createMemoryStorageArea(),
    languages: () => ({ sourceLanguage: "en", translationLanguage: "vi" }),
    appVersion: "1.2.3",
  });
  return { service, bodies };
}

describe("capture service", () => {
  it("previews senses for the typed term with the learner's language pair", async () => {
    const { service, bodies } = setup(() => ({
      meanings: [{ position: 1, meaning_text: "kiên cường", recommended: true }],
    }));
    expect(await service.previewSenses("  resilient ")).toEqual([
      { position: 1, meaning_text: "kiên cường", recommended: true },
    ]);
    expect(bodies[0]).toEqual({
      path: "/v1/vocabulary/senses/preview",
      body: {
        text: "resilient",
        source_language: "en",
        translation_language: "vi",
        item_type: "WORD",
        context_sentence: null,
      },
    });
    expect(await service.previewSenses("   ")).toEqual([]);
  });

  it("saves a manual capture with an idempotency key and the chosen sense", async () => {
    const { service, bodies } = setup(() => ({}));
    const result = await service.captureManual({
      text: "resilient",
      customMeaning: "bền bỉ",
      personalNote: "",
      preferredSense: { position: 2, part_of_speech: "adjective", definition_en: "able to recover" },
    });
    expect(result).toEqual({ outcome: "sent" });
    const body = bodies[0]?.body ?? {};
    expect(bodies[0]?.path).toBe("/v1/vocabulary/captures");
    expect(body).toMatchObject({
      text: "resilient",
      source_type: "MANUAL",
      source_language: "en",
      translation_language: "vi",
      custom_meaning: "bền bỉ",
      personal_note: null,
      metadata: { web_app_version: "1.2.3", capture_surface: "web_manual" },
    });
    expect(JSON.stringify(body)).toContain('"position":2');
    expect(String(body.client_capture_id)).toMatch(/[0-9a-f-]{36}/);
  });

  it("keeps the capture queued offline and sends it on flush", async () => {
    let online = false;
    const { service, bodies } = setup(() => {
      if (!online) throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
      return {};
    });
    expect(await service.captureManual({ text: "patient" })).toEqual({ outcome: "pending" });
    online = true;
    expect(await service.flush()).toEqual({ sent: 1, pending: 0, failed: 0 });
    expect(bodies[0]?.body.client_capture_id).toBe(bodies[1]?.body.client_capture_id);
  });

  it("reports a rejected capture instead of claiming it was saved", async () => {
    const { service } = setup(() => {
      throw new ApiError({ code: "VOCAB_INVALID_CAPTURE", status: 400 });
    });
    expect(await service.captureManual({ text: "x" })).toEqual({ outcome: "failed" });
  });

  it("only previews single words", () => {
    expect(shouldPreviewSenses(normalizeSenseTerm("  Resilient "))).toBe(true);
    expect(shouldPreviewSenses("a")).toBe(false);
    expect(shouldPreviewSenses("take off")).toBe(false);
  });
});

describe("reading capture", () => {
  it("saves picked expressions with link-only provenance and reading metadata", async () => {
    const { service, bodies } = setup((path) =>
      path.endsWith("/senses/preview")
        ? { meanings: [{ position: 1, meaning_text: "thận trọng", recommended: true }] }
        : {},
    );
    const article = {
      id: "a1",
      title: "Headline that must not be stored",
      summary: "Excerpt used only for disambiguation.",
      url: "https://news.example/a1",
      publisher: "Example News",
      topic: "Economy",
      topic_ids: ["t1"],
      expressions: [],
    };
    const result = await service.captureReading(article, [
      { id: "e1", text: "cautious", kind: "WORD" },
      { id: "e2", text: "rein in", kind: "PHRASE" },
    ]);
    expect(result).toEqual({ requested: 2, saved: ["e1", "e2"], rejected: [], pending: [] });
    const captures = bodies.filter((b) => b.path === "/v1/vocabulary/captures").map((b) => b.body);
    expect(captures).toHaveLength(2);
    expect(captures[0]).toMatchObject({
      text: "cautious",
      source_type: "WEB",
      page_url: "https://news.example/a1",
      page_title: null,
      context_sentence: null,
      metadata: {
        origin: "TODAYS_READING",
        capture_surface: "todays_reading",
        reading_article_id: "a1",
        reading_publisher: "Example News",
      },
    });
    expect(JSON.stringify(captures)).not.toContain("Headline that must not be stored");
    expect(JSON.stringify(captures)).not.toContain("Excerpt used only");
  });

  it("separates rejected expressions from saved ones", async () => {
    const { service } = setup((path, body) => {
      if (path.endsWith("/senses/preview")) return { meanings: [] };
      if (body.text === "bad") throw new ApiError({ code: "VOCAB_INVALID_CAPTURE", status: 400 });
      return {};
    });
    const result = await service.captureReading({ id: "a" }, [
      { id: "ok", text: "fine" },
      { id: "no", text: "bad" },
    ]);
    expect(result).toEqual({ requested: 2, saved: ["ok"], rejected: ["no"], pending: [] });
  });

  it("does nothing for an empty selection", async () => {
    const { service, bodies } = setup(() => ({}));
    expect(await service.captureReading({ id: "a" }, [])).toEqual({
      requested: 0,
      saved: [],
      rejected: [],
      pending: [],
    });
    expect(bodies).toHaveLength(0);
  });
});
