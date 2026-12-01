import { describe, expect, it, vi } from "vitest";
import { ApiError } from "../../core/api/errors";
import { createMemoryStorageArea } from "../../core/storage-area";
import { createWorkerAuth, parseSSORedirect } from "./auth";
import { API, fakeFetch, json, ok, USER } from "./worker/testing";

const CALLBACK = "https://abcdefghijklmnopabcdefghijklmnop.chromiumapp.org/vade-sso";

function setup(handler: Parameters<typeof fakeFetch>[0], launch = vi.fn(async () => `${CALLBACK}?code=exchange-code`)) {
  const session = createMemoryStorageArea();
  const local = createMemoryStorageArea();
  const onSignedOut = vi.fn(async () => undefined);
  const { fetchImpl, calls } = fakeFetch(handler);
  let apiBase = API;
  const auth = createWorkerAuth({
    session,
    local,
    getBaseUrl: async () => apiBase,
    fetchImpl,
    identity: { getRedirectURL: () => CALLBACK, launchWebAuthFlow: launch },
    onSignedOut,
  });
  return {
    auth,
    session,
    local,
    calls,
    onSignedOut,
    launch,
    changeBase: (base: string) => {
      apiBase = base;
    },
  };
}

const seed = (session: ReturnType<typeof createMemoryStorageArea>) =>
  session.set({
    "auth.access": "access-old",
    "auth.refresh": "refresh-old",
    "auth.base": API,
    "auth.id": "session-1",
    user: USER,
  });

describe("worker auth refresh", () => {
  it("shares one request between concurrent callers and stores the rotated refresh token", async () => {
    const { auth, session, calls } = setup(() => ok({ access_token: "access-new", refresh_token: "refresh-new" }));
    await seed(session);
    const results = await Promise.all([auth.refresh(), auth.refresh(), auth.refresh()]);
    expect(results).toEqual([true, true, true]);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.path).toBe("/v1/auth/refresh");
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer refresh-old");
    expect(await session.get(null)).toMatchObject({ "auth.access": "access-new", "auth.refresh": "refresh-new" });
    expect(auth.getAccessToken()).toBe("access-new");
    await auth.refresh();
    expect(calls).toHaveLength(2);
  });

  it("rejects a refresh response without a rotated refresh token", async () => {
    const { auth, session } = setup(() => ok({ access_token: "access-new" }));
    await seed(session);
    expect(await auth.refresh()).toBe(false);
    expect((await session.get("auth.refresh"))["auth.refresh"]).toBe("refresh-old");
  });

  it("signs out locally, without calling logout, when the refresh fails", async () => {
    const { auth, session, calls, onSignedOut } = setup(() => json(401, { error_code: "AUTH_INVALID_REFRESH" }));
    await seed(session);
    expect(await auth.refresh()).toBe(false);
    expect(await session.get(null)).toEqual({});
    expect(auth.getAccessToken()).toBeNull();
    expect(calls.map((call) => call.path)).toEqual(["/v1/auth/refresh"]);
    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });

  it("returns false without a request when there is no refresh token", async () => {
    const { auth, calls } = setup(() => ok({}));
    expect(await auth.refresh()).toBe(false);
    expect(calls).toHaveLength(0);
  });
});

