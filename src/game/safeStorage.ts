// Safe Web Storage wrappers with in-memory fallback for restricted iframes (?embed=1, blocked 3P storage).

export type StorageKind = "local" | "session";

const memoryFallback: Record<StorageKind, Map<string, string>> = {
  local: new Map<string, string>(),
  session: new Map<string, string>(),
};

function resolveStorage(kind: StorageKind): Storage | null {
  try {
    if (typeof window === "undefined") return null;
    return kind === "session" ? window.sessionStorage : window.localStorage;
  } catch {
    return null;
  }
}

export function safeStorageGet(key: string, kind: StorageKind = "local"): string | null {
  try {
    const store = resolveStorage(kind);
    if (store) {
      const val = store.getItem(key);
      if (val !== null) return val;
    }
  } catch {
    // Fallback to in-memory map when storage access throws SecurityError/QuotaExceededError
  }
  return memoryFallback[kind].has(key) ? (memoryFallback[kind].get(key) ?? null) : null;
}

export function safeStorageSet(key: string, value: string, kind: StorageKind = "local"): void {
  memoryFallback[kind].set(key, value);
  try {
    const store = resolveStorage(kind);
    store?.setItem(key, value);
  } catch {
    // Keep value in memoryFallback
  }
}

export function safeStorageRemove(key: string, kind: StorageKind = "local"): void {
  memoryFallback[kind].delete(key);
  try {
    const store = resolveStorage(kind);
    store?.removeItem(key);
  } catch {
    // Already removed from memoryFallback
  }
}
