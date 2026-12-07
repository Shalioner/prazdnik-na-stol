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

export interface LocalBrowserStoreOptions {
  broadcast?: boolean;
}

export class LocalBrowserStoreClient implements TransportClient {
  private storage: KeyValueStorage;
  private channel: BroadcastChannel | null = null;
  private state: LiveRootState;

  constructor(storage?: KeyValueStorage, options?: LocalBrowserStoreOptions) {
    const useCustomStorage = Boolean(storage);
    this.storage = storage ?? resolveBrowserStorage();
    this.state = this.load();
    const enableBroadcast = options?.broadcast ?? !useCustomStorage;
    try {
      if (enableBroadcast && typeof BroadcastChannel !== "undefined") {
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

export interface HttpApiClientOptions {
  timeoutMs?: number;
  getAuthHeaders?: () => Record<string, string> | Promise<Record<string, string>>;
}

export class HttpApiClient implements TransportClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly getAuthHeaders?: HttpApiClientOptions["getAuthHeaders"];

  constructor(baseUrl: string, options: HttpApiClientOptions = {}) {
    this.baseUrl = baseUrl.replace(/\/+$/, "");
    this.timeoutMs = options.timeoutMs ?? 10_000;
    this.getAuthHeaders = options.getAuthHeaders;
  }

  private resolveUrl(path: string): string {
    const clean = path.startsWith("/") ? path : `/${path}`;
    const baseHasApiPrefix = /\/api\/v\d+$/i.test(this.baseUrl);
    if (baseHasApiPrefix && /^\/api\/v\d+(?:\/|$)/i.test(clean)) {
      return `${this.baseUrl}${clean.replace(/^\/api\/v\d+/i, "")}`;
    }
    if (clean.startsWith("/api/") || baseHasApiPrefix) {
      return `${this.baseUrl}${clean}`;
    }
    return `${this.baseUrl}/api/v1${clean}`;
  }

  private async request<T>(
    method: "GET" | "POST",
    path: string,
    body?: Record<string, unknown>,
  ): Promise<ApiEnvelope<T>> {
    const authHeaders = this.getAuthHeaders ? await this.getAuthHeaders() : {};
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(this.resolveUrl(path), {
        method,
        headers: {
          ...(method === "POST" ? { "Content-Type": "application/json" } : {}),
          ...authHeaders,
        },
        body: method === "POST" ? JSON.stringify(body ?? {}) : undefined,
        signal: controller.signal,
      });
      if (!res.ok) {
        const errText = `HTTP ${res.status}: ${res.statusText || "Request failed"}`;
        try {
          const parsed = (await res.json()) as Partial<ApiEnvelope<T>> & {
            code?: string;
            message?: string;
          };
          if (parsed && typeof parsed === "object") {
            const innerData =
              parsed.data && typeof parsed.data === "object"
                ? (parsed.data as Record<string, unknown>)
                : {};
            return {
              success: false,
              error: typeof parsed.error === "string" && parsed.error
                ? parsed.error
                : typeof parsed.message === "string" && parsed.message
                  ? parsed.message
                  : errText,
              data: {
                ...innerData,
                ...(typeof parsed.code === "string" && !("code" in innerData)
                  ? { code: parsed.code }
                  : {}),
                status: res.status,
                httpStatus: res.status,
              } as T & { status: number; httpStatus?: number; error?: string },
            };
          }
        } catch {
          // Non-JSON error body falls back to HTTP status string
        }
        return {
          success: false,
          error: errText,
          data: { status: res.status, httpStatus: res.status, error: errText } as T & {
            status: number;
            httpStatus?: number;
            error?: string;
          },
        };
      }
      return (await res.json()) as ApiEnvelope<T>;
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.name === "AbortError"
          ? `Timeout after ${this.timeoutMs}ms`
          : err instanceof Error
            ? err.message
            : "Network error";
      return {
        success: false,
        error: msg,
        data: { status: 0, error: msg } as T & { status: number; error?: string },
      };
    } finally {
      clearTimeout(timer);
    }
  }

  async get<T = Record<string, unknown>>(path: string): Promise<ApiEnvelope<T>> {
    return this.request<T>("GET", path);
  }

  async post<T = Record<string, unknown>>(
    path: string,
    body: Record<string, unknown> = {},
  ): Promise<ApiEnvelope<T>> {
    return this.request<T>("POST", path, body);
  }

  exportState(): string {
    return JSON.stringify({ mode: "http", baseUrl: this.baseUrl });
  }

  resetState(): void {
    // Remote server manages its own persistence
  }
}

export function createApiClient(options?: HttpApiClientOptions): TransportClient {
  let apiBase = "";
  try {
    const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env;
    apiBase = env?.VITE_X5_API_BASE?.trim() || "";
  } catch {
    apiBase = "";
  }
  if (apiBase) {
    return new HttpApiClient(apiBase, options);
  }
  return new LocalBrowserStoreClient();
}

export const apiClient: TransportClient = createApiClient();