describe("worker auth session", () => {
  it("signs in with the installation key and keeps tokens in session storage only", async () => {
    const { auth, session, local, calls } = setup(() => ok({ access_token: "a", refresh_token: "r", user: USER }));
    const user = await auth.signIn("a@example.com", "pw");
    expect(user).toEqual({ id: "u1", email: "a@example.com", displayName: "Ann" });
    const body = JSON.parse(String(calls[0]?.init.body)) as Record<string, string>;
    expect(body).toMatchObject({ email: "a@example.com", password: "pw", client_type: "CHROME_EXTENSION" });
    const stored = await local.get(null);
    expect(body.idfa).toBe(stored.installationKey);
    expect(JSON.stringify(stored)).not.toContain('"a"');
    expect(await session.get(null)).toMatchObject({
      "auth.access": "a",
      "auth.refresh": "r",
      "auth.base": API,
      user: USER,
    });
    expect(await auth.status()).toEqual({ authenticated: true, user });
  });

  it("rejects a sign-in response without tokens", async () => {
    const { auth, session } = setup(() => ok({ user: USER }));
    await expect(auth.signIn("a@example.com", "pw")).rejects.toMatchObject({ code: "CLIENT_AUTH_INVALID_RESPONSE" });
    expect(await session.get(null)).toEqual({});
  });

  it("discards the previous server session and sends no token after changing API URL", async () => {
    const { auth, session, changeBase, calls } = setup(() => ok({}));
    await seed(session);
    changeBase("https://other.example");
    expect(await auth.status()).toEqual({ authenticated: false, user: null });
    expect(await auth.refresh()).toBe(false);
    await auth.discardOtherServerSession();
    expect(await session.get(null)).toEqual({});
    expect(calls).toHaveLength(0);
  });

  it("refuses passwords over 72 bytes before any request", async () => {
    const { auth, calls } = setup(() => ok({}));
    await expect(auth.signUp("Ann", "a@example.com", "x".repeat(73))).rejects.toMatchObject({
      code: "CLIENT_PASSWORD_TOO_LONG",
    });
    expect(calls).toHaveLength(0);
  });

  it("signs out: best-effort logout with the refresh token, then clears the session", async () => {
    const { auth, session, calls, onSignedOut } = setup(() => ok({}));
    await seed(session);
    await auth.signOut();
    expect(calls[0]?.path).toBe("/v1/auth/logout");
    expect(calls[0]?.headers.get("Authorization")).toBe("Bearer refresh-old");
    expect(await session.get(null)).toEqual({});
    expect(onSignedOut).toHaveBeenCalled();
  });

  it("signs out locally even when logout fails", async () => {
    const { auth, session } = setup(() => json(500, {}));
    await seed(session);
    await auth.signOut();
    expect(await session.get(null)).toEqual({});
  });

  it("reports provider availability", async () => {
    const { auth } = setup(() => ok({ google: true, apple: false }));
    expect(await auth.ssoProviders()).toEqual({ google: true, apple: false });
  });
});

describe("SSO", () => {
  it("accepts only the expected callback and extracts the code", () => {
    expect(parseSSORedirect(`${CALLBACK}?code=one-time-code`, CALLBACK)).toBe("one-time-code");
    expect(() => parseSSORedirect("https://attacker.example/vade-sso?code=stolen", CALLBACK)).toThrow(
      expect.objectContaining({ code: "CLIENT_SSO_UNEXPECTED_REDIRECT" }),
    );
    expect(() => parseSSORedirect(`${CALLBACK}?error=authorization_cancelled`, CALLBACK)).toThrow(
      expect.objectContaining({ code: "CLIENT_SSO_AUTHORIZATION_CANCELLED" }),
    );
    expect(() => parseSSORedirect(CALLBACK, CALLBACK)).toThrow(
      expect.objectContaining({ code: "CLIENT_SSO_INVALID_CODE" }),
    );
    expect(() => parseSSORedirect(`${CALLBACK}?code=${"x".repeat(1025)}`, CALLBACK)).toThrow(ApiError);
    expect(() => parseSSORedirect(undefined, CALLBACK)).toThrow(
      expect.objectContaining({ code: "CLIENT_SSO_INVALID_REDIRECT" }),
    );
  });

  it("starts, launches the browser flow and exchanges the code into session storage", async () => {
    const { auth, session, calls, launch } = setup((url) => {
      if (url.endsWith("/start/google")) return ok({ authorization_url: "https://accounts.example/authorize" });
      return ok({ access_token: "a", refresh_token: "r", user: USER });
    });
    const user = await auth.signInWithSSO("google");
    expect(user.id).toBe("u1");
    expect(launch).toHaveBeenCalledWith({ url: "https://accounts.example/authorize", interactive: true });
    expect(JSON.parse(String(calls[0]?.init.body))).toEqual({
      redirect_uri: CALLBACK,
      challenge: expect.stringMatching(/^[a-f0-9]{64}$/),
    });
    expect(JSON.parse(String(calls[1]?.init.body))).toMatchObject({
      code: "exchange-code",
      verifier: expect.stringMatching(/^[a-zA-Z0-9_-]{43}$/),
      client_type: "CHROME_EXTENSION",
    });
    expect((await session.get("auth.refresh"))["auth.refresh"]).toBe("r");
  });

  it("maps a closed auth window to a cancellation and an unknown provider to an error", async () => {
    const launch = vi.fn(async (): Promise<string> => {
      throw new Error("The user did not approve access.");
    });
    const { auth } = setup(() => ok({ authorization_url: "https://accounts.example/authorize" }), launch);
    await expect(auth.signInWithSSO("google")).rejects.toMatchObject({ code: "CLIENT_SSO_CANCELLED" });
    // @ts-expect-error deliberately outside the SSOProvider union
    await expect(auth.signInWithSSO("github")).rejects.toMatchObject({ code: "CLIENT_SSO_UNSUPPORTED_PROVIDER" });
  });
});
