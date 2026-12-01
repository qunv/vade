import { describe, expect, it } from "vitest";
import { createApiClient } from "../../../core/api/client";
import type { AuthSession } from "../../../core/auth/types";
import { createWorkerOutbox } from "./outbox";
import { ACCOUNT, fakeChrome, fakeFetch, json, ok } from "./testing";

const auth = { getAccessToken: () => "token", refresh: async () => false } as unknown as AuthSession;
const captureEntry = (id: string) => ({
  id,
  payload: { client_capture_id: id, text: id },
  createdAt: 1,
  attempts: 0,
});
const reviewEntry = (id: string) => ({
  clientReviewId: id,
  cardId: `card-${id}`,
  payload: { rating: 3 },
  createdAt: 1,
  attempts: 0,
});

function setup(handler: Parameters<typeof fakeFetch>[0]) {
  const fake = fakeChrome();
  const { fetchImpl, calls } = fakeFetch(handler);
  const client = createApiClient({ baseUrl: ACCOUNT.baseUrl, auth, fetchImpl });
  let current = ACCOUNT;
  const outbox = createWorkerOutbox({
    api: () => client,
    currentAccount: async () => current,
    local: fake.local,
    action: fake.api.action,
  });
  return {
    fake,
    calls,
    outbox,
    badge: fake.api.action,
    setAccount: (next: typeof ACCOUNT) => {
      current = next;
    },
  };
}

describe("worker outbox", () => {
  it("flushes capture and review entries only for the current account", async () => {
    const { fake, calls, outbox } = setup(() => ok({}));
    await outbox.storage(ACCOUNT).set({ "captureOutbox:c1": captureEntry("c1"), "reviewOutbox:r1": reviewEntry("r1") });
    const result = await outbox.flushAll();
    expect(calls.map((call) => call.path).sort()).toEqual(["/v1/reviews/card-r1/answer", "/v1/vocabulary/captures"]);
    expect(result.capture.sent).toBe(1);
    expect(result.review.sent).toBe(1);
    expect(await fake.local.get(null)).toEqual({});
    expect(await outbox.status()).toMatchObject({ pending: 0, failed: 0 });
  });

  it("preserves entries for other accounts and unowned entries until ownership can be established", async () => {
    const { fake, calls, outbox, setAccount } = setup(() => ok({}));
    await outbox.storage(ACCOUNT).set({ "captureOutbox:c1": captureEntry("c1") });
    const legacy = captureEntry("legacy");
    await fake.local.set({ "captureOutbox:legacy": legacy });
    setAccount({ ...ACCOUNT, userId: "other-user" });
    await outbox.flushAll();
    setAccount({ ...ACCOUNT, baseUrl: "https://different.example" });
    await outbox.flushAll();
    expect(calls).toHaveLength(0);
    setAccount(ACCOUNT);
    expect((await outbox.flushAll()).capture.sent).toBe(1);
    expect(await fake.local.get(null)).toEqual({ "captureOutbox:legacy": legacy });
  });

  it("keeps entries and badges them in the pending colour when the network is down", async () => {
    const { outbox, badge } = setup(() => json(503, {}));
    await outbox.storage(ACCOUNT).set({ "captureOutbox:c1": captureEntry("c1"), "reviewOutbox:r1": reviewEntry("r1") });
    const result = await outbox.flushAll();
    expect(result.review.pending).toBe(1);
    expect(await outbox.status()).toEqual({
      capture: { pending: 1, failed: 0 },
      review: { pending: 1, failed: 0 },
      pending: 2,
      failed: 0,
    });
    expect(badge.setBadgeText).toHaveBeenLastCalledWith({ text: "2" });
    expect(badge.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color: "#b54708" });
  });

  it("badges failures in the failed colour, caps at 99 and clears when empty", async () => {
    const { fake, outbox, badge } = setup(() => ok({}));
    await outbox.storage(ACCOUNT).set({ "captureFailedOutbox:f1": captureEntry("f1") });
    await outbox.updateBadge();
    expect(badge.setBadgeText).toHaveBeenLastCalledWith({ text: "1" });
    expect(badge.setBadgeBackgroundColor).toHaveBeenLastCalledWith({ color: "#b42318" });

    await outbox.updateBadge({ capture: { pending: 150, failed: 0 }, review: { pending: 0, failed: 0 } });
    expect(badge.setBadgeText).toHaveBeenLastCalledWith({ text: "99" });

    await fake.local.remove("captureFailedOutbox:f1");
    badge.setBadgeBackgroundColor.mockClear();
    await outbox.updateBadge();
    expect(badge.setBadgeText).toHaveBeenLastCalledWith({ text: "" });
    expect(badge.setBadgeBackgroundColor).not.toHaveBeenCalled();
  });

  it("reconciles a stale review (409) instead of retrying it", async () => {
    const { outbox } = setup(() => json(409, { error_code: "VOCAB_SCHEDULE_CONFLICT" }));
    await outbox.storage(ACCOUNT).set({ "reviewOutbox:r1": reviewEntry("r1") });
    const result = await outbox.flushAll();
    expect(result.review).toMatchObject({ conflicts: 1, pending: 0 });
  });
});
