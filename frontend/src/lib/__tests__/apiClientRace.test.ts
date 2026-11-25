import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { createApiClient } from "../apiClient";

// Mock navigator.locks dạng hàng đợi FIFO
function createMockLocks() {
  let locked = false;
  const queue: Array<() => void> = [];

  return {
    request: vi.fn(async (_name: string, _opts: any, cb: () => Promise<any>) => {
      if (locked) {
        await new Promise<void>((resolve) => queue.push(resolve));
      }
      locked = true;
      try {
        return await cb();
      } finally {
        locked = false;
        const next = queue.shift();
        if (next) next();
      }
    }),
  };
}

// Mock BroadcastChannel hỗ trợ trì hoãn delivery để mô phỏng race condition
class DelayedBroadcastChannel {
  static channels: Map<string, Set<DelayedBroadcastChannel>> = new Map();
  static deliveryDelayMs = 0;

  name: string;
  onmessage: ((e: MessageEvent) => void) | null = null;

  constructor(name: string) {
    this.name = name;
    if (!DelayedBroadcastChannel.channels.has(name)) {
      DelayedBroadcastChannel.channels.set(name, new Set());
    }
    DelayedBroadcastChannel.channels.get(name)!.add(this);
  }

  postMessage(data: any) {
    const peers = DelayedBroadcastChannel.channels.get(this.name);
    if (!peers) return;
    const delay = DelayedBroadcastChannel.deliveryDelayMs;
    peers.forEach((peer) => {
      if (peer !== this && peer.onmessage) {
        const handler = peer.onmessage;
        if (delay > 0) {
          setTimeout(() => handler({ data } as MessageEvent), delay);
        } else {
          queueMicrotask(() => handler({ data } as MessageEvent));
        }
      }
    });
  }

  close() {
    DelayedBroadcastChannel.channels.get(this.name)?.delete(this);
  }

  static reset() {
    DelayedBroadcastChannel.channels.clear();
    DelayedBroadcastChannel.deliveryDelayMs = 0;
  }
}

function createMockStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    clear() {
      store.clear();
    },
    getItem(key: string) {
      return store.has(key) ? store.get(key)! : null;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string) {
      store.delete(key);
    },
    setItem(key: string, value: string) {
      store.set(key, String(value));
    },
  };
}

describe("ApiClient cross-tab race condition (epoch + BroadcastChannel)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    DelayedBroadcastChannel.reset();
    vi.stubGlobal("localStorage", createMockStorage());
    vi.stubGlobal("sessionStorage", createMockStorage());
    vi.stubGlobal("BroadcastChannel", DelayedBroadcastChannel);
    if (typeof globalThis.navigator === "undefined") {
      vi.stubGlobal("navigator", { locks: createMockLocks() });
    } else {
      Object.defineProperty(navigator, "locks", {
        value: createMockLocks(),
        configurable: true,
      });
    }
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("test_late_tab_waits_for_epoch_bump_and_skips_refresh: tab 1 thấy epoch tăng → đợi token qua channel, tổng refresh = 1", async () => {
    // Mô phỏng race: message REFRESH_SUCCESS đến trễ 50ms sau khi tab 2 nhả khóa
    DelayedBroadcastChannel.deliveryDelayMs = 50;

    let refreshFetchCount = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        refreshFetchCount++;
        return new Response(
          JSON.stringify({ success: true, data: { access_token: "fresh-token-race-1" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: { ok: true } }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const tab1 = createApiClient();
    const tab2 = createApiClient();

    // Cả hai tab cùng gọi performRefresh đồng thời
    const [t2, t1] = await Promise.all([tab2.performRefresh(), tab1.performRefresh()]);

    expect(t2).toBe("fresh-token-race-1");
    expect(t1).toBe("fresh-token-race-1");
    expect(refreshFetchCount).toBe(1);

    tab1.destroy();
    tab2.destroy();
  });

  it("test_epoch_timeout_falls_back_to_single_refresh: không có token trong 1s sau khi epoch tăng → tự refresh đúng 1 lần", async () => {
    vi.useFakeTimers();

    // Giả lập epoch đã tăng trước khi tab 1 vào khóa, nhưng không có message nào tới
    localStorage.setItem("mindtrace.refreshEpoch", "0");

    let refreshFetchCount = 0;
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        refreshFetchCount++;
        return new Response(
          JSON.stringify({ success: true, data: { access_token: "fallback-token-after-timeout" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response(JSON.stringify({ success: true, data: {} }), { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const tab1 = createApiClient();

    // Bắt đầu chờ khóa, đồng thời giả lập epoch tăng từ bên ngoài nhưng channel im lặng
    const origLocks = navigator.locks;
    Object.defineProperty(navigator, "locks", {
      value: {
        request: async (_name: string, _opts: any, cb: () => Promise<any>) => {
          localStorage.setItem("mindtrace.refreshEpoch", "1");
          return await cb();
        },
      },
      configurable: true,
    });

    const p = tab1.performRefresh();
    await vi.advanceTimersByTimeAsync(1100);
    const token = await p;

    expect(token).toBe("fallback-token-after-timeout");
    expect(refreshFetchCount).toBe(1);

    Object.defineProperty(navigator, "locks", { value: origLocks, configurable: true });
    tab1.destroy();
  });

  it("test_epoch_stored_as_integer_only: giá trị trong localStorage là số nguyên, không chứa token", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        return new Response(
          JSON.stringify({ success: true, data: { access_token: "secret-jwt-token-xyz" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = createApiClient();
    await client.performRefresh();

    const epochRaw = localStorage.getItem("mindtrace.refreshEpoch");
    expect(epochRaw).not.toBeNull();
    expect(epochRaw).toMatch(/^\d+$/);
    expect(Number.isInteger(Number(epochRaw))).toBe(true);
    expect(Number(epochRaw)).toBeGreaterThanOrEqual(1);
    expect(epochRaw).not.toContain("secret-jwt-token-xyz");

    client.destroy();
  });

  it("test_no_token_in_storage: localStorage và sessionStorage không chứa token", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        return new Response(
          JSON.stringify({ success: true, data: { access_token: "eyJhbGciOiJIUzI1NiJ9.secret" } }),
          { status: 200, headers: { "Content-Type": "application/json" } }
        );
      }
      return new Response("{}", { status: 200 });
    });
    vi.stubGlobal("fetch", fetchMock);

    const client = createApiClient();
    await client.performRefresh();

    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)!;
      const v = localStorage.getItem(k) || "";
      expect(v).not.toContain("eyJ");
      expect(v).not.toContain("secret");
    }
    expect(sessionStorage.length).toBe(0);

    client.destroy();
  });
});
