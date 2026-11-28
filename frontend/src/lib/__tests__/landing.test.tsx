// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";

const appRoot = path.resolve(__dirname, "../../app");

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({ isAuthenticated: false, user: null }),
}));

describe("Public landing page & /dashboard route", () => {
  it("has /dashboard route at app/(protected)/dashboard/page.tsx", () => {
    expect(fs.existsSync(path.join(appRoot, "(protected)/dashboard/page.tsx"))).toBe(true);
  });

  it("renders public landing at / with links to /login, /register, and 115 crisis note", async () => {
    const { default: LandingPage } = await import("../../app/page");
    render(<LandingPage />);
    expect(screen.getAllByRole("link", { name: /Đăng nhập/i })[0].getAttribute("href")).toBe("/login");
    expect(screen.getAllByRole("link", { name: /Đăng ký/i })[0].getAttribute("href")).toBe("/register");
    expect(screen.getByText(/115/)).toBeTruthy();
  });

  it("has no fixtures/demo imports and no hardcoded hex colors in app/page.tsx", () => {
    const content = fs.readFileSync(path.join(appRoot, "page.tsx"), "utf-8");
    expect(content).not.toContain("fixtures/demo");
    expect(content).not.toMatch(/bg-\[#|text-\[#/);
  });
});
