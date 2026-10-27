import test from "node:test";
import assert from "node:assert/strict";
import { signUp } from "../lib/api.js";

async function withStorage(action) {
  const previousChrome = globalThis.chrome;
  const writes = [];
  const storage = {
    async get() { return { settings: { apiBaseUrl: "http://localhost:18081" } }; },
    async set(value) { writes.push(value); }
  };
  globalThis.chrome = { storage: { local: storage, session: storage } };
  try { await action(writes); } finally { globalThis.chrome = previousChrome; }
}

test("signup sends the public account contract without storing passwords or a session", async () => {
  await withStorage(async writes => {
    const result = await signUp("  Learner  ", " learner@example.test ", "fixture-password", {
      fetchImpl: async (url, options) => {
        assert.equal(url, "http://localhost:18081/v1/auth/signup");
        assert.equal(options.method, "POST");
        assert.equal(options.headers.Authorization, undefined);
        assert.deepEqual(JSON.parse(options.body), {
          display_name: "Learner", email: "learner@example.test", password: "fixture-password"
        });
        return Response.json({ data: { user_id: "new-user" } });
      }
    });
    assert.equal(result.user_id, "new-user");
    assert.deepEqual(writes, []);
  });
});

test("duplicate signup errors remain localized and do not create a local session", async () => {
  await withStorage(async writes => {
    await assert.rejects(signUp("Learner", "exists@example.test", "fixture-password", {
      fetchImpl: async () => Response.json({ error_code: "AUTH_EMAIL_EXISTS" }, { status: 409 })
    }), error => error.code === "AUTH_EMAIL_EXISTS" && error.status === 409 && !error.retriable);
    assert.deepEqual(writes, []);
  });
});

test("signup rejects a password beyond bcrypt's byte limit before sending it", async () => {
  let called = false;
  await assert.rejects(signUp("Learner", "learner@example.test", "ệ".repeat(25), {
    fetchImpl: async () => { called = true; }
  }), error => error.code === "CLIENT_PASSWORD_TOO_LONG");
  assert.equal(called, false);
});
