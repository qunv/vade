import test from "node:test";
import assert from "node:assert/strict";
import { enqueueCapture, flushCaptureOutbox, getOutboxStatus } from "../lib/outbox.js";

class FakeStorage {
  constructor() { this.state = {}; this.getCalls = 0; }
  async get(keys) {
    this.getCalls += 1;
    if (keys == null) return structuredClone(this.state);
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((key) => key in this.state).map((key) => [key, structuredClone(this.state[key])]));
  }
  async set(values) { Object.assign(this.state, structuredClone(values)); }
  async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete this.state[key]; }
}

function payload(id) { return { client_capture_id: id, text: `word-${id}` }; }

test("concurrent enqueue uses independent idempotency keys", async () => {
  const storage = new FakeStorage();
  await Promise.all([
    enqueueCapture(payload("a"), storage, 1),
    enqueueCapture(payload("b"), storage, 2)
  ]);
  assert.deepEqual(await getOutboxStatus(storage), { pending: 2, failed: 0 });
});

test("flush removes successful captures and keeps retriable failures", async () => {
  const storage = new FakeStorage();
  await enqueueCapture(payload("a"), storage, 1);
  await enqueueCapture(payload("b"), storage, 2);
  const result = await flushCaptureOutbox(async (item) => {
    if (item.client_capture_id === "b") {
      const error = new Error("offline");
      error.retriable = true;
      throw error;
    }
  }, storage);
  assert.deepEqual(result, { sent: 1, pending: 1, failed: 0 });
});

test("flush uses one initial and one final storage snapshot", async () => {
  const storage = new FakeStorage();
  await enqueueCapture(payload("a"), storage, 1);
  await enqueueCapture(payload("b"), storage, 2);
  storage.getCalls = 0;
  await flushCaptureOutbox(async () => {}, storage);
  assert.equal(storage.getCalls, 2);
});

test("permanent failures leave the retry queue", async () => {
  const storage = new FakeStorage();
  await enqueueCapture(payload("bad"), storage, 1);
  const result = await flushCaptureOutbox(async () => {
    const error = new Error("bad request");
    error.retriable = false;
    throw error;
  }, storage);
  assert.deepEqual(result, { sent: 0, pending: 0, failed: 1 });
});
