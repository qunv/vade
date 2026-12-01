// Worker-owned session for the extension, ported from extension/chrome/lib/api.js.
// Tokens live only in chrome.storage.session and are bound to the API base that issued them.
import { ApiError, isRecord } from "../../core/api/errors";
import { requestJSON, type FetchLike } from "../../core/api/http";
import { createSSOProof } from "../../core/auth/sso-proof";
import {
  parseAuthUser,
  type AuthSession,
  type AuthState,
  type AuthUser,
  type SSOProvider,
} from "../../core/auth/types";
import type { StorageArea } from "../../core/storage-area";

export const SESSION_KEYS = {
  access: "auth.access",
  refresh: "auth.refresh",
  user: "user",
  base: "auth.base",
  id: "auth.id",
} as const;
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
  readSession(): Promise<WorkerSession | null>;
  refreshSession(session: WorkerSession): Promise<boolean>;
  discardOtherServerSession(): Promise<void>;
}

export interface ExtensionAccount {
  readonly baseUrl: string;
  readonly userId: string;
}

export interface WorkerSession extends ExtensionAccount {
  readonly id: string;
  readonly accessToken: string;
  readonly refreshToken: string;
  readonly user: AuthUser;
}

export function sameAccount(account: ExtensionAccount, other: unknown): boolean {
  return isRecord(other) && account.baseUrl === other.baseUrl && account.userId === other.userId;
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
  let sessionWrites = Promise.resolve<unknown>(undefined);
  let authOperation = 0;
  const listeners = new Set<(state: AuthState) => void>();

  const setState = (next: AuthState) => {
    state = next;
    for (const listener of listeners) listener(state);
  };

  const post = (base: string, path: string, body?: unknown, headers: Record<string, string> = {}) => {
    return requestJSON(fetchImpl, `${base}${path}`, {
      method: "POST",
      redirect: "error",
      headers: body === undefined ? headers : { "Content-Type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  };

  function serialize<T>(run: () => Promise<T>): Promise<T> {
    const pending = sessionWrites.then(run);
    sessionWrites = pending.catch(() => undefined);
    return pending;
  }

  async function readSession(): Promise<WorkerSession | null> {
    const stored = await session.get(Object.values(SESSION_KEYS));
    const baseUrl = await getBaseUrl();
    const access = stored[SESSION_KEYS.access];
    const refresh = stored[SESSION_KEYS.refresh];
    const id = stored[SESSION_KEYS.id];
    const user = parseAuthUser(stored[SESSION_KEYS.user]);
    if (
      stored[SESSION_KEYS.base] !== baseUrl ||
      typeof id !== "string" ||
      !user ||
      typeof access !== "string" ||
      !access ||
      typeof refresh !== "string" ||
      !refresh
    )
      return null;
    return { baseUrl, userId: user.id, id, user, accessToken: access, refreshToken: refresh };
  }

  async function hydrate(): Promise<void> {
    const current = await readSession();
    accessToken = current?.accessToken ?? null;
    setState(current ? { status: "signedIn", user: current.user } : { status: "signedOut" });
  }

  async function clearLocalSession(): Promise<void> {
    accessToken = null;
    await session.remove(Object.values(SESSION_KEYS));
    setState({ status: "signedOut" });
    await onSignedOut?.();
  }

  async function persist(baseUrl: string, operation: number, data: unknown): Promise<AuthUser> {
    const user = isRecord(data) ? parseAuthUser(data.user) : null;
    if (!isRecord(data) || typeof data.access_token !== "string" || typeof data.refresh_token !== "string" || !user) {
      throw new ApiError({ code: "CLIENT_AUTH_INVALID_RESPONSE" });
    }
    const tokens = { access: data.access_token, refresh: data.refresh_token, user: data.user };
    return serialize(async () => {
      if ((await getBaseUrl()) !== baseUrl || operation !== authOperation) {
        throw new ApiError({ code: "CLIENT_AUTH_REQUIRED" });
      }
      await session.set({
        [SESSION_KEYS.access]: tokens.access,
        [SESSION_KEYS.refresh]: tokens.refresh,
        [SESSION_KEYS.user]: tokens.user,
        [SESSION_KEYS.base]: baseUrl,
        [SESSION_KEYS.id]: crypto.randomUUID(),
      });
      accessToken = tokens.access;
      setState({ status: "signedIn", user });
      return user;
    });
  }

  function refreshSession(expected: WorkerSession): Promise<boolean> {
    return serialize(async () => {
      const current = await readSession();
      if (!current || current.id !== expected.id || !sameAccount(current, expected)) return false;
      if (current.accessToken !== expected.accessToken) return true;
      try {
        const data = await post(current.baseUrl, "/v1/auth/refresh", undefined, {
          Authorization: `Bearer ${current.refreshToken}`,
        });
        if ((await getBaseUrl()) !== current.baseUrl) return false;
        if (
          !isRecord(data) ||
          typeof data.access_token !== "string" ||
          !data.access_token ||
          typeof data.refresh_token !== "string" ||
          !data.refresh_token
        )
          return false;
        await session.set({ [SESSION_KEYS.access]: data.access_token, [SESSION_KEYS.refresh]: data.refresh_token });
        accessToken = data.access_token;
        return true;
      } catch (error) {
        if (error instanceof ApiError && error.status === 401) await clearLocalSession();
        return false;
      }
    });
  }

  async function signInWithSSO(provider: SSOProvider): Promise<AuthUser> {
    if (provider !== "google" && provider !== "apple") throw new ApiError({ code: "CLIENT_SSO_UNSUPPORTED_PROVIDER" });
    const operation = ++authOperation;
    const baseUrl = await getBaseUrl();
    const redirectURI = identity.getRedirectURL(SSO_REDIRECT_PATH);
    const { verifier, challenge } = await createSSOProof();
    const start = await post(baseUrl, `/v1/auth/sso/start/${provider}`, { redirect_uri: redirectURI, challenge });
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
    if ((await getBaseUrl()) !== baseUrl || operation !== authOperation)
      throw new ApiError({ code: "CLIENT_AUTH_REQUIRED" });
    return persist(
      baseUrl,
      operation,
      await post(baseUrl, "/v1/auth/sso/exchange", { code, verifier, idfa, client_type: CLIENT_TYPE }),
    );
  }

  const unsupported = (): never => {
    throw new ApiError({ code: "CLIENT_UNSUPPORTED_OPERATION" });
  };

  return {
    hydrate,
    readSession,
    refreshSession,
    discardOtherServerSession: () =>
      serialize(async () => {
        const stored = await session.get([SESSION_KEYS.base, SESSION_KEYS.access, SESSION_KEYS.refresh]);
        if (
          (stored[SESSION_KEYS.access] || stored[SESSION_KEYS.refresh]) &&
          stored[SESSION_KEYS.base] !== (await getBaseUrl())
        ) {
          await clearLocalSession();
        }
      }),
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
    async refresh() {
      const current = await readSession();
      return current ? refreshSession(current) : false;
    },
    async status() {
      await hydrate();
      return { authenticated: accessToken !== null, user: state.status === "signedIn" ? state.user : null };
    },
    async signIn(email, password) {
      const operation = ++authOperation;
      const baseUrl = await getBaseUrl();
      const idfa = await ensureInstallationKey(local);
      return persist(
        baseUrl,
        operation,
        await post(baseUrl, "/v1/auth/signin", { email, password, idfa, client_type: CLIENT_TYPE }),
      );
    },
    async signUp(displayName, email, password) {
      if (new TextEncoder().encode(password).length > MAX_PASSWORD_BYTES) {
        throw new ApiError({ code: "CLIENT_PASSWORD_TOO_LONG" });
      }
      // Signup creates an account, not a session: the learner signs in explicitly.
      await post(await getBaseUrl(), "/v1/auth/signup", {
        display_name: displayName.trim(),
        email: email.trim(),
        password,
      });
    },
    signOut() {
      authOperation += 1;
      return serialize(async () => {
        const current = await readSession();
        await clearLocalSession();
        if (current) {
          try {
            await post(current.baseUrl, "/v1/auth/logout", undefined, {
              Authorization: `Bearer ${current.refreshToken}`,
            });
          } catch {
            // Local sign-out still succeeds when the server is unreachable.
          }
        }
      });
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
