import { createMemoryStorageArea, type StorageArea } from "../../core/storage-area";

/** StorageArea over Web Storage (sessionStorage for study sessions). */
export function createWebStorageArea(storage: Storage | undefined, prefix: string): StorageArea {
  if (!storage) return createMemoryStorageArea();
  const keysWithPrefix = () => {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(prefix)) keys.push(key.slice(prefix.length));
    }
    return keys;
  };
  const read = (key: string): unknown => {
    const raw = storage.getItem(prefix + key);
    if (raw === null) return undefined;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      return undefined;
    }
  };
  return {
    async get(keys) {
      const list = keys === null ? keysWithPrefix() : Array.isArray(keys) ? keys : [keys];
      const entries = list.map((key) => [key, read(key)] as const).filter(([, value]) => value !== undefined);
      return Object.fromEntries(entries);
    },
    async set(values) {
      for (const [key, value] of Object.entries(values)) storage.setItem(prefix + key, JSON.stringify(value));
    },
    async remove(keys) {
      for (const key of Array.isArray(keys) ? keys : [keys]) storage.removeItem(prefix + key);
    },
  };
}

const DB_NAME = "vade";
const DB_VERSION = 1;
const STORE = "kv";

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

function done(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = tx.onerror = () => reject(tx.error ?? new Error("IndexedDB transaction failed"));
  });
}

/**
 * Durable StorageArea on IndexedDB (the review outbox). Falls back to memory if
 * IndexedDB is unavailable, so studying still works; answers then only survive
 * until the tab closes.
 */
export function createIndexedDbArea(factory: IDBFactory | undefined = globalThis.indexedDB): StorageArea {
  if (!factory) return createMemoryStorageArea();
  let opened: Promise<IDBDatabase> | null = null;
  const db = () => {
    opened ??= new Promise<IDBDatabase>((resolve, reject) => {
      const req = factory.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error("IndexedDB open failed"));
    });
    return opened;
  };
  let fallback: StorageArea | null = null;
  const withDb = async <T>(
    run: (database: IDBDatabase) => Promise<T>,
    viaFallback: (area: StorageArea) => Promise<T>,
  ) => {
    if (fallback) return viaFallback(fallback);
    try {
      return await run(await db());
    } catch (error) {
      if (opened && (await opened.then(() => true).catch(() => false))) throw error;
      fallback = createMemoryStorageArea();
      return viaFallback(fallback);
    }
  };
  return {
    get: (keys) =>
      withDb(
        async (database) => {
          const store = database.transaction(STORE, "readonly").objectStore(STORE);
          if (keys === null) {
            const [allKeys, values] = await Promise.all([request(store.getAllKeys()), request(store.getAll())]);
            return Object.fromEntries(allKeys.map((key, index) => [String(key), values[index]]));
          }
          const list = Array.isArray(keys) ? keys : [keys];
          const values = await Promise.all(list.map((key) => request(store.get(key))));
          return Object.fromEntries(
            list.map((key, index) => [key, values[index]]).filter(([, value]) => value !== undefined),
          );
        },
        (area) => area.get(keys),
      ),
    set: (values) =>
      withDb(
        async (database) => {
          const tx = database.transaction(STORE, "readwrite");
          for (const [key, value] of Object.entries(values)) tx.objectStore(STORE).put(value, key);
          await done(tx);
        },
        (area) => area.set(values),
      ),
    remove: (keys) =>
      withDb(
        async (database) => {
          const tx = database.transaction(STORE, "readwrite");
          for (const key of Array.isArray(keys) ? keys : [keys]) tx.objectStore(STORE).delete(key);
          await done(tx);
        },
        (area) => area.remove(keys),
      ),
  };
}
