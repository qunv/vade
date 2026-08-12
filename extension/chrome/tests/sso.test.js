import test from "node:test";
import assert from "node:assert/strict";
import { getSSOProviders, parseSSORedirect, signInWithSSO } from "../lib/api.js";

class FakeStorage {
  constructor(state = {}) { this.state = structuredClone(state); }
  async get(keys) {
    if (keys == null) return structuredClone(this.state);
    const list = Array.isArray(keys) ? keys : [keys];
    return Object.fromEntries(list.filter((key) => key in this.state).map((key) => [key, structuredClone(this.state[key])]));
  }
  async set(values) { Object.assign(this.state, structuredClone(values)); }
  async remove(keys) { for (const key of Array.isArray(keys) ? keys : [keys]) delete this.state[key]; }
}

test("SSO redirect accepts only the expected Chrome identity callback", () => {
  const expected = "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso";
  assert.equal(parseSSORedirect(`${expected}?code=one-time-code`, expected), "one-time-code");
  assert.throws(() => parseSSORedirect("https://attacker.example/vade-sso?code=stolen", expected), /Unexpected SSO redirect/);
  assert.throws(() => parseSSORedirect(`${expected}?error=authorization_cancelled`, expected), /cancelled/);
  assert.throws(() => parseSSORedirect(expected, expected), /valid code/);
});

test("SSO client launches browser auth then exchanges a one-time code into session storage", async () => {
  const local = new FakeStorage({ settings: {
    apiBaseUrl: "https://api.example.com", sourceLanguage: "en", translationLanguage: "vi",
    savePageUrl: true, savePageTitle: true, saveContext: true, smartCaptureEnabled: false, themeMode: "system"
  }, installationKey: "installation-key" });
  const session = new FakeStorage();
  const previousChrome = globalThis.chrome;
  globalThis.chrome = { storage: { local, session } };
  try {
    const callback = "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso";
    const identity = {
      getRedirectURL(path) { assert.equal(path, "vade-sso"); return callback; },
      async launchWebAuthFlow(options) {
        assert.equal(options.interactive, true);
        assert.equal(options.url, "https://accounts.example/authorize");
        return `${callback}?code=exchange-code`;
      }
    };
    const requests = [];
    const fetchImpl = async (url, options = {}) => {
      requests.push({ url, options });
      if (url.endsWith("/v1/auth/sso/providers")) return jsonResponse({ data: { google: true, apple: false } });
      if (url.endsWith("/v1/auth/sso/start/google")) {
        assert.deepEqual(JSON.parse(options.body), { redirect_uri: callback });
        return jsonResponse({ data: { authorization_url: "https://accounts.example/authorize" } });
      }
      if (url.endsWith("/v1/auth/sso/exchange")) {
        assert.deepEqual(JSON.parse(options.body), { code: "exchange-code", idfa: "installation-key", client_type: "CHROME_EXTENSION" });
        return jsonResponse({ data: { access_token: "access", refresh_token: "refresh", user: { id: "user-1", email: "learner@example.com" } } });
      }
      throw new Error(`unexpected request ${url}`);
    };
    assert.deepEqual(await getSSOProviders({ fetchImpl }), { google: true, apple: false });
    const user = await signInWithSSO("google", { fetchImpl, identity });
    assert.equal(user.id, "user-1");
    assert.equal(session.state["auth.access"], "access");
    assert.equal(session.state["auth.refresh"], "refresh");
    assert.equal(requests.filter((request) => request.url.endsWith("/v1/auth/sso/exchange")).length, 1);
  } finally {
    globalThis.chrome = previousChrome;
  }
});

function jsonResponse(value, status = 200) {
  return new Response(JSON.stringify(value), { status, headers: { "Content-Type": "application/json" } });
}
