/**
 * The `chrome.storage.StorageArea` shape: `get(null)` returns everything. The
 * extension passes chrome.storage directly; the web app adapts sessionStorage
 * or IndexedDB to it, so outbox and study-session logic is shared verbatim.
 */
export interface StorageArea {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(values: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

/** In-memory StorageArea for tests and as a last-resort fallback. */
export function createMemoryStorageArea(): StorageArea {
  const state = new Map<string, unknown>();
  return {
    async get(keys) {
      const list = keys === null ? [...state.keys()] : Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(
        list.filter((key) => state.has(key)).map((key) => [key, structuredClone(state.get(key))]),
      );
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) state.set(key, structuredClone(value));
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) state.delete(key);
    },
  };
}

/** Exposes only the keys under `prefix` (e.g. one user's data) of a shared area. */
export function scopedStorageArea(base: StorageArea, prefix: string): StorageArea {
  const strip = (record: Record<string, unknown>) =>
    Object.fromEntries(
      Object.entries(record)
        .filter(([key]) => key.startsWith(prefix))
        .map(([key, value]) => [key.slice(prefix.length), value]),
    );
  const scope = (keys: string | string[]) => (Array.isArray(keys) ? keys : [keys]).map((key) => prefix + key);
  return {
    async get(keys) {
      return strip(await base.get(keys === null ? null : scope(keys)));
    },
    set: (values) => base.set(Object.fromEntries(Object.entries(values).map(([key, value]) => [prefix + key, value]))),
    remove: (keys) => base.remove(scope(keys)),
  };
}
