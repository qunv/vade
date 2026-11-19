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
