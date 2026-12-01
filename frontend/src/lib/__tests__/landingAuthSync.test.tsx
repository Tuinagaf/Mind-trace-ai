// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({
    isAuthenticated: false,
    user: null,
    isLoading: false,
    login: vi.fn().mockResolvedValue({ ok: true }),
    register: vi.fn().mockResolvedValue({ ok: true }),
  }),
}));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  usePathname: () => "/",
}));

describe("Batch 2: Landing, Login & Register UI sync", () => {
  it("renders upgraded Landing page with BrandLogo, ThemeSwitcher, interactive mood check-in, and real CTAs", async () => {
    const { default: LandingPage } = await import("@/app/page");
    render(<LandingPage />);

    // BrandLogo rendered
    const logos = screen.getAllByRole("img", { name: /MIND TRACE AI/i });
    expect(logos.length).toBeGreaterThanOrEqual(1);
    expect(logos[0].getAttribute("src")).toBe("/branding/logotachnen.png");

    // ThemeSwitcher button present
    expect(screen.getByRole("button", { name: /Chuyển giao diện/i })).toBeTruthy();

    // Interactive mood check-in tabs & mood selection
    const stressedBtn = screen.getByRole("button", { name: /Căng thẳng/i });
    fireEvent.click(stressedBtn);
    expect(screen.getByText(/Tâm sự cùng Trợ lý AI/i)).toBeTruthy();

    // Preserves login, register and 115 crisis note
    expect(screen.getAllByRole("link", { name: /Đăng nhập/i })[0].getAttribute("href")).toBe("/login");
    expect(screen.getAllByRole("link", { name: /Đăng ký/i })[0].getAttribute("href")).toBe("/register");
    expect(screen.getByText(/115/)).toBeTruthy();
  });

  it("integrates BrandLogo and ThemeSwitcher in Login and Register without any hardcoded hex", () => {
    for (const rel of [
      "app/page.tsx",
      "app/(auth)/login/page.tsx",
      "app/(auth)/register/page.tsx",
    ]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).toContain("BrandLogo");
      expect(content).toContain("ThemeSwitcher");
      expect(content).not.toMatch(/(?:bg|text|border|from|to|placeholder|accent)-\[#/);
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
      expect(content).toContain("motion-reduce:");
    }
  });
});
