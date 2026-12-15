export interface ApiValidationDetail {
  field: string;
  reason: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  request_id: string;
  details: ApiValidationDetail[] | null;
  is_crisis_signal: boolean;
}

export interface ApiMeta {
  next_cursor?: string | null;
  [key: string]: unknown;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta?: ApiMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: ApiErrorPayload;
}

export class ApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly request_id: string;
  public readonly details: ApiValidationDetail[] | null;
  public readonly is_crisis_signal: boolean;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = "ApiError";
    this.status = status;
    this.code = payload.code;
    this.request_id = payload.request_id;
    this.details = payload.details ?? null;
    this.is_crisis_signal = Boolean(payload.is_crisis_signal);
  }
}

export interface ApiRequestOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  accessToken?: string | null;
  idempotencyKey?: string;
  _isRetry?: boolean;
}

import type { AuthBroadcastMessage, Platform } from "./platform/types";
import { AUTH_LOGOUT_EVENT, createWebPlatform } from "./platform/web";

export { AUTH_LOGOUT_EVENT };

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function buildUrl(path: string): string {
  return path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/api/v1") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`}`;
}

export class ApiClient {
  private inMemoryAccessToken: string | null = null;
  private refreshInFlight: Promise<string | null> | null = null;
  private isPeerRefreshing = false;
  private peerRefreshResolvers: Array<(token: string | null) => void> = [];
  private readonly platform: Platform;

  constructor(platform: Platform = createWebPlatform()) {
    this.platform = platform;
    this.initBroadcastChannel();
  }

  public setInMemoryAccessToken(token: string | null): void {
    this.inMemoryAccessToken = token;
  }

  public getInMemoryAccessToken(): string | null {
    return this.inMemoryAccessToken;
  }

  private initBroadcastChannel(): void {
    this.platform.onBroadcast((data: AuthBroadcastMessage) => {
      if (!data) return;
      if (data.type === "REFRESH_START") {
        this.isPeerRefreshing = true;
      } else if (data.type === "REFRESH_SUCCESS" && data.accessToken) {
        this.inMemoryAccessToken = data.accessToken;
        this.isPeerRefreshing = false;
        this.resolvePeerRefresh(data.accessToken);
      } else if (data.type === "AUTH_LOGOUT") {
        this.inMemoryAccessToken = null;
        this.isPeerRefreshing = false;
        this.resolvePeerRefresh(null);
        this.platform.emitLogout();
      }
    });
  }

  private resolvePeerRefresh(token: string | null): void {
    const resolvers = [...this.peerRefreshResolvers];
    this.peerRefreshResolvers = [];
    for (const resolve of resolvers) {
      resolve(token);
    }
  }

