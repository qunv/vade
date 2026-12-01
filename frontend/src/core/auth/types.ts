export interface AuthUser {
  readonly id: string;
  readonly email: string;
  readonly displayName: string;
}

export type AuthState =
  | { readonly status: "loading" }
  | { readonly status: "signedOut" }
  | { readonly status: "signedIn"; readonly user: AuthUser }
  /** The server could not be reached while restoring; the session may still be valid. */
  | { readonly status: "unavailable" };

export type SSOProvider = "google" | "apple";

export interface PasswordSetupProof {
  readonly code: string;
  readonly verifier: string;
}

/**
 * Platform-neutral session contract. The web implementation keeps the refresh
 * token in an HttpOnly cookie and the access token in memory; the extension
 * implementation will use chrome.storage.session.
 */
export interface AuthSession {
  getState(): AuthState;
  subscribe(listener: (state: AuthState) => void): () => void;
  /** Current access token, or null when signed out. */
  getAccessToken(): string | null;
  /** Restores a session on startup (e.g. from the refresh cookie). */
  restore(): Promise<AuthState>;
  /** Obtains a fresh access token. Concurrent calls share one request. */
  refresh(): Promise<boolean>;
  signIn(email: string, password: string): Promise<AuthUser>;
  signUp(displayName: string, email: string, password: string): Promise<void>;
  signOut(): Promise<void>;
  ssoProviders(): Promise<Readonly<Record<SSOProvider, boolean>>>;
  /** Starts the provider flow; the browser leaves the page on success. */
  startSSO(provider: SSOProvider): Promise<void>;
  exchangeSSOCode(code: string): Promise<AuthUser>;
  exchangeHandoffCode(code: string): Promise<AuthUser>;
  readonly passwordSetup?: {
    start(provider: SSOProvider): Promise<void>;
    finish(code: string): void;
    takeProof(): PasswordSetupProof | null;
  };
}

export function parseAuthUser(value: unknown): AuthUser | null {
  if (typeof value !== "object" || value === null) return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw.id !== "string" || typeof raw.email !== "string") return null;
  return { id: raw.id, email: raw.email, displayName: typeof raw.display_name === "string" ? raw.display_name : "" };
}
