import Constants from "expo-constants";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const BACKEND_PORT = process.env.EXPO_PUBLIC_BACKEND_PORT?.trim() || "8000";

function isPrivateOrLocalHost(host: string): boolean {
  const h = host.toLowerCase();
  if (h === "localhost" || h === "127.0.0.1" || h === "10.0.2.2") return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (/^172\.(1[6-9]|2\d|3[0-1])\.\d{1,3}\.\d{1,3}$/.test(h)) return true;
  if (h.endsWith(".local")) return true;
  return false;
}

function getExpoMetroLanHost(): string | null {
  const rawHostUri =
    Constants.expoConfig?.hostUri ||
    (Constants as any)?.expoGoConfig?.debuggerHost ||
    (Constants as any)?.manifest2?.extra?.expoGo?.debuggerHost ||
    (Constants as any)?.manifest?.debuggerHost;

  if (!rawHostUri || typeof rawHostUri !== "string") return null;
  const host = rawHostUri.split(":")[0]?.trim();
  if (!host || !isPrivateOrLocalHost(host)) return null;
  return host;
}

function resolveApiBaseUrl(): string {
  const envUrl = process.env.EXPO_PUBLIC_API_BASE_URL?.trim().replace(/\/+$/, "");

  // 1. If EXPO_PUBLIC_API_BASE_URL is a public HTTPS/domain URL (production or tunnel), always honor it.
  if (envUrl) {
    try {
      const parsed = new URL(envUrl);
      if (!isPrivateOrLocalHost(parsed.hostname)) {
        return envUrl;
      }
    } catch {
      // Ignore malformed env URL and fall through to auto-detection.
    }
  }

  // 2. When running via Expo Go / dev server on any Wi-Fi network, automatically match the Mac's current LAN IP!
  const metroHost = getExpoMetroLanHost();
  if (metroHost) {
    return `http://${metroHost}:${BACKEND_PORT}`;
  }

  // 3. Fallback to explicit env URL (e.g. emulator/custom config) or platform default.
  if (envUrl) return envUrl;
  return Platform.OS === "android"
    ? `http://10.0.2.2:${BACKEND_PORT}`
    : `http://localhost:${BACKEND_PORT}`;
}

export const API_BASE_URL = resolveApiBaseUrl();

const ACCESS_KEY = "mindtrace_access_token";
const REFRESH_KEY = "mindtrace_refresh_token";

export class MobileApiError extends Error {
  status: number;
  code: string;
  isCrisisSignal: boolean;

  constructor(message: string, status: number, code = "API_ERROR", isCrisisSignal = false) {
    super(message);
    this.status = status;
    this.code = code;
    this.isCrisisSignal = isCrisisSignal;
  }
}

export function getClientPlatform(): "ios" | "android" {
  return Platform.OS === "ios" ? "ios" : "android";
}

export function getClientTimezone(): string {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && typeof tz === "string" && tz.includes("/") ? tz : "Asia/Ho_Chi_Minh";
  } catch {
    return "Asia/Ho_Chi_Minh";
  }
}

export async function saveTokens(access: string, refresh?: string | null) {
  await SecureStore.setItemAsync(ACCESS_KEY, access);
  if (refresh) {
    await SecureStore.setItemAsync(REFRESH_KEY, refresh);
  }
}

export async function getAccessToken(): Promise<string | null> {
  return SecureStore.getItemAsync(ACCESS_KEY);
}

export async function getRefreshToken(): Promise<string | null> {
  return SecureStore.getItemAsync(REFRESH_KEY);
}

export async function clearTokens() {
  await SecureStore.deleteItemAsync(ACCESS_KEY);
  await SecureStore.deleteItemAsync(REFRESH_KEY);
}

export function resolveMediaUrl(raw?: string | null): string | null {
  if (!raw) return null;
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  return `${API_BASE_URL}${raw.startsWith("/") ? raw : `/${raw}`}`;
}

