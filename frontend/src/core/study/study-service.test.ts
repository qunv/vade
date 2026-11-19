import { describe, expect, it, vi } from "vitest";
import type { ApiClient } from "../api/client";
import { ApiError } from "../api/errors";
import { createMemoryStorageArea } from "../storage-area";
import { createStudyService } from "./study-service";

const card = (id: string, extra: Record<string, unknown> = {}) => ({
  card_id: id,
  schedule_version: 2,
  display_text: id,
  primary_meaning: `${id} meaning`,
  ...extra,
});

function fakeApi(handler: (path: string, init?: RequestInit) => unknown): ApiClient & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    request: vi.fn(async (path: string, init?: RequestInit) => {
      calls.push(`${init?.method ?? "GET"} ${path}`);
      return handler(path, init);
    }) as ApiClient["request"],
  };
}

function setup(handler: (path: string, init?: RequestInit) => unknown) {
  const api = fakeApi(handler);
  const outboxStorage = createMemoryStorageArea();
  const service = createStudyService({ api, sessionStorage: createMemoryStorageArea(), outboxStorage });
  return { api, service, outboxStorage };
}

describe("study service", () => {
  it("loads the study queue, answers online and reports the server schedule", async () => {
    const { api, service } = setup((path, init) => {
      if (path.startsWith("/v1/study/queue")) return { items: [card("a"), card("b")], due_count: 2, new_available: 0 };
      if (init?.method === "POST") return { due_at: "2026-12-01T00:00:00Z" };
      return {};
    });
    expect((await service.current())?.card_id).toBe("a");
    const result = await service.answer(3, 1200, { hint_used: false });
    expect(result).toMatchObject({ queued: false, failed: false, conflict: false, sessionCompleted: false });
    expect(result.review?.due_at).toBe("2026-12-01T00:00:00Z");
    const answer = api.calls.find((call) => call.startsWith("POST"));
    expect(answer).toBe("POST /v1/reviews/a/answer");
    const body = JSON.parse(String(vi.mocked(api.request).mock.calls.find(([p]) => p.endsWith("/answer"))?.[1]?.body));
    expect(body).toMatchObject({ rating: 3, schedule_version: 2, duration_ms: 1200 });
    expect(body.client_review_id).toMatch(/[0-9a-f-]{36}/);
    expect((await service.current())?.card_id).toBe("b");
  });

  it("keeps an offline answer queued, advances the session and syncs later", async () => {
    let online = false;
    const { service } = setup((path, init) => {
      if (path.startsWith("/v1/study/queue")) return { items: [card("a")], due_count: 1, new_available: 0 };
      if (init?.method === "POST") {
        if (!online) throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
        return { due_at: "2026-12-01T00:00:00Z" };
      }
      return {};
    });
    await service.current();
    const result = await service.answer(1, 900);
    expect(result).toMatchObject({ queued: true, review: null, sessionCompleted: true });
    expect(await service.outboxStatus()).toStrictEqual({ pending: 1, failed: 0 });
    const summary = await service.summary();
    expect(summary).toMatchObject({ total: 1, again: 1 });

    online = true;
    expect(await service.flush()).toStrictEqual({ pending: 0, failed: 0 });
  });

  it("reconciles a schedule conflict instead of failing", async () => {
    const { service } = setup((path, init) => {
      if (path.startsWith("/v1/study/queue")) return { items: [card("a")], due_count: 1, new_available: 0 };
      if (init?.method === "POST") throw new ApiError({ code: "VOCAB_SCHEDULE_CONFLICT", status: 409 });
      return {};
    });
    await service.current();
    expect(await service.answer(3, 500)).toMatchObject({ conflict: true, queued: false, failed: false });
  });

  it("starts a due-only session from /v1/reviews/due", async () => {
    const { api, service } = setup((path) => (path.startsWith("/v1/reviews/due") ? { items: [card("d1")] } : {}));
    const status = await service.startDue();
    expect(status).toMatchObject({ total: 1, source: "due" });
    expect(api.calls).toContain("GET /v1/reviews/due?limit=30");
    expect((await service.current())?.card_id).toBe("d1");
  });

  it("refuses to answer without a card", async () => {
    const { service } = setup((path) => (path.startsWith("/v1/study/queue") ? { items: [] } : {}));
    await expect(service.answer(3, 100)).rejects.toThrow(/No study card/);
  });
});
