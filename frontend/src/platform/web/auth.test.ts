import { afterEach, describe, expect, it, vi } from "vitest";
import { createApiClient } from "../../core/api/client";
import { ApiError } from "../../core/api/errors";
import { createWebAuthSession, REFRESH_LOCK, type LockManagerLike } from "./auth";

const ORIGIN = "http://localhost:18081";
const user = { id: "u1", email: "a@example.com", display_name: "Ann" };

afterEach(() => sessionStorage.clear());

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const session = (token: string) => json(200, { data: { access_token: token, user } });
const unauthorized = (code = "AUTH_WEB_SESSION_MISSING") => json(401, { error_code: code, message: "No web session" });

function fakeFetch(handler: Handler) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetchImpl = vi.fn(async (url: string, init: RequestInit = {}) => {
    calls.push({ url, init });
    return handler(url, init);
  });
  return { fetchImpl, calls };
}

function recordingLocks() {
  const names: string[] = [];
  const locks: LockManagerLike = {
    request: async (name, callback) => {
      names.push(name);
      return callback();
    },
  };
  return { locks, names };
}

describe("web auth session", () => {
  it("restores from the refresh cookie and sends the web client headers", async () => {
    const { fetchImpl, calls } = fakeFetch(() => session("access-1"));
    const { locks, names } = recordingLocks();
    const auth = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl, locks });
    expect(auth.getState()).toEqual({ status: "loading" });

    await expect(auth.restore()).resolves.toEqual({
      status: "signedIn",
      user: { id: "u1", email: "a@example.com", displayName: "Ann" },
    });
    expect(auth.getAccessToken()).toBe("access-1");
    expect(names).toEqual([REFRESH_LOCK]);
    const [call] = calls;
    expect(call?.url).toBe(`${ORIGIN}/v1/auth/web/refresh`);
    expect(call?.init.credentials).toBe("same-origin");
    expect(new Headers(call?.init.headers).get("X-Vade-Client")).toBe("web");
  });

  it("is signed out when there is no cookie and unavailable when offline", async () => {
    const signedOut = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl: fakeFetch(() => unauthorized()).fetchImpl });
    expect((await signedOut.restore()).status).toBe("signedOut");

    const offline = createWebAuthSession({
      baseUrl: ORIGIN,
      fetchImpl: fakeFetch(() => Promise.reject(new TypeError("offline"))).fetchImpl,
    });
    expect((await offline.restore()).status).toBe("unavailable");
    expect(offline.getAccessToken()).toBeNull();
  });

  it("shares one refresh request between concurrent callers", async () => {
    let release: () => void = () => {};
    const gate = new Promise<void>((resolve) => (release = resolve));
    const { fetchImpl } = fakeFetch(async () => {
      await gate;
      return session("access-2");
    });
    const auth = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl, locks: recordingLocks().locks });
    const results = Promise.all([auth.refresh(), auth.refresh(), auth.refresh()]);
    release();
    expect(await results).toEqual([true, true, true]);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("signs in, then signs out locally even if the server is unreachable", async () => {
    let online = true;
    const { fetchImpl, calls } = fakeFetch((url) => {
      if (!online) return Promise.reject(new TypeError("offline"));
      return url.endsWith("/signin") ? session("access-3") : json(200, { data: {} });
    });
    const auth = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl });
    const listener = vi.fn();
    auth.subscribe(listener);

    await auth.signIn(" a@example.com ", "secret-pass");
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({ email: "a@example.com", password: "secret-pass" });
    expect(auth.getAccessToken()).toBe("access-3");

    online = false;
    await auth.signOut();
    expect(auth.getState()).toEqual({ status: "signedOut" });
    expect(auth.getAccessToken()).toBeNull();
    expect(listener.mock.calls.map(([state]) => state.status)).toEqual(["signedIn", "signedOut"]);
  });

  it("maps server errors to ApiError codes and rejects over-long passwords locally", async () => {
    const auth = createWebAuthSession({
      baseUrl: ORIGIN,
      fetchImpl: fakeFetch(() => json(401, { error_code: "AUTH_INVALID_CREDENTIALS" })).fetchImpl,
    });
    await expect(auth.signIn("a@example.com", "wrong")).rejects.toMatchObject({
      code: "AUTH_INVALID_CREDENTIALS",
      messageKey: "errors.authInvalidCredentials",
    });
    await expect(auth.signIn("a@example.com", "x".repeat(73))).rejects.toMatchObject({
      code: "CLIENT_PASSWORD_TOO_LONG",
    });
  });

  it("rejects a session response without an access token", async () => {
    const auth = createWebAuthSession({
      baseUrl: ORIGIN,
      fetchImpl: fakeFetch(() => json(200, { data: { user } })).fetchImpl,
    });
    await expect(auth.signIn("a@example.com", "pw")).rejects.toBeInstanceOf(ApiError);
    expect(auth.getAccessToken()).toBeNull();
  });

  it("starts SSO with the web callback and leaves for the provider", async () => {
    const navigate = vi.fn();
    const { fetchImpl, calls } = fakeFetch(() =>
      json(200, { data: { authorization_url: "https://accounts.example/auth?x=1" } }),
    );
    const auth = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl, navigate });
    await auth.startSSO("google");
    expect(calls[0]?.url).toBe(`${ORIGIN}/v1/auth/sso/start/google`);
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      redirect_uri: `${ORIGIN}/auth/sso/callback`,
      challenge: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(navigate).toHaveBeenCalledWith("https://accounts.example/auth?x=1");

    const bad = createWebAuthSession({
      baseUrl: ORIGIN,
      fetchImpl: fakeFetch(() => json(200, { data: { authorization_url: "javascript:alert(1)" } })).fetchImpl,
      navigate,
    });
    await expect(bad.startSSO("google")).rejects.toMatchObject({ code: "CLIENT_SSO_INVALID_RESPONSE" });
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it("requires an originating tab and consumes its verifier on SSO exchange", async () => {
    const { fetchImpl, calls } = fakeFetch((url) =>
      url.endsWith("/exchange")
        ? session("new-session")
        : json(200, { data: { authorization_url: "https://accounts.example/auth" } }),
    );
    const options = { baseUrl: ORIGIN, fetchImpl, navigate: vi.fn() };
    const callback = createWebAuthSession(options);
    await expect(callback.exchangeSSOCode("code")).rejects.toMatchObject({ code: "CLIENT_SSO_INVALID_CODE" });
    expect(calls).toHaveLength(0);
    await createWebAuthSession(options).startSSO("google");
    await expect(callback.exchangeSSOCode("code")).resolves.toMatchObject({ id: "u1" });
    expect(JSON.parse(String(calls[1]?.init.body))).toEqual({
      code: "code",
      verifier: expect.stringMatching(/^[a-zA-Z0-9_-]{43}$/),
    });
    await expect(callback.exchangeSSOCode("code")).rejects.toMatchObject({ code: "CLIENT_SSO_INVALID_CODE" });
    expect(calls).toHaveLength(2);
  });
});