  private waitForPeerRefresh(timeoutMs = 5000): Promise<string | null> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.isPeerRefreshing = false;
        resolve(null);
      }, timeoutMs);

      this.peerRefreshResolvers.push((token) => {
        clearTimeout(timer);
        resolve(token);
      });
    });
  }

  private broadcast(msg: AuthBroadcastMessage): void {
    this.platform.broadcast(msg);
  }

  public destroy(): void {
    this.peerRefreshResolvers = [];
  }

  private buildHeaders(options: ApiRequestOptions): HeadersInit {
    const isFormData =
      typeof FormData !== "undefined" && options.body instanceof FormData;
    const headers: Record<string, string> = {
      "Accept-Language": "vi",
      "X-Client-Platform": "web",
      "X-Client-Version": CLIENT_VERSION,
      "X-Timezone":
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Ho_Chi_Minh"
          : "Asia/Ho_Chi_Minh",
    };
    if (!isFormData) {
      headers["Content-Type"] = "application/json";
    }

    const token = options.accessToken !== undefined ? options.accessToken : this.inMemoryAccessToken;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }
    const method = (options.method || "GET").toUpperCase();
    if (WRITE_METHODS.has(method)) {
      const csrf = this.platform.readCookie("csrf_token");
      if (csrf) {
        headers["X-CSRF-Token"] = csrf;
      }
    }
    if (options.headers) {
      Object.assign(headers, options.headers as Record<string, string>);
    }
    return headers;
  }

  private dispatchLogout(): void {
    this.setInMemoryAccessToken(null);
    this.broadcast({ type: "AUTH_LOGOUT" });
    this.platform.emitLogout();
  }

  private async executeRefreshFetch(): Promise<string | null> {
    this.broadcast({ type: "REFRESH_START" });
    let response: Response;
    try {
      response = await fetch(buildUrl("/auth/refresh"), {
        method: "POST",
        credentials: "include",
        headers: this.buildHeaders({ method: "POST", accessToken: null }),
      });
    } catch {
      // Lỗi mạng: không đăng xuất, trả null để caller ném lỗi gốc
      return null;
    }

    if (response.status >= 500) {
      return null;
    }

    let parsed: ApiSuccessEnvelope<{ access_token: string }> | ApiErrorEnvelope | null = null;
    try {
      parsed = (await response.json()) as ApiSuccessEnvelope<{ access_token: string }> | ApiErrorEnvelope;
    } catch {
      return null;
    }

    if (response.status === 200 && parsed && parsed.success === true && parsed.data?.access_token) {
      const freshToken = parsed.data.access_token;
      this.setInMemoryAccessToken(freshToken);
      this.bumpRefreshEpoch();
      this.broadcast({ type: "REFRESH_SUCCESS", accessToken: freshToken });
      return freshToken;
    }

    if (response.status === 401 && parsed && parsed.success === false && parsed.error) {
      if (parsed.error.code === "AUTH_TOKEN_REUSED" || parsed.error.code === "AUTH_UNAUTHORIZED") {
        this.dispatchLogout();
      }
      throw new ApiError(response.status, parsed.error);
    }

    return null;
  }

  private readRefreshEpoch(): number {
    return this.platform.getEpoch();
  }

  private bumpRefreshEpoch(): void {
    this.platform.setEpoch(this.readRefreshEpoch() + 1);
  }

  public async performRefresh(): Promise<string | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = (async () => {
      const tokenBeforeLock = this.inMemoryAccessToken;
      const epochBeforeLock = this.readRefreshEpoch();

      return await this.platform.withRefreshLock("mindtrace-refresh", async () => {
        if (this.inMemoryAccessToken && this.inMemoryAccessToken !== tokenBeforeLock) {
          return this.inMemoryAccessToken;
        }
        if (this.readRefreshEpoch() !== epochBeforeLock) {
          const peerToken = await this.waitForPeerRefresh(1000);
          if (peerToken) {
            return peerToken;
          }
        }
        if (this.isPeerRefreshing) {
          const peerToken = await this.waitForPeerRefresh();
          if (peerToken) return peerToken;
        }
        return await this.executeRefreshFetch();
      });
    })().finally(() => {
      this.refreshInFlight = null;
    });

    return this.refreshInFlight;
  }

  public async rawRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<ApiSuccessEnvelope<T>> {
    const isRefreshCall = path === "/auth/refresh" || path.endsWith("/auth/refresh");
    if (isRefreshCall && (options.method || "POST").toUpperCase() === "POST") {
      const freshToken = await this.performRefresh();
      if (freshToken) {
        return {
          success: true,
          data: { access_token: freshToken } as unknown as T,
        };
      }
    }

    const url = buildUrl(path);

    const isFormData =
      typeof FormData !== "undefined" && options.body instanceof FormData;
    const response = await fetch(url, {
      ...options,
      credentials: "include",
      headers: this.buildHeaders(options),
      body:
        options.body === undefined
          ? undefined
          : isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body),
    });

    if (response.status === 204) {
      return { success: true, data: undefined as T };
    }

    let parsed: ApiSuccessEnvelope<T> | ApiErrorEnvelope | null = null;
    try {
      parsed = (await response.json()) as ApiSuccessEnvelope<T> | ApiErrorEnvelope;
    } catch {
      throw new ApiError(response.status, {
        code: "INTERNAL_ERROR",
        message: "Không thể đọc phản hồi từ máy chủ.",
        request_id: response.headers.get("X-Request-ID") || "",
        details: null,
        is_crisis_signal: false,
      });
    }

    if (parsed && parsed.success === true) {
      return parsed;
    }

    if (parsed && parsed.success === false && parsed.error) {
      const hasActiveSession =
        Boolean(this.inMemoryAccessToken) || Boolean(options.accessToken) || this.platform.readCookie("session_hint") === "1";
      const isAuthRefreshable =
        response.status === 401 &&
        parsed.error.code === "AUTH_UNAUTHORIZED" &&
        hasActiveSession &&
        !options._isRetry &&
        !path.startsWith("/auth/refresh") &&
        !path.startsWith("/auth/login") &&
        !path.startsWith("/auth/register");

      if (isAuthRefreshable) {
        const freshToken = await this.performRefresh();
        if (freshToken) {
          return this.rawRequest<T>(path, {
            ...options,
            accessToken: freshToken,
            _isRetry: true,
          });
        }
      }

      throw new ApiError(response.status, parsed.error);
    }

    throw new ApiError(response.status, {
      code: "INTERNAL_ERROR",
      message: "Định dạng phản hồi không hợp lệ.",
      request_id: response.headers.get("X-Request-ID") || "",
      details: null,
      is_crisis_signal: false,
    });
  }

  public async apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
    const envelope = await this.rawRequest<T>(path, options);
    return envelope.data;
  }

  public async apiRequestWithMeta<T>(
    path: string,
    options: ApiRequestOptions = {}
  ): Promise<{ data: T; meta: ApiMeta | undefined }> {
    const envelope = await this.rawRequest<T>(path, options);
    return { data: envelope.data, meta: envelope.meta };
  }

  public get<T>(path: string, options?: ApiRequestOptions) {
    return this.apiRequest<T>(path, { ...options, method: "GET" });
  }

  public getWithMeta<T>(path: string, options?: ApiRequestOptions) {
    return this.apiRequestWithMeta<T>(path, { ...options, method: "GET" });
  }

  public post<T>(path: string, body?: unknown, options?: ApiRequestOptions) {
    return this.apiRequest<T>(path, { ...options, method: "POST", body });
  }

  public put<T>(path: string, body?: unknown, options?: ApiRequestOptions) {
    return this.apiRequest<T>(path, { ...options, method: "PUT", body });
  }

  public patch<T>(path: string, body?: unknown, options?: ApiRequestOptions) {
    return this.apiRequest<T>(path, { ...options, method: "PATCH", body });
  }

  public delete<T>(path: string, options?: ApiRequestOptions) {
    return this.apiRequest<T>(path, { ...options, method: "DELETE" });
  }

  public async getBlob(path: string, options: ApiRequestOptions = {}): Promise<Blob> {
    const url = buildUrl(path);
    const headers = this.buildHeaders({ ...options, method: "GET" }) as Record<string, string>;
    delete headers["Content-Type"];
    const { body: _ignoredBody, accessToken: _t, idempotencyKey: _k, _isRetry: _r, ...fetchOpts } = options;

    const response = await fetch(url, {
      ...fetchOpts,
      method: "GET",
      credentials: "include",
      headers,
    });

    if (response.status === 401 && !options._isRetry) {
      const hasActiveSession =
        Boolean(this.inMemoryAccessToken) ||
        Boolean(options.accessToken) ||
        this.platform.readCookie("session_hint") === "1";
      if (hasActiveSession) {
        const freshToken = await this.performRefresh();
        if (freshToken) {
          return this.getBlob(path, {
            ...options,
            accessToken: freshToken,
            _isRetry: true,
          });
        }
      }
    }

    if (!response.ok) {
      throw new ApiError(response.status, {
        code: response.status === 404 ? "RESOURCE_NOT_FOUND" : "INTERNAL_ERROR",
        message: "Không thể tải tệp từ máy chủ.",
        request_id: response.headers.get("X-Request-ID") || "",
        details: null,
        is_crisis_signal: false,
      });
    }

    return response.blob();
  }

  public async openEventStream(
    path: string,
    handlers: {
      onEvent: (eventName: string, payload: unknown) => void;
      onOpen?: () => void;
      onClose?: () => void;
      signal: AbortSignal;
    },
    options: ApiRequestOptions = {}
  ): Promise<void> {
    const url = buildUrl(path);
    const headers = this.buildHeaders({ ...options, method: "GET" }) as Record<string, string>;
    delete headers["Content-Type"];
    headers["Accept"] = "text/event-stream";
    headers["Cache-Control"] = "no-cache";

    const response = await fetch(url, {
      method: "GET",
      credentials: "include",
      headers,
      signal: handlers.signal,
    });

    if (response.status === 401 && !options._isRetry) {
      const hasActiveSession =
        Boolean(this.inMemoryAccessToken) ||
        Boolean(options.accessToken) ||
        this.platform.readCookie("session_hint") === "1";
      if (hasActiveSession) {
        const freshToken = await this.performRefresh();
        if (freshToken && !handlers.signal.aborted) {
          return this.openEventStream(path, handlers, {
            ...options,
            accessToken: freshToken,
            _isRetry: true,
          });
        }
      }
    }

    if (!response.ok || !response.body) {
      handlers.onClose?.();
      return;
    }

    handlers.onOpen?.();

    const reader = response.body.getReader();
    const decoder = new TextDecoder("utf-8");
    let buffer = "";

    const flushBlock = (rawBlock: string) => {
      const lines = rawBlock.split(/\r?\n/);
      let eventName = "message";
      const dataLines: string[] = [];
      for (const line of lines) {
        if (!line || line.startsWith(":")) continue;
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataLines.push(line.slice(5).trimStart());
        }
      }
      if (dataLines.length === 0) return;
      const rawData = dataLines.join("\n");
      try {
        handlers.onEvent(eventName, JSON.parse(rawData));
      } catch {
        handlers.onEvent(eventName, rawData);
      }
    };

    try {
      while (!handlers.signal.aborted) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const parts = buffer.split(/\r?\n\r?\n/);
        buffer = parts.pop() ?? "";
        for (const part of parts) {
          if (part.trim()) flushBlock(part);
        }
      }
    } catch {
      // Stream aborted or disconnected; caller handles reconnect
    } finally {
      try {
        reader.releaseLock();
      } catch {
        // Ignore lock release errors
      }
      handlers.onClose?.();
    }
  }

  public async fetchBlobUrl(path: string, signal?: AbortSignal): Promise<string> {
    const url = buildUrl(path);
    const runFetch = async (accessToken?: string | null) => {
      const headers = this.buildHeaders({
        method: "GET",
        accessToken: accessToken ?? undefined,
      }) as Record<string, string>;
      delete headers["Content-Type"];
      return fetch(url, {
        method: "GET",
        headers,
        credentials: "include",
        signal,
      });
    };

    let token = this.inMemoryAccessToken;
    if (!token) {
      token = await this.performRefresh();
    }
    let response = await runFetch(token);
    if (response.status === 401) {
      const refreshed = await this.performRefresh();
      if (refreshed) {
        response = await runFetch(refreshed);
      }
    }
    if (!response.ok) {
      throw new Error(`Không thể tải tệp phương tiện (${response.status})`);
    }
    const blob = await response.blob();
    return URL.createObjectURL(blob);
  }
}

export function createApiClient(): ApiClient {
  return new ApiClient();
}

export const apiClient = createApiClient();

export function setInMemoryAccessToken(token: string | null): void {
  apiClient.setInMemoryAccessToken(token);
}

export function getInMemoryAccessToken(): string | null {
  return apiClient.getInMemoryAccessToken();
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  return apiClient.apiRequest<T>(path, options);
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<{ data: T; meta: ApiMeta | undefined }> {
  return apiClient.apiRequestWithMeta<T>(path, options);
}

export function unwrapData<T>(value: T | { data: T }): T {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: T }).data;
  }
  return value as T;
}
