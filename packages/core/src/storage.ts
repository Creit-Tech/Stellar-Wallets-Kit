import { LocalStorageKeys, type StorageLike } from "./types.js";

export { LocalStorageKeys };
export type { StorageLike };

/**
 * Creates an isolated in-memory storage adapter. Unlike `createStorage()`,
 * this never reads or writes browser storage, which makes it the safe default
 * for independently owned kit instances.
 */
export function createMemoryStorage(): StorageLike {
  const memory = new Map<string, string>();
  return {
    getItem(key: string): string | null {
      return memory.get(key) ?? null;
    },
    setItem(key: string, value: string): void {
      memory.set(key, value);
    },
    removeItem(key: string): void {
      memory.delete(key);
    },
  };
}

/**
 * Minimal structural type for the platform `Storage` interface, so the core
 * does not need DOM lib types.
 */
interface PlatformStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Creates a guarded storage adapter.
 *
 * - Access to `localStorage` is lazy: it happens per operation, never at
 *   import time, so importing this module is SSR-safe.
 * - Security errors (e.g. cookies disabled), quota errors and any other
 *   failure fall back to an in-memory map without preventing the kit from
 *   working during the current session.
 * - An optional `namespace` prefixes every key; the default kit keeps the V2
 *   behavior (no prefix) so existing sessions survive the upgrade.
 */
export function createStorage(namespace: string = ""): StorageLike {
  const memory = new Map<string, string>();
  let useMemoryOnly = false;

  const fullKey = (key: string): string => `${namespace}${key}`;

  const localStorage = (): PlatformStorage | undefined => {
    if (useMemoryOnly) return undefined;
    try {
      return (globalThis as { localStorage?: PlatformStorage }).localStorage ?? undefined;
    } catch {
      // Accessing localStorage itself threw (security/privacy settings).
      useMemoryOnly = true;
      return undefined;
    }
  };

  return {
    getItem(key: string): string | null {
      const prefixed = fullKey(key);
      const ls = localStorage();
      if (!ls) return memory.get(prefixed) ?? null;
      try {
        return ls.getItem(prefixed);
      } catch {
        useMemoryOnly = true;
        return memory.get(prefixed) ?? null;
      }
    },

    setItem(key: string, value: string): void {
      const prefixed = fullKey(key);
      memory.set(prefixed, value);
      const ls = localStorage();
      if (!ls) return;
      try {
        ls.setItem(prefixed, value);
      } catch {
        // Quota exceeded or storage unavailable: keep the in-memory value.
        useMemoryOnly = true;
      }
    },

    removeItem(key: string): void {
      const prefixed = fullKey(key);
      memory.delete(prefixed);
      const ls = localStorage();
      if (!ls) return;
      try {
        ls.removeItem(prefixed);
      } catch {
        useMemoryOnly = true;
      }
    },
  };
}

/**
 * Reads a string value without throwing. Returns `null` for missing or
 * unreadable values.
 */
export function readStorageString(storage: StorageLike, key: LocalStorageKeys): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Reads a JSON value without throwing. Returns the `fallback` when the value
 * is missing or malformed JSON.
 */
export function readStorageJson<T>(storage: StorageLike, key: LocalStorageKeys, fallback: T): T {
  try {
    const raw = storage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

/** Writes a JSON value without throwing. */
export function writeStorageJson(storage: StorageLike, key: LocalStorageKeys, value: unknown): void {
  try {
    storage.setItem(key, JSON.stringify(value));
  } catch {
    // Persistence is best-effort; the kit keeps working from memory.
  }
}

/** Removes a key without throwing. */
export function removeStorageKey(storage: StorageLike, key: LocalStorageKeys): void {
  try {
    storage.removeItem(key);
  } catch {
    // Best-effort.
  }
}
