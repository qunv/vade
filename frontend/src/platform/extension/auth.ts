// Worker-owned session for the extension, ported from extension/chrome/lib/api.js.
// Tokens live only in chrome.storage.session (legacy keys, so an upgrade keeps them while the
// browser stays open). The worker is the single refresher: refresh tokens rotate on every use.
import { ApiError, isRecord } from "../../core/api/errors";
import { requestJSON, type FetchLike } from "../../core/api/http";
import {
  parseAuthUser,
  type AuthSession,
  type AuthState,
  type AuthUser,
  type SSOProvider,
} from "../../core/auth/types";
import type { StorageArea } from "../../core/storage-area";

export const SESSION_KEYS = { access: "auth.access", refresh: "auth.refresh", user: "user" } as const;
export const INSTALLATION_KEY_KEY = "installationKey";
export const INSTALLATION_ID_KEY = "installationId";
export const SSO_REDIRECT_PATH = "vade-sso";
const CLIENT_TYPE = "CHROME_EXTENSION";
const MAX_PASSWORD_BYTES = 72;

export interface WorkerAuth extends AuthSession {
  /** Re-reads the session from storage so the synchronous access token is current after a worker restart. */
  hydrate(): Promise<void>;
  status(): Promise<{ authenticated: boolean; user: AuthUser | null }>;
  signInWithSSO(provider: SSOProvider): Promise<AuthUser>;
}

export interface WorkerAuthOptions {
  session: StorageArea;
  local: StorageArea;
  getBaseUrl: () => Promise<string>;
  fetchImpl?: FetchLike;
  identity: Pick<typeof chrome.identity, "getRedirectURL" | "launchWebAuthFlow">;
  /** Runs after the local session is gone, whether the user signed out or a refresh failed. */
  onSignedOut?: () => Promise<void>;
}

export async function ensureInstallationKey(local: StorageArea): Promise<string> {
  const stored = (await local.get(INSTALLATION_KEY_KEY))[INSTALLATION_KEY_KEY];
  if (typeof stored === "string" && stored) return stored;
  const key = crypto.randomUUID();
  await local.set({ [INSTALLATION_KEY_KEY]: key });
  return key;
}

/** Accepts only the Chrome identity callback of this extension and returns its one-time code. */
export function parseSSORedirect(finalURL: string | undefined, expectedRedirectURI: string): string {
  let actual: URL;
  let expected: URL;
  try {
    actual = new URL(String(finalURL));
    expected = new URL(expectedRedirectURI);
  } catch {
    throw new ApiError({ code: "CLIENT_SSO_INVALID_REDIRECT" });
  }
  if (actual.origin !== expected.origin || actual.pathname !== expected.pathname) {
    throw new ApiError({ code: "CLIENT_SSO_UNEXPECTED_REDIRECT" });
  }
  const providerError = actual.searchParams.get("error");
  if (providerError) throw new ApiError({ code: `CLIENT_SSO_${providerError.toUpperCase()}` });
  const code = actual.searchParams.get("code");
  if (!code || code.length > 1024) throw new ApiError({ code: "CLIENT_SSO_INVALID_CODE" });
  return code;
}

