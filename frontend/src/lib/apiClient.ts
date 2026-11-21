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

export const AUTH_LOGOUT_EVENT = "mindtrace:auth-logout";
const BROADCAST_CHANNEL_NAME = "mindtrace-auth";

type AuthBroadcastMessage =
  | { type: "REFRESH_SUCCESS"; accessToken: string }
  | { type: "REFRESH_START" }
  | { type: "AUTH_LOGOUT" };

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";
const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function getCookie(name: string): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(`${name}=`)) {
      return decodeURIComponent(trimmed.slice(name.length + 1));
    }
  }
  return null;
}

function buildUrl(path: string): string {
  return path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/api/v1") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`}`;
}

export class ApiClient {
  private inMemoryAccessToken: string | null = null;
  private refreshInFlight: Promise<string | null> | null = null;
  private authChannel: BroadcastChannel | null = null;
  private onMessageBound: ((e: MessageEvent) => void) | null = null;
  private isPeerRefreshing = false;
  private peerRefreshResolvers: Array<(token: string | null) => void> = [];

  constructor() {
    this.initBroadcastChannel();
  }

  public setInMemoryAccessToken(token: string | null): void {
    this.inMemoryAccessToken = token;
  }

  public getInMemoryAccessToken(): string | null {
    return this.inMemoryAccessToken;
  }

  private initBroadcastChannel(): void {
    if (typeof BroadcastChannel !== "undefined") {
      try {
        this.authChannel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
        this.onMessageBound = (e: MessageEvent) => {
          const data = e.data as AuthBroadcastMessage;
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
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_EVENT));
            }
          }
        };
        this.authChannel.onmessage = this.onMessageBound;
      } catch {
        this.authChannel = null;
      }
    }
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
    try {
      this.authChannel?.postMessage(msg);
    } catch {}
  }

  public destroy(): void {
    if (this.authChannel) {
      try {
        this.authChannel.close();
      } catch {}
      this.authChannel = null;
    }
    this.peerRefreshResolvers = [];
  }

  private buildHeaders(options: ApiRequestOptions): HeadersInit {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "Accept-Language": "vi",
      "X-Client-Platform": "web",
      "X-Client-Version": CLIENT_VERSION,
      "X-Timezone":
        typeof Intl !== "undefined"
          ? Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Ho_Chi_Minh"
          : "Asia/Ho_Chi_Minh",
    };

    const token = options.accessToken !== undefined ? options.accessToken : this.inMemoryAccessToken;
    if (token) {
      headers["Authorization"] = `Bearer ${token}`;
    }
    if (options.idempotencyKey) {
      headers["Idempotency-Key"] = options.idempotencyKey;
    }
    const method = (options.method || "GET").toUpperCase();
    if (WRITE_METHODS.has(method)) {
      const csrf = getCookie("csrf_token");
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
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_EVENT));
    }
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
    if (typeof localStorage === "undefined") {
      return 0;
    }
    try {
      const raw = localStorage.getItem("mindtrace.refreshEpoch");
      if (!raw) return 0;
      const parsed = Number.parseInt(raw, 10);
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    } catch {
      return 0;
    }
  }

  private bumpRefreshEpoch(): void {
    if (typeof localStorage === "undefined") {
      return;
    }
    try {
      const next = this.readRefreshEpoch() + 1;
      localStorage.setItem("mindtrace.refreshEpoch", String(next));
    } catch {}
  }

  public async performRefresh(): Promise<string | null> {
    if (this.refreshInFlight) {
      return this.refreshInFlight;
    }

    this.refreshInFlight = (async () => {
      const tokenBeforeLock = this.inMemoryAccessToken;
      const epochBeforeLock = this.readRefreshEpoch();

      const hasWebLocks =
        typeof navigator !== "undefined" &&
        Boolean(navigator.locks) &&
        typeof navigator.locks.request === "function";

      if (hasWebLocks) {
        return await navigator.locks.request(
          "mindtrace-refresh",
          { mode: "exclusive" },
          async () => {
            if (this.inMemoryAccessToken && this.inMemoryAccessToken !== tokenBeforeLock) {
              return this.inMemoryAccessToken;
            }
            if (this.readRefreshEpoch() !== epochBeforeLock) {
              const peerToken = await this.waitForPeerRefresh(1000);
              if (peerToken) {
                return peerToken;
              }
            }
            return await this.executeRefreshFetch();
          }
        );
      } else {
        // Fallback khi không có navigator.locks: dùng BroadcastChannel
        if (this.isPeerRefreshing) {
          const peerToken = await this.waitForPeerRefresh();
          if (peerToken) return peerToken;
        }
        return await this.executeRefreshFetch();
      }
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

    const response = await fetch(url, {
      ...options,
      credentials: "include",
      headers: this.buildHeaders(options),
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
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
        Boolean(this.inMemoryAccessToken) || Boolean(options.accessToken) || getCookie("session_hint") === "1";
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
