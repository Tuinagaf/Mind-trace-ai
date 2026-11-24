import type { AuthBroadcastMessage, Platform } from "./types";

export const AUTH_LOGOUT_EVENT = "mindtrace:auth-logout";
const BROADCAST_CHANNEL_NAME = "mindtrace-auth";
const REFRESH_EPOCH_KEY = "mindtrace.refreshEpoch";

export function createWebPlatform(): Platform {
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== "undefined") {
    try {
      channel = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }

  return {
    readCookie(name: string): string | null {
      if (typeof document === "undefined" || !document.cookie) return null;
      const parts = document.cookie.split(";");
      for (const part of parts) {
        const trimmed = part.trim();
        if (trimmed.startsWith(`${name}=`)) {
          return decodeURIComponent(trimmed.slice(name.length + 1));
        }
      }
      return null;
    },

    emitLogout(): void {
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent(AUTH_LOGOUT_EVENT));
      }
    },

    getEpoch(): number {
      if (typeof localStorage === "undefined") return 0;
      try {
        const raw = localStorage.getItem(REFRESH_EPOCH_KEY);
        const parsed = raw ? parseInt(raw, 10) : 0;
        return Number.isFinite(parsed) ? parsed : 0;
      } catch {
        return 0;
      }
    },

    setEpoch(n: number): void {
      if (typeof localStorage === "undefined") return;
      try {
        localStorage.setItem(REFRESH_EPOCH_KEY, String(n));
      } catch {
        // ignore storage quota errors
      }
    },

    broadcast(msg: AuthBroadcastMessage): void {
      try {
        channel?.postMessage(msg);
      } catch {
        // ignore
      }
    },

    onBroadcast(handler: (msg: AuthBroadcastMessage) => void): () => void {
      if (!channel) return () => {};
      const listener = (e: MessageEvent) => {
        if (e.data && typeof e.data === "object") {
          handler(e.data as AuthBroadcastMessage);
        }
      };
      channel.onmessage = listener;
      return () => {
        if (channel) channel.onmessage = null;
      };
    },

    async withRefreshLock<T>(lockName: string, fn: () => Promise<T>): Promise<T> {
      const hasLocks =
        typeof navigator !== "undefined" &&
        Boolean(navigator.locks) &&
        typeof navigator.locks.request === "function";
      if (hasLocks) {
        return navigator.locks.request(lockName, { mode: "exclusive" }, fn);
      }
      return fn();
    },
  };
}
