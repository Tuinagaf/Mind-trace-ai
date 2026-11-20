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
}

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
const CLIENT_VERSION = process.env.NEXT_PUBLIC_APP_VERSION || "1.0.0";

function buildHeaders(options: ApiRequestOptions): HeadersInit {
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

  if (options.accessToken) {
    headers["Authorization"] = `Bearer ${options.accessToken}`;
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }
  if (options.headers) {
    Object.assign(headers, options.headers as Record<string, string>);
  }
  return headers;
}

async function rawRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<ApiSuccessEnvelope<T>> {
  const url = path.startsWith("http")
    ? path
    : `${API_BASE_URL}${path.startsWith("/api/v1") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`}`;

  const response = await fetch(url, {
    ...options,
    credentials: "include",
    headers: buildHeaders(options),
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

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const envelope = await rawRequest<T>(path, options);
  return envelope.data;
}

export async function apiRequestWithMeta<T>(
  path: string,
  options: ApiRequestOptions = {}
): Promise<{ data: T; meta: ApiMeta | undefined }> {
  const envelope = await rawRequest<T>(path, options);
  return { data: envelope.data, meta: envelope.meta };
}

export const apiClient = {
  get: <T>(path: string, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: "GET" }),
  getWithMeta: <T>(path: string, options?: ApiRequestOptions) =>
    apiRequestWithMeta<T>(path, { ...options, method: "GET" }),
  post: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: "POST", body }),
  put: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: "PUT", body }),
  patch: <T>(path: string, body?: unknown, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: "PATCH", body }),
  delete: <T>(path: string, options?: ApiRequestOptions) =>
    apiRequest<T>(path, { ...options, method: "DELETE" }),
};