export function generateUuidV4(): string {
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  if (refreshPromise) return refreshPromise;
  refreshPromise = (async () => {
    try {
      const rt = await getRefreshToken();
      if (!rt) return null;
      const res = await fetch(`${API_BASE_URL}/api/v1/auth/refresh`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Client-Platform": getClientPlatform(),
        },
        body: JSON.stringify({ refresh_token: rt }),
      });
      if (!res.ok) {
        await clearTokens();
        return null;
      }
      const json = await res.json();
      const payload = json?.data ?? json;
      if (payload?.access_token) {
        await saveTokens(payload.access_token, payload.refresh_token);
        return String(payload.access_token);
      }
      return null;
    } catch {
      return null;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    headers?: Record<string, string>;
    skipAuth?: boolean;
    idempotent?: boolean;
  } = {}
): Promise<T> {
  const fullPath = path.startsWith("/api/") ? path : `/api/v1${path.startsWith("/") ? path : `/${path}`}`;
  const isFormData = typeof FormData !== "undefined" && options.body instanceof FormData;

  const exec = async (tokenOverride?: string | null) => {
    const token = options.skipAuth ? null : tokenOverride ?? (await getAccessToken());
    const headers: Record<string, string> = {
      "X-Client-Platform": getClientPlatform(),
      "X-Timezone": getClientTimezone(),
      ...(options.headers || {}),
    };
    if (!isFormData) {
      headers["Content-Type"] = "application/json";
    }
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    if (options.idempotent && !headers["Idempotency-Key"]) {
      headers["Idempotency-Key"] = generateUuidV4();
    }

    return fetch(`${API_BASE_URL}${fullPath}`, {
      method: options.method || (options.body ? "POST" : "GET"),
      headers,
      body: options.body
        ? isFormData
          ? (options.body as FormData)
          : JSON.stringify(options.body)
        : undefined,
    });
  };

  let res = await exec();
  if (res.status === 401 && !options.skipAuth) {
    const newAccess = await refreshAccessToken();
    if (newAccess) {
      res = await exec(newAccess);
    }
  }

  if (res.status === 204) {
    return undefined as unknown as T;
  }

  let json: any = null;
  try {
    json = await res.json();
  } catch {
    json = null;
  }

  if (!res.ok || json?.success === false) {
    const errObj = json?.error || {};
    throw new MobileApiError(
      errObj.message || json?.detail || "Không thể kết nối máy chủ. Vui lòng thử lại.",
      res.status,
      errObj.code || "API_ERROR",
      Boolean(errObj.is_crisis_signal)
    );
  }

  return (json && typeof json === "object" && "data" in json ? json.data : json) as T;
}

function sendFormDataXhr(
  url: string,
  formData: FormData,
  token: string | null
): Promise<{ status: number; text: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", url);
    xhr.timeout = 90000;
    xhr.setRequestHeader("Accept", "application/json");
    xhr.setRequestHeader("X-Client-Platform", getClientPlatform());
    if (token) {
      xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    }
    xhr.onload = () => {
      resolve({ status: xhr.status, text: xhr.responseText || "" });
    };
    xhr.onerror = () => {
      reject(new MobileApiError("Lỗi mạng khi tải tệp lên máy chủ. Kiểm tra kết nối Wi-Fi.", 0));
    };
    xhr.ontimeout = () => {
      reject(new MobileApiError("Tải tệp lên quá thời gian chờ. Thử tệp nhẹ hơn nhé.", 408));
    };
    xhr.send(formData as any);
  });
}

export async function uploadFormRequest<T>(path: string, formData: FormData): Promise<T> {
  const fullPath = path.startsWith("/api/")
    ? path
    : `/api/v1${path.startsWith("/") ? path : `/${path}`}`;
  const url = `${API_BASE_URL}${fullPath}`;

  let token = await getAccessToken();
  let res = await sendFormDataXhr(url, formData, token);
  if (res.status === 401) {
    const newAccess = await refreshAccessToken();
    if (newAccess) {
      token = newAccess;
      res = await sendFormDataXhr(url, formData, token);
    }
  }

  let json: any = null;
  try {
    json = res.text ? JSON.parse(res.text) : null;
  } catch {
    json = null;
  }

  if (res.status < 200 || res.status >= 300 || json?.success === false) {
    const errObj = json?.error || {};
    throw new MobileApiError(
      errObj.message || json?.detail || `Không thể tải tệp lên (mã ${res.status}).`,
      res.status,
      errObj.code || "UPLOAD_ERROR",
      Boolean(errObj.is_crisis_signal)
    );
  }

  return (json && typeof json === "object" && "data" in json ? json.data : json) as T;
}

export const api = {
  get: <T,>(path: string, headers?: Record<string, string>) =>
    apiRequest<T>(path, { method: "GET", headers }),
  post: <T,>(path: string, body?: unknown, opts?: { idempotent?: boolean; skipAuth?: boolean }) =>
    apiRequest<T>(path, { method: "POST", body, ...opts }),
  postForm: <T,>(path: string, formData: FormData) => uploadFormRequest<T>(path, formData),
  put: <T,>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PUT", body }),
  patch: <T,>(path: string, body?: unknown) => apiRequest<T>(path, { method: "PATCH", body }),
  del: <T,>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
  delete: <T,>(path: string) => apiRequest<T>(path, { method: "DELETE" }),
};
