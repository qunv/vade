import { ApiError, isRecord } from "../../core/api/errors";
import { requestJSON, type FetchLike } from "../../core/api/http";
import { createSSOProof } from "../../core/auth/sso-proof";
import {
  parseAuthUser,
  type AuthSession,
  type AuthState,
  type AuthUser,
  type PasswordSetupProof,
  type SSOProvider,
} from "../../core/auth/types";

const WEB_CLIENT_HEADERS = { "Content-Type": "application/json", "X-Vade-Client": "web" } as const;
export const REFRESH_LOCK = "vade-web-refresh";
export const SSO_CALLBACK_PATH = "/auth/sso/callback";
const SSO_TRANSACTION_KEY = "vade.sso.transaction";

/** The subset of the Web Locks API this module needs (injectable for tests). */
export interface LockManagerLike {
  request<T>(name: string, callback: () => Promise<T>): Promise<T>;
}

export interface WebAuthOptions {
  /** Origin of the API; the web app is served from the same origin. */
  baseUrl: string;
  fetchImpl?: FetchLike;
  locks?: LockManagerLike;
  navigate?: (url: string) => void;
}

/**
 * Cookie-based session for the web app (WEB_APP_PLAN.md §3.3).
 *
 * The refresh token never reaches JavaScript: it lives in the HttpOnly `vade_rt`
 * cookie. The access token is kept in memory only. Refreshes are serialized with
 * a cross-tab Web Lock because the server rotates the refresh token on every use
 * and treats a reused one as theft (revoking the whole session). Two tabs
 * refreshing at once would otherwise sign the user out everywhere.
 */
export function createWebAuthSession({
  baseUrl,
  fetchImpl = (input, init) => fetch(input, init),
  locks = typeof navigator !== "undefined" && "locks" in navigator ? navigator.locks : undefined,
  navigate = (url) => window.location.assign(url),
}: WebAuthOptions): AuthSession {
  const base = baseUrl.replace(/\/+$/, "");
  let state: AuthState = { status: "loading" };
  let accessToken: string | null = null;
  let inFlight: Promise<boolean> | null = null;
  let passwordProof: PasswordSetupProof | null = null;
  const listeners = new Set<(state: AuthState) => void>();

  const setState = (next: AuthState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };

  const post = (path: string, body?: unknown) =>
    requestJSON(fetchImpl, `${base}${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: WEB_CLIENT_HEADERS,
      body: body === undefined ? undefined : JSON.stringify(body),
    });

  const acceptSession = (data: unknown): AuthUser => {
    const user = isRecord(data) ? parseAuthUser(data.user) : null;
    if (!isRecord(data) || typeof data.access_token !== "string" || !user) {
      throw new ApiError({ code: "CLIENT_AUTH_INVALID_RESPONSE" });
    }
    if (state.status === "signedIn" && state.user.id !== user.id) passwordProof = null;
    accessToken = data.access_token;
    setState({ status: "signedIn", user });
    return user;
  };

  const signedOut = () => {
    accessToken = null;
    passwordProof = null;
    setState({ status: "signedOut" });
  };

  const performRefresh = async (): Promise<boolean> => {
    try {
      acceptSession(await post("/v1/auth/web/refresh"));
      return true;
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) signedOut();
      else if (state.status === "loading") setState({ status: "unavailable" });
      return false;
    }
  };

  const refresh = (): Promise<boolean> => {
    if (!inFlight) {
      const run = locks ? locks.request(REFRESH_LOCK, performRefresh) : performRefresh();
      inFlight = run.finally(() => {
        inFlight = null;
      });
    }
    return inFlight;
  };

  async function startSSO(provider: SSOProvider, passwordSetup: boolean) {
    const { verifier, challenge } = await createSSOProof();
    const body = { redirect_uri: `${base}${SSO_CALLBACK_PATH}`, challenge };
    let data: unknown;
    if (passwordSetup) {
      if (!accessToken) throw new ApiError({ code: "CLIENT_AUTH_REQUIRED" });
      data = await requestJSON(fetchImpl, `${base}/v1/auth/web/password/start/${provider}`, {
        method: "POST",
        credentials: "same-origin",
        headers: { ...WEB_CLIENT_HEADERS, Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify(body),
      });
    } else {
      data = await post(`/v1/auth/sso/start/${provider}`, body);
    }
    const url = isRecord(data) ? data.authorization_url : undefined;
    if (typeof url !== "string" || !/^https?:\/\//.test(url)) {
      throw new ApiError({ code: "CLIENT_SSO_INVALID_RESPONSE" });
    }
    sessionStorage.setItem(SSO_TRANSACTION_KEY, JSON.stringify({ passwordSetup, verifier }));
    navigate(url);
  }

  function takeVerifier(passwordSetup: boolean): string {
    const raw = sessionStorage.getItem(SSO_TRANSACTION_KEY);
    const transaction: unknown = raw && JSON.parse(raw);
    if (
      !isRecord(transaction) ||
      transaction.passwordSetup !== passwordSetup ||
      typeof transaction.verifier !== "string"
    ) {
      throw new ApiError({ code: "CLIENT_SSO_INVALID_CODE" });
    }
    sessionStorage.removeItem(SSO_TRANSACTION_KEY);
    return transaction.verifier;
  }

  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getAccessToken: () => accessToken,
    async restore() {
      if (state.status === "unavailable") setState({ status: "loading" });
      await refresh();
      return state;
    },
    refresh,
    async signIn(email, password) {
      if (new TextEncoder().encode(password).length > 72) throw new ApiError({ code: "CLIENT_PASSWORD_TOO_LONG" });
      return acceptSession(await post("/v1/auth/web/signin", { email: email.trim(), password }));
    },
    async signUp(displayName, email, password) {
      if (new TextEncoder().encode(password).length > 72) throw new ApiError({ code: "CLIENT_PASSWORD_TOO_LONG" });
      await post("/v1/auth/signup", { display_name: displayName.trim(), email: email.trim(), password });
    },
    async signOut() {
      try {
        await post("/v1/auth/web/logout");
      } catch {
        // Signing out locally must always work; the server revokes on its own expiry.
      }
      signedOut();
    },
    async ssoProviders() {
      const data = await requestJSON(fetchImpl, `${base}/v1/auth/sso/providers`, { method: "GET" });
      const record = isRecord(data) ? data : {};
      return { google: record.google === true, apple: record.apple === true };
    },
    startSSO: (provider) => startSSO(provider, false),
    async exchangeSSOCode(code) {
      return acceptSession(await post("/v1/auth/web/sso/exchange", { code, verifier: takeVerifier(false) }));
    },
    async exchangeHandoffCode(code) {
      return acceptSession(await post("/v1/auth/web/handoff/exchange", { code }));
    },
    passwordSetup: {
      start: (provider) => startSSO(provider, true),
      finish(code) {
        if (state.status !== "signedIn") throw new ApiError({ code: "CLIENT_AUTH_REQUIRED" });
        passwordProof = { code, verifier: takeVerifier(true) };
      },
      takeProof() {
        const proof = passwordProof;
        passwordProof = null;
        return proof;
      },
    },
  };
}
