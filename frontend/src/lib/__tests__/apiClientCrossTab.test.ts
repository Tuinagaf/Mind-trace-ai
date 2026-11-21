// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createApiClient,
  AUTH_LOGOUT_EVENT,
} from "@/lib/apiClient";

class MockBroadcastChannel {
  name: string;
  onmessage: ((event: MessageEvent) => void) | null = null;
  private static channels: Map<string, Set<MockBroadcastChannel>> = new Map();

  constructor(name: string) {
    this.name = name;
    if (!MockBroadcastChannel.channels.has(name)) {
      MockBroadcastChannel.channels.set(name, new Set());
    }
    MockBroadcastChannel.channels.get(name)!.add(this);
  }

  postMessage(message: any) {
    const listeners = MockBroadcastChannel.channels.get(this.name);
    if (!listeners) return;
    for (const ch of listeners) {
      if (ch !== this && ch.onmessage) {
        ch.onmessage(new MessageEvent("message", { data: message }));
      }
    }
  }

  close() {
    MockBroadcastChannel.channels.get(this.name)?.delete(this);
  }

  static reset() {
    MockBroadcastChannel.channels.clear();
  }
}

class MockLockManager {
  private queue: Promise<any> = Promise.resolve();

  async request(name: string, optionsOrCb: any, callback?: any) {
    const cb = typeof optionsOrCb === "function" ? optionsOrCb : callback;
    const currentQueue = this.queue;
    let releaseLock: () => void;
    const lockAcquired = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    this.queue = currentQueue.then(async () => {
      await lockAcquired;
    });

    await currentQueue;
    try {
      return await cb({ name, mode: "exclusive" });
    } finally {
      releaseLock!();
    }
  }
}

describe("Cross-tab refresh via Web Locks and BroadcastChannel", () => {
  let mockLocks: MockLockManager;

  beforeEach(() => {
    MockBroadcastChannel.reset();
    mockLocks = new MockLockManager();
    vi.stubGlobal("BroadcastChannel", MockBroadcastChannel);
    vi.stubGlobal("navigator", {
      ...navigator,
      locks: mockLocks,
    });
    document.cookie = "csrf_token=csrf-secret-123; path=/";
  });

  afterEach(() => {
    MockBroadcastChannel.reset();
    document.cookie = "csrf_token=; max-age=0; path=/";
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("test_two_instances_call_refresh_once: hai lần 401 đồng thời ở hai instance → chỉ một fetch tới /api/v1/auth/refresh", async () => {
    const client1 = createApiClient();
    const client2 = createApiClient();

    client1.setInMemoryAccessToken("expired-token-1");
    client2.setInMemoryAccessToken("expired-token-1");

    let refreshCount = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/auth/refresh") {
        refreshCount++;
        // Giả lập độ trễ mạng một chút để instance 2 vào hàng đợi lock
        await new Promise((r) => setTimeout(r, 20));
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { access_token: "cross-tab-fresh-token", token_type: "bearer", expires_in: 1800 },
          }),
        };
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === "Bearer cross-tab-fresh-token") {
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
      client1.get<{ ok: string }>("/journals"),
      client2.get<{ ok: string }>("/dashboard/overview"),
    ]);

    expect(r1).toEqual({ ok: "/api/v1/journals" });
    expect(r2).toEqual({ ok: "/api/v1/dashboard/overview" });
    expect(refreshCount).toBe(1);
    expect(client1.getInMemoryAccessToken()).toBe("cross-tab-fresh-token");
    expect(client2.getInMemoryAccessToken()).toBe("cross-tab-fresh-token");

    client1.destroy?.();
    client2.destroy?.();
  });

  it("test_second_instance_reuses_token_after_lock: instance 2 chờ khóa, khi vào thì access token đã có → không gọi refresh", async () => {
    const client1 = createApiClient();
    const client2 = createApiClient();

    client1.setInMemoryAccessToken("expired-token");
    client2.setInMemoryAccessToken("expired-token");

    let refreshCount = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/auth/refresh") {
        refreshCount++;
        await new Promise((r) => setTimeout(r, 20));
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { access_token: "reused-fresh-token", token_type: "bearer", expires_in: 1800 },
          }),
        };
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === "Bearer reused-fresh-token") {
        return {
          status: 200,
          json: async () => ({ success: true, data: { path: url } }),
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

    // Kích hoạt refresh trên client1
    const p1 = client1.get("/journals");
    // client2 gọi ngay sau đó trong khi client1 đang giữ lock
    const p2 = client2.get("/journals");

    await Promise.all([p1, p2]);

    expect(refreshCount).toBe(1);
    expect(client2.getInMemoryAccessToken()).toBe("reused-fresh-token");

    client1.destroy?.();
    client2.destroy?.();
  });

  it("test_fallback_without_web_locks_uses_broadcast: navigator.locks không tồn tại → dùng BroadcastChannel để nhận access token mới, vẫn chỉ một refresh", async () => {
    vi.stubGlobal("navigator", {
      ...navigator,
      locks: undefined,
    });

    const client1 = createApiClient();
    const client2 = createApiClient();

    client1.setInMemoryAccessToken("expired-token");
    client2.setInMemoryAccessToken("expired-token");

    let refreshCount = 0;
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url === "/api/v1/auth/refresh") {
        refreshCount++;
        await new Promise((r) => setTimeout(r, 30));
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { access_token: "broadcast-fallback-token", token_type: "bearer", expires_in: 1800 },
          }),
        };
      }
      const authHeader = (init?.headers as Record<string, string>)?.Authorization;
      if (authHeader === "Bearer broadcast-fallback-token") {
        return {
          status: 200,
          json: async () => ({ success: true, data: { ok: true } }),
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
      client1.get("/journals"),
      client2.get("/journals"),
    ]);

    expect(r1).toEqual({ ok: true });
    expect(r2).toEqual({ ok: true });
    expect(refreshCount).toBe(1);
    expect(client2.getInMemoryAccessToken()).toBe("broadcast-fallback-token");

    client1.destroy?.();
    client2.destroy?.();
  });

  it("test_refresh_failure_broadcasts_logout: refresh trả AUTH_TOKEN_REUSED → mọi tab nhận sự kiện logout", async () => {
    const client1 = createApiClient();
    const client2 = createApiClient();

    client1.setInMemoryAccessToken("compromised-token");
    client2.setInMemoryAccessToken("compromised-token");

    let logoutCount = 0;
    const onLogout = () => {
      logoutCount++;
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
              message: "Phát hiện tái sử dụng token.",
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

    await expect(client1.get("/journals")).rejects.toThrow();

    expect(client1.getInMemoryAccessToken()).toBeNull();
    expect(client2.getInMemoryAccessToken()).toBeNull();
    expect(logoutCount).toBeGreaterThanOrEqual(1);

    window.removeEventListener(AUTH_LOGOUT_EVENT, onLogout);
    client1.destroy?.();
    client2.destroy?.();
  });
});
