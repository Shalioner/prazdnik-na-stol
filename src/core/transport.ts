import { createInitialRootState, dispatchX5Action, normalizeRootState } from "./engine";
import type { ApiEnvelope, LiveRootState, TransportClient } from "./types";

const STORAGE_KEY = "x5_vyruchaem_state_v2";
const BROADCAST_NAME = "x5_vyruchaem_sync_v2";

interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

function createMemoryStorage(): KeyValueStorage {
  const mem = new Map<string, string>();
  return {
    getItem: (k) => mem.get(k) ?? null,
    setItem: (k, v) => {
      mem.set(k, v);
    },
    removeItem: (k) => {
      mem.delete(k);
    },
  };
}

function resolveBrowserStorage(): KeyValueStorage {
  try {
    if (typeof globalThis !== "undefined" && "localStorage" in globalThis && globalThis.localStorage) {
      return globalThis.localStorage;
    }
  } catch {
    // Restricted storage mode: fall back cleanly to memory
  }
  return createMemoryStorage();
}

export class LocalBrowserStoreClient implements TransportClient {
  private storage: KeyValueStorage;
  private channel: BroadcastChannel | null = null;
  private state: LiveRootState;

  constructor(storage?: KeyValueStorage) {
    this.storage = storage ?? resolveBrowserStorage();
    this.state = this.load();
    try {
      if (typeof BroadcastChannel !== "undefined") {
        this.channel = new BroadcastChannel(BROADCAST_NAME);
        this.channel.onmessage = () => {
          this.state = this.load();
        };
      }
    } catch {
      this.channel = null;
    }
  }

  private load(): LiveRootState {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (raw) {
        return normalizeRootState(JSON.parse(raw) as Partial<LiveRootState>);
      }
    } catch {
      // Corrupt state falls back to initial clean state
    }
    const fresh = createInitialRootState();
    this.save(fresh);
    return fresh;
  }

  private save(next: LiveRootState) {
    this.state = next;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(next));
      this.channel?.postMessage({ updatedAt: Date.now() });
    } catch {
      // Ignore quota errors in memory fallback
    }
  }

  async get<T = Record<string, unknown>>(path: string): Promise<ApiEnvelope<T>> {
    this.state = this.load();
    const res = dispatchX5Action(this.state, "GET", path, {});
    return res.payload as ApiEnvelope<T>;
  }

  async post<T = Record<string, unknown>>(
    path: string,
    body: Record<string, unknown> = {},
  ): Promise<ApiEnvelope<T>> {
    this.state = this.load();
    const res = dispatchX5Action(this.state, "POST", path, body);
    if (res.state !== this.state) {
      this.save(res.state);
    }
    return res.payload as ApiEnvelope<T>;
  }

  exportState(): string {
    return JSON.stringify(this.state, null, 2);
  }

  resetState(): void {
    const fresh = createInitialRootState();
    this.storage.removeItem(STORAGE_KEY);
    this.save(fresh);
  }
}

export class HttpApiClient implements TransportClient {
  private readonly baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
  }

  private resolveUrl(path: string): string {
    const clean = path.startsWith("/") ? path : `/${path}`;
    const apiPath = clean.startsWith("/api/") ? clean : `/api/v1${clean}`;
    return `${this.baseUrl}${apiPath}`;
  }

  async get<T = Record<string, unknown>>(path: string): Promise<ApiEnvelope<T>> {
    const res = await fetch(this.resolveUrl(path));
    return (await res.json()) as ApiEnvelope<T>;
  }

  async post<T = Record<string, unknown>>(
    path: string,
    body: Record<string, unknown> = {},
  ): Promise<ApiEnvelope<T>> {
    const res = await fetch(this.resolveUrl(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    return (await res.json()) as ApiEnvelope<T>;
  }

  exportState(): string {
    return JSON.stringify({ mode: "http", baseUrl: this.baseUrl });
  }

  resetState(): void {
    // Remote server manages its own persistence
  }
}

export function createApiClient(): TransportClient {
  let apiBase = "";
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    apiBase = env?.VITE_X5_API_BASE?.trim() || "";
  } catch {
    apiBase = "";
  }
  if (apiBase) {
    return new HttpApiClient(apiBase);
  }
  return new LocalBrowserStoreClient();
}

export const apiClient: TransportClient = createApiClient();
