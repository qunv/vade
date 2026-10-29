import test from "node:test";
import assert from "node:assert/strict";
import { ExtensionUpdateRequiredError, sendExtensionMessage } from "../lib/extension-messages.js";
import { createI18n, initializeI18n } from "../lib/i18n.js";

test("extension messages keep successful responses and do not retry requests", async () => {
  let calls = 0;
  const runtime = { sendMessage(message, callback) {
    calls++;
    assert.deepEqual(message, { type: "auth.signup", email: "fixture@example.test" });
    callback({ ok: true, data: { user_id: "fixture" } });
  } };
  assert.deepEqual(await sendExtensionMessage("auth.signup", { email: "fixture@example.test" }, { runtime }), { user_id: "fixture" });
  assert.equal(calls, 1);
});

test("an old worker produces a localized reload action without replaying the signup", async () => {
  await initializeI18n({ preference: "vi", root: null, browserLocales: [] });
  let calls = 0;
  let notices = 0;
  const runtime = { sendMessage(_message, callback) {
    calls++;
    callback({ ok: false, error: "Unsupported extension message" });
  } };
  await assert.rejects(sendExtensionMessage("auth.signup", {}, { runtime, onUpdateRequired() { notices++; } }), error => {
    assert.ok(error instanceof ExtensionUpdateRequiredError);
    assert.equal(error.code, "EXTENSION_UPDATE_REQUIRED");
    assert.equal(error.message, createI18n({ preference: "vi", root: null }).t("errors.extensionUpdateRequired"));
    return true;
  });
  assert.equal(calls, 1);
  assert.equal(notices, 1);
});

test("ordinary errors remain ordinary errors, while invalidated contexts request a reload", async () => {
  let notices = 0;
  const options = { onUpdateRequired() { notices++; }, runtime: {
    sendMessage(_message, callback) { callback({ ok: false, error: "Email already exists" }); }
  } };
  await assert.rejects(sendExtensionMessage("auth.signup", {}, options), /Email already exists/);
  assert.equal(notices, 0);
  options.runtime.sendMessage = () => { throw new Error("Extension context invalidated."); };
  await assert.rejects(sendExtensionMessage("auth.signup", {}, options), error => error.code === "EXTENSION_UPDATE_REQUIRED");
  assert.equal(notices, 1);
});