export function createWorkerAuth({
  session,
  local,
  getBaseUrl,
  fetchImpl = (input, init) => fetch(input, init),
  identity,
  onSignedOut,
}: WorkerAuthOptions): WorkerAuth {
  let accessToken: string | null = null;
  let state: AuthState = { status: "loading" };
  let inFlight: Promise<boolean> | null = null;
  const listeners = new Set<(state: AuthState) => void>();

  const setState = (next: AuthState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };

  const post = async (path: string, body?: unknown, headers: Record<string, string> = {}) => {
    const base = (await getBaseUrl()).replace(/\/+$/, "");
    return requestJSON(fetchImpl, `${base}${path}`, {
      method: "POST",
      headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  const storedString = async (key: string): Promise<string | null> => {
    const value = (await session.get(key))[key];
    return typeof value === "string" && value ? value : null;
  };

  async function hydrate(): Promise<void> {
    const stored = await session.get([SESSION_KEYS.access, SESSION_KEYS.user]);
    const access = stored[SESSION_KEYS.access];
    accessToken = typeof access === "string" && access ? access : null;
    const user = parseAuthUser(stored[SESSION_KEYS.user]);
    setState(accessToken && user ? { status: "signedIn", user } : { status: "signedOut" });
  }

  async function clearLocalSession(): Promise<void> {
    accessToken = null;
    await session.remove([SESSION_KEYS.access, SESSION_KEYS.refresh, SESSION_KEYS.user]);
    setState({ status: "signedOut" });
    await onSignedOut?.();
  }

  async function persist(data: unknown): Promise<AuthUser> {
    const user = isRecord(data) ? parseAuthUser(data.user) : null;
    if (!isRecord(data) || typeof data.access_token !== "string" || typeof data.refresh_token !== "string" || !user) {
      throw new ApiError({ code: "CLIENT_AUTH_INVALID_RESPONSE" });
    }
    await session.set({
      [SESSION_KEYS.access]: data.access_token,
      [SESSION_KEYS.refresh]: data.refresh_token,
      [SESSION_KEYS.user]: data.user,
    });
    accessToken = data.access_token;
    setState({ status: "signedIn", user });
    return user;
  }

  async function performRefresh(): Promise<boolean> {
    const refreshToken = await storedString(SESSION_KEYS.refresh);
    if (!refreshToken) return false;
    try {
      const data = await post("/v1/auth/refresh", undefined, { Authorization: `Bearer ${refreshToken}` });
      if (!isRecord(data) || typeof data.access_token !== "string" || !data.access_token) return false;
      const values: Record<string, unknown> = { [SESSION_KEYS.access]: data.access_token };
      // The server rotates the refresh token: keeping the old one would be treated as reuse.
      if (typeof data.refresh_token === "string" && data.refresh_token)
        values[SESSION_KEYS.refresh] = data.refresh_token;
      await session.set(values);
      accessToken = data.access_token;
      return true;
    } catch {
      await clearLocalSession();
      return false;
    }
  }

  async function signInWithSSO(provider: SSOProvider): Promise<AuthUser> {
    if (provider !== "google" && provider !== "apple") throw new ApiError({ code: "CLIENT_SSO_UNSUPPORTED_PROVIDER" });
    const redirectURI = identity.getRedirectURL(SSO_REDIRECT_PATH);
    const start = await post(`/v1/auth/sso/start/${provider}`, { redirect_uri: redirectURI });
    const authorizationUrl = isRecord(start) ? start.authorization_url : undefined;
    if (typeof authorizationUrl !== "string" || !authorizationUrl) {
      throw new ApiError({ code: "CLIENT_SSO_INVALID_RESPONSE" });
    }
    let finalURL: string | undefined;
    try {
      finalURL = await identity.launchWebAuthFlow({ url: authorizationUrl, interactive: true });
    } catch (error) {
      throw new ApiError({
        code: "CLIENT_SSO_CANCELLED",
        serverMessage: error instanceof Error ? error.message : "",
      });
    }
    const code = parseSSORedirect(finalURL, redirectURI);
    const idfa = await ensureInstallationKey(local);
    return persist(await post("/v1/auth/sso/exchange", { code, idfa, client_type: CLIENT_TYPE }));
  }

  const unsupported = (): never => {
    throw new ApiError({ code: "CLIENT_UNSUPPORTED_OPERATION" });
  };

  return {
    hydrate,
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getAccessToken: () => accessToken,
    async restore() {
      await hydrate();
      return state;
    },
    refresh() {
      // Concurrent callers share one request: a second refresh would reuse a rotated token.
      inFlight ??= performRefresh().finally(() => {
        inFlight = null;
      });
      return inFlight;
    },
    async status() {
      await hydrate();
      return { authenticated: accessToken !== null, user: state.status === "signedIn" ? state.user : null };
    },
    async signIn(email, password) {
      const idfa = await ensureInstallationKey(local);
      return persist(await post("/v1/auth/signin", { email, password, idfa, client_type: CLIENT_TYPE }));
    },
    async signUp(displayName, email, password) {
      if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
        throw new ApiError({ code: "CLIENT_PASSWORD_TOO_LONG" });
      }
      // Signup creates an account, not a session: the learner signs in explicitly.
      await post("/v1/auth/signup", { display_name: displayName.trim(), email: email.trim(), password });
    },
    async signOut() {
      const refreshToken = await storedString(SESSION_KEYS.refresh);
      if (refreshToken) {
        try {
          await post("/v1/auth/logout", undefined, { Authorization: `Bearer ${refreshToken}` });
        } catch {
          // Local sign-out must always succeed; server-side expiry covers the offline case.
        }
      }
      await clearLocalSession();
    },
    async ssoProviders() {
      const base = (await getBaseUrl()).replace(/\/+$/, "");
      const raw = await requestJSON(fetchImpl, `${base}/v1/auth/sso/providers`, { method: "GET" });
      const data = isRecord(raw) ? raw : {};
      return { google: data.google === true, apple: data.apple === true };
    },
    async startSSO(provider) {
      await signInWithSSO(provider);
    },
    signInWithSSO,
    exchangeSSOCode: async () => unsupported(),
    exchangeHandoffCode: async () => unsupported(),
  };
}
