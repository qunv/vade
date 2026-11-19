import type { KvStore } from "../../core/ports";

/**
 * JSON key/value store over Web Storage. Storage can be unavailable (private
 * mode, blocked site data), so every access is guarded and degrades to memory.
 */
export function createWebKvStore(storage: Storage | undefined, prefix = "vade."): KvStore {
  const memory = new Map<string, string>();
  const read = (key: string) => {
    try {
      return storage ? storage.getItem(prefix + key) : (memory.get(key) ?? null);
    } catch {
      return memory.get(key) ?? null;
    }
  };
  return {
    get<T>(key: string): T | undefined {
      const raw = read(key);
      if (raw === null) return undefined;
      try {
        return JSON.parse(raw) as T;
      } catch {
        return undefined;
      }
    },
    set(key, value) {
      const raw = JSON.stringify(value);
      memory.set(key, raw);
      try {
        storage?.setItem(prefix + key, raw);
      } catch {
        // Keep the in-memory copy; the preference just won't survive a reload.
      }
    },
    remove(key) {
      memory.delete(key);
      try {
        storage?.removeItem(prefix + key);
      } catch {
        // ignore
      }
    },
  };
}
