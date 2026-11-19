// Ports are the only way core and ui reach platform capabilities.
// Implementations live in src/platform/web and src/platform/extension.
import type { ApiClient } from "./api/client";
import type { AuthSession } from "./auth/types";
import type { AppSettings } from "./settings/settings";
import type { StorageArea } from "./storage-area";

export type PlatformKind = "web" | "extension";

/** Small persistent key/value store for non-secret, per-device state. */
export interface KvStore {
  get<T>(key: string): T | undefined;
  set(key: string, value: unknown): void;
  remove(key: string): void;
}

export interface SettingsStore {
  get(): AppSettings;
  save(patch: Partial<AppSettings>): AppSettings;
  subscribe(listener: (settings: AppSettings) => void): () => void;
}

export interface PlatformInfo {
  readonly kind: PlatformKind;
  readonly version: string;
}

export interface Platform extends PlatformInfo {
  readonly auth: AuthSession;
  readonly api: ApiClient;
  readonly settings: SettingsStore;
  /**
   * Per-user stores for study state: `session` holds the current study session,
   * `outbox` the durable queue of review answers waiting to sync.
   */
  studyStorage(userId: string): { readonly session: StorageArea; readonly outbox: StorageArea };
  /** Browser languages used to resolve the "system" UI locale. */
  readonly browserLocales: readonly string[];
}
