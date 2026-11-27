// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent, cleanup } from "@testing-library/react";
import { AuthProvider, useAuth } from "@/features/auth/AuthContext";

function AuthProbe() {
  const { status, user, accessToken, login } = useAuth();
  return (
    <div>
      <span data-testid="status">{status}</span>
      <span data-testid="email">{user?.email || "none"}</span>
      <span data-testid="has-token">{accessToken ? "yes" : "no"}</span>
      <button type="button" onClick={() => login("user@example.com", "Pass@2026")}>
        DoLogin
      </button>
    </div>
  );
}

describe("AuthContext 1C-a cookie refresh & in-memory token", () => {
  beforeEach(() => {
    if (typeof window.localStorage?.clear === "function") {
      window.localStorage.clear();
    }
    if (typeof window.sessionStorage?.clear === "function") {
      window.sessionStorage.clear();
    }
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("authenticates on mount via /auth/refresh + /auth/me when refresh cookie is valid", async () => {
    document.cookie = "session_hint=1";
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { access_token: "boot-access-token", token_type: "bearer", expires_in: 1800 },
          }),
        };
      }
      if (url === "/api/v1/auth/me") {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: {
              id: "u-1",
              email: "boot@example.com",
              full_name: "Boot User",
              role: "USER",
              is_verified: true,
              created_at: "2026-11-21T00:00:00Z",
            },
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("authenticated");
    });
    expect(screen.getByTestId("email").textContent).toBe("boot@example.com");
    expect(screen.getByTestId("has-token").textContent).toBe("yes");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/refresh");
  });

  it("transitions to unauthenticated on mount when /auth/refresh fails (no cookie)", async () => {
    document.cookie = "session_hint=1";
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        return {
          status: 401,
          json: async () => ({
            success: false,
            error: {
              code: "AUTH_UNAUTHORIZED",
              message: "Thiếu refresh token.",
              request_id: "req-no-rt",
              details: null,
              is_crisis_signal: false,
            },
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("unauthenticated");
    });
    expect(screen.getByTestId("has-token").textContent).toBe("no");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/auth/refresh");
  });

  it("keeps localStorage and sessionStorage empty after login", async () => {
    const fetchMock = vi.fn(async (url: string) => {
      if (url === "/api/v1/auth/refresh") {
        return {
          status: 401,
          json: async () => ({
            success: false,
            error: {
              code: "AUTH_UNAUTHORIZED",
              message: "Thiếu refresh token.",
              request_id: "req-init",
              details: null,
              is_crisis_signal: false,
            },
          }),
        };
      }
      if (url === "/api/v1/auth/login") {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: {
              access_token: "login-access-token",
              token_type: "bearer",
              expires_in: 1800,
              user: {
                id: "u-2",
                email: "user@example.com",
                full_name: "Test User",
                role: "USER",
                is_verified: true,
                created_at: "2026-11-21T00:00:00Z",
              },
            },
          }),
        };
      }
      throw new Error(`Unexpected URL: ${url}`);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <AuthProbe />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("unauthenticated");
    });

    fireEvent.click(screen.getByText("DoLogin"));

    await waitFor(() => {
      expect(screen.getByTestId("status").textContent).toBe("authenticated");
    });

    expect(window.localStorage.length ?? Object.keys(window.localStorage).length).toBe(0);
    expect(window.sessionStorage.length ?? Object.keys(window.sessionStorage).length).toBe(0);
  });
});
