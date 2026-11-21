// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  apiClient,
  ApiError,
  AUTH_LOGOUT_EVENT,
  getInMemoryAccessToken,
  setInMemoryAccessToken,
} from "@/lib/apiClient";

describe("apiClient refresh single-flight, CSRF & logout dispatch", () => {
  beforeEach(() => {
    setInMemoryAccessToken("expired-access-token");
    document.cookie = "csrf_token=csrf-secret-123; path=/";
  });

  afterEach(() => {
    setInMemoryAccessToken(null);
    document.cookie = "csrf_token=; max-age=0; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("coalesces concurrent 401 AUTH_UNAUTHORIZED into a single /auth/refresh and retries each request once", async () => {
    let callCount = 0;
    let refreshCount = 0;

    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      callCount++;
      if (url === "/api/v1/auth/refresh") {
        refreshCount++;
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { access_token: "fresh-access-token", token_type: "bearer", expires_in: 1800 },
          }),
        };
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === "Bearer fresh-access-token") {
        return {
          status: 200,
          json: async () => ({ success: true, data: { ok: url } }),
        };
      }
      return {
        status: 401,
        json: async () => ({
          success: false,
          error: {
            code: "AUTH_UNAUTHORIZED",
            message: "Token hết hạn",
            request_id: "req-401",
            details: null,
            is_crisis_signal: false,
          },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const [r1, r2] = await Promise.all([
      apiClient.get<{ ok: string }>("/journals?limit=20"),
      apiClient.get<{ ok: string }>("/dashboard/overview"),
    ]);

    expect(r1).toEqual({ ok: "/api/v1/journals?limit=20" });
    expect(r2).toEqual({ ok: "/api/v1/dashboard/overview" });
    expect(refreshCount).toBe(1);
    expect(callCount).toBe(5); // 2 initial 401s + 1 refresh + 2 retries
    expect(getInMemoryAccessToken()).toBe("fresh-access-token");
  });

  it("dispatches logout and clears in-memory token when /auth/refresh returns AUTH_TOKEN_REUSED", async () => {
    let logoutEvents = 0;
    const onLogout = () => {
      logoutEvents++;
    };
    window.addEventListener(AUTH_LOGOUT_EVENT, onLogout);

    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        return {
          status: 401,
          json: async () => ({
            success: false,
            error: {
              code: "AUTH_TOKEN_REUSED",
              message: "Phát hiện tái sử dụng refresh token.",
              request_id: "req-reused",
              details: null,
              is_crisis_signal: false,
            },
          }),
        };
      }
      return {
        status: 401,
        json: async () => ({
          success: false,
          error: {
            code: "AUTH_UNAUTHORIZED",
            message: "Token hết hạn",
            request_id: "req-401",
            details: null,
            is_crisis_signal: false,
          },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiClient.get("/journals")).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(2); // 1 original + 1 refresh, no infinite loop
    expect(logoutEvents).toBe(1);
    expect(getInMemoryAccessToken()).toBeNull();

    window.removeEventListener(AUTH_LOGOUT_EVENT, onLogout);
  });

  it("does NOT dispatch logout when /auth/refresh fails with network error", async () => {
    let logoutEvents = 0;
    const onLogout = () => {
      logoutEvents++;
    };
    window.addEventListener(AUTH_LOGOUT_EVENT, onLogout);

    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        throw new TypeError("Failed to fetch");
      }
      return {
        status: 401,
        json: async () => ({
          success: false,
          error: {
            code: "AUTH_UNAUTHORIZED",
            message: "Token hết hạn",
            request_id: "req-401",
            details: null,
            is_crisis_signal: false,
          },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiClient.get("/journals")).rejects.toBeInstanceOf(ApiError);
    expect(logoutEvents).toBe(0);

    window.removeEventListener(AUTH_LOGOUT_EVENT, onLogout);
  });

  it("attaches X-CSRF-Token from csrf_token cookie on POST, PATCH, and DELETE requests", async () => {
    const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
      status: 200,
      json: async () => ({ success: true, data: { ok: true } }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await apiClient.post("/journals", { title: "a" });
    await apiClient.patch("/journals/1", { title: "b" });
    await apiClient.delete("/journals/1");

    expect(fetchMock).toHaveBeenCalledTimes(3);
    for (const call of fetchMock.mock.calls) {
      const init = call[1] as RequestInit;
      expect((init.headers as Record<string, string>)["X-CSRF-Token"]).toBe("csrf-secret-123");
    }
  });
});