describe("api client", () => {
  it("refreshes once on 401 and retries with the new token", async () => {
    const { fetchImpl, calls } = fakeFetch((url, init) => {
      if (url.endsWith("/v1/auth/web/refresh")) return session("fresh");
      const bearer = new Headers(init.headers).get("Authorization");
      return bearer === "Bearer fresh" ? json(200, { data: { ok: true } }) : unauthorized("AUTH_UNAUTHORIZED");
    });
    const auth = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl });
    await auth.signIn("a@example.com", "pw").catch(() => undefined); // returns 401 → stays signed out
    const api = createApiClient({ baseUrl: ORIGIN, auth, fetchImpl });

    await expect(api.request("/v1/home")).rejects.toMatchObject({ code: "CLIENT_AUTH_REQUIRED" });
    await auth.restore();
    await expect(api.request<{ ok: boolean }>("/v1/home")).resolves.toEqual({ ok: true });
    expect(calls.filter((c) => c.url.endsWith("/v1/home"))).toHaveLength(1);
  });

  it("does not loop when the refreshed token is rejected too", async () => {
    const { fetchImpl, calls } = fakeFetch((url) =>
      url.endsWith("/v1/auth/web/refresh") ? session("still-bad") : unauthorized("AUTH_UNAUTHORIZED"),
    );
    const auth = createWebAuthSession({ baseUrl: ORIGIN, fetchImpl });
    await auth.restore();
    const api = createApiClient({ baseUrl: ORIGIN, auth, fetchImpl });
    await expect(api.request("/v1/home", { method: "GET" })).rejects.toMatchObject({ status: 401 });
    expect(calls.filter((c) => c.url.endsWith("/v1/home"))).toHaveLength(2);
  });
});
