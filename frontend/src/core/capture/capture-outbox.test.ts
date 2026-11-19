// Ported from extension/chrome/tests/outbox.test.js.
import { describe, expect, it } from "vitest";
import { ApiError } from "../api/errors";
import { createMemoryStorageArea, type StorageArea } from "../storage-area";
import type { CapturePayload } from "./capture";
import { enqueueCapture, flushCaptureOutbox, getCaptureOutboxStatus } from "./capture-outbox";

function counting(): StorageArea & { getCalls: number } {
  const inner = createMemoryStorageArea();
  const storage = {
    getCalls: 0,
    get(keys: string | string[] | null) {
      storage.getCalls += 1;
      return inner.get(keys);
    },
    set: inner.set,
    remove: inner.remove,
  };
  return storage;
}

const payload = (id: string) => ({ client_capture_id: id, text: `word-${id}` }) as unknown as CapturePayload;

describe("capture outbox", () => {
  it("concurrent enqueue uses independent idempotency keys", async () => {
    const storage = counting();
    await Promise.all([enqueueCapture(payload("a"), storage, 1), enqueueCapture(payload("b"), storage, 2)]);
    expect(await getCaptureOutboxStatus(storage)).toStrictEqual({ pending: 2, failed: 0 });
  });

  it("flush removes successful captures and keeps retriable failures", async () => {
    const storage = counting();
    await enqueueCapture(payload("a"), storage, 1);
    await enqueueCapture(payload("b"), storage, 2);
    const result = await flushCaptureOutbox(async (item) => {
      if (item.client_capture_id === "b") throw new ApiError({ code: "CLIENT_NETWORK_ERROR" });
    }, storage);
    expect(result).toStrictEqual({ sent: 1, pending: 1, failed: 0 });
  });

  it("flush uses one initial and one final storage snapshot", async () => {
    const storage = counting();
    await enqueueCapture(payload("a"), storage, 1);
    await enqueueCapture(payload("b"), storage, 2);
    storage.getCalls = 0;
    await flushCaptureOutbox(async () => undefined, storage);
    expect(storage.getCalls).toBe(2);
  });

  it("permanent failures leave the retry queue", async () => {
    const storage = counting();
    await enqueueCapture(payload("bad"), storage, 1);
    const result = await flushCaptureOutbox(async () => {
      throw new ApiError({ code: "VOCAB_INVALID_CAPTURE", status: 400 });
    }, storage);
    expect(result).toStrictEqual({ sent: 0, pending: 0, failed: 1 });
  });
});
