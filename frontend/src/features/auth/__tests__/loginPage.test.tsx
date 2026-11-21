// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { AuthProvider } from "@/features/auth/AuthContext";
import LoginPage from "@/app/(auth)/login/page";

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
  }),
  useSearchParams: () => new URLSearchParams(),
}));

describe("LoginPage submit button & AuthContext refresh isolation", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("test_login_form_renders_when_refresh_hangs", () => {
    const fetchMock = vi.fn().mockImplementation(() => new Promise(() => {}));
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    const submitBtn = screen.getByRole("button", { name: /Đăng nhập/i }) as HTMLButtonElement;
    expect(submitBtn.textContent).not.toContain("Đang xử lý...");
    expect(submitBtn.disabled).toBe(false);
  });

  it("test_login_form_renders_when_refresh_401", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 401,
      json: async () => ({
        success: false,
        error: { code: "AUTH_UNAUTHORIZED", message: "Unauthorized" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    await waitFor(() => {
      const submitBtn = screen.getByRole("button", { name: /Đăng nhập/i }) as HTMLButtonElement;
      expect(submitBtn.disabled).toBe(false);
      expect(submitBtn.textContent).not.toContain("Đang xử lý...");
    });
  });

  it("test_submit_resets_button_after_error", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 401,
        json: async () => ({
          success: false,
          error: { code: "AUTH_UNAUTHORIZED", message: "Unauthorized" },
        }),
      })
      .mockResolvedValueOnce({
        status: 401,
        json: async () => ({
          success: false,
          error: { code: "AUTH_UNAUTHORIZED", message: "Email hoặc mật khẩu không đúng." },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    const emailInput = screen.getByPlaceholderText(/example\.com/i);
    const passwordInput = screen.getByPlaceholderText(/••••/);
    fireEvent.change(emailInput, { target: { value: "user@example.com" } });
    fireEvent.change(passwordInput, { target: { value: "WrongPass@123" } });

    const submitBtn = screen.getByRole("button", { name: /Đăng nhập/i }) as HTMLButtonElement;
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(submitBtn.disabled).toBe(false);
      expect(submitBtn.textContent).toContain("Đăng nhập");
      expect(submitBtn.textContent).not.toContain("Đang xử lý...");
    });
  });
});
