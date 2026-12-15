// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { AuthProvider } from "@/features/auth/AuthContext";
import LoginPage from "@/app/(auth)/login/page";

const mockReplace = vi.fn();
let mockSearchParams = new URLSearchParams();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: mockReplace,
    prefetch: vi.fn(),
  }),
  useSearchParams: () => mockSearchParams,
}));

describe("LoginPage submit button & AuthContext refresh isolation", () => {
  afterEach(() => {
    cleanup();
    mockReplace.mockReset();
    mockSearchParams = new URLSearchParams();
    window.history.replaceState({}, "", "/login");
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

  it("locks quick demo accounts behind 11anhpham1! passcode and redirects Demo User to /dashboard even with ?next=/professional", async () => {
    window.history.replaceState({}, "", "/login?next=%2Fprofessional");
    const fetchMock = vi.fn().mockImplementation((url: string) => {
      if (String(url).includes("/auth/login")) {
        return Promise.resolve({
          ok: true,
          status: 200,
          json: async () => ({
            success: true,
            data: {
              access_token: "tok-demo",
              user: { id: "u-demo", email: "demo.user@mindtrace.app", full_name: "An", role: "USER" },
            },
          }),
        });
      }
      if (String(url).includes("/admin/me/roles")) {
        return Promise.resolve({ ok: true, status: 200, json: async () => ({ success: true, data: [] }) });
      }
      if (String(url).includes("/professionals/me/application")) {
        return Promise.resolve({
          ok: false,
          status: 404,
          json: async () => ({ success: false, error: { code: "NOT_FOUND", message: "404" } }),
        });
      }
      return Promise.resolve({ ok: false, status: 401, json: async () => ({ success: false }) });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(
      <AuthProvider>
        <LoginPage />
      </AuthProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Tài khoản Demo nhanh/i }));

    // Demo account buttons must stay hidden before passcode unlock
    expect(screen.queryByText(/demo\.user@mindtrace\.app/i)).toBeNull();

    const lockInput = screen.getByLabelText("Mã khóa tài khoản Demo");
    const unlockBtn = screen.getByRole("button", { name: "Mở khóa" });

    fireEvent.change(lockInput, { target: { value: "wrongpass" } });
    fireEvent.click(unlockBtn);
    expect(screen.getByText(/Mã khóa Demo không chính xác/i)).toBeTruthy();
    expect(screen.queryByText(/demo\.user@mindtrace\.app/i)).toBeNull();

    fireEvent.change(lockInput, { target: { value: "11anhpham1!" } });
    fireEvent.click(unlockBtn);

    await waitFor(() => {
      expect(screen.getByText(/demo\.user@mindtrace\.app/i)).toBeTruthy();
      expect(screen.getByText(/demo\.expert@mindtrace\.app/i)).toBeTruthy();
      expect(screen.getByText(/demo\.admin@mindtrace\.app/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Vào User Demo/i }));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith("/dashboard");
    });
  });
});
