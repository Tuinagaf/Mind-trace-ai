// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockAuthState = {
  user: { id: "u-1", email: "user@example.com", fullName: "Minh", role: "USER" },
  status: "authenticated" as const,
  rolesLoaded: true,
  adminRoles: [] as string[],
  expertApplicationStatus: null as "pending" | "approved" | "rejected" | "cancelled" | "suspended" | null,
  logout: vi.fn(),
};

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

const mockPush = vi.fn();
let mockPathname = "/dashboard";

vi.mock("next/navigation", () => ({
  usePathname: () => mockPathname,
  useRouter: () => ({ push: mockPush }),
}));

import { AppShell } from "@/components/layout/AppShell";

const LAYOUT_DIR = path.resolve(__dirname, "../../components/layout");

function clearSpaceCookie() {
  document.cookie = "mt_space=; Path=/; Max-Age=0";
}

describe("Workspace Switcher (User / Expert / Admin) with role gating & cookie persistence", () => {
  afterEach(() => {
    cleanup();
    clearSpaceCookie();
    mockPathname = "/dashboard";
    mockAuthState.adminRoles = [];
    mockAuthState.rolesLoaded = true;
    mockAuthState.expertApplicationStatus = null;
    mockAuthState.user = { id: "u-1", email: "user@example.com", fullName: "Minh", role: "USER" };
    vi.restoreAllMocks();
  });

  it("has zero direct fetch(, zero localStorage, and zero hardcoded hex classes in space switcher & layout files", () => {
    const filesToCheck = ["AppShell.tsx", "Sidebar.tsx", "MobileNav.tsx", "SpaceContext.tsx", "SpaceSwitcher.tsx"];
    for (const f of filesToCheck) {
      const full = path.join(LAYOUT_DIR, f);
      expect(fs.existsSync(full), `Missing file ${f}`).toBe(true);
      const src = fs.readFileSync(full, "utf8");
      expect(src, `${f} must not call fetch(`).not.toMatch(/\bfetch\s*\(/);
      expect(src, `${f} must not use localStorage`).not.toContain("localStorage");
      expect(src, `${f} must not contain hardcoded hex classes`).not.toMatch(/(bg|text|border)-\[#/);
    }
  });

  it("hides Expert and Admin spaces for regular users and falls back to User if cookie requests unauthorized space", async () => {
    document.cookie = "mt_space=admin; Path=/";
    mockAuthState.adminRoles = [];
    mockAuthState.rolesLoaded = true;
    mockAuthState.expertApplicationStatus = null;

    render(
      <AppShell>
        <div>Nội dung người dùng</div>
      </AppShell>
    );

    expect(screen.getByRole("tab", { name: /Không gian người dùng/i })).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Không gian chuyên gia/i })).toBeNull();
    expect(screen.queryByRole("tab", { name: /Không gian quản trị/i })).toBeNull();

    await waitFor(() => {
      expect(document.cookie).toContain("mt_space=user");
      expect(document.cookie).not.toMatch(/Bearer|eyJ|access_token/i);
    });
  });

  it("shows Expert space for approved professional, saves mt_space cookie without token, and switches Sidebar menu", async () => {
    mockAuthState.expertApplicationStatus = "approved";
    mockAuthState.adminRoles = [];

    render(
      <AppShell>
        <div>Nội dung</div>
      </AppShell>
    );

    const expertTab = screen.getByRole("tab", { name: /Không gian chuyên gia/i });
    expect(expertTab).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Không gian quản trị/i })).toBeNull();

    fireEvent.click(expertTab);

    await waitFor(() => {
      expect(document.cookie).toContain("mt_space=expert");
      expect(document.cookie).not.toMatch(/Bearer|eyJ|access_token/i);
      expect(expertTab.getAttribute("aria-selected")).toBe("true");
    });

    // Menu chuyên gia chỉ hiện mục chuyên gia (/professional), không hiện mục user (/tarot)
    expect(screen.getByRole("link", { name: /Cổng Chuyên gia/i })).toBeTruthy();
    expect(screen.queryByRole("link", { name: /Tarot/i })).toBeNull();
    expect(mockPush).toHaveBeenCalledWith("/professional");
  });

  it("shows Admin space for ops_admin, navigates to /admin, and renders /admin link in Sidebar", async () => {
    mockPush.mockReset();
    mockAuthState.expertApplicationStatus = null;
    mockAuthState.adminRoles = ["ops_admin"];

    render(
      <AppShell>
        <div>Nội dung</div>
      </AppShell>
    );

    const adminTab = screen.getByRole("tab", { name: /Không gian quản trị/i });
    expect(adminTab).toBeTruthy();
    expect(screen.queryByRole("tab", { name: /Không gian chuyên gia/i })).toBeNull();

    fireEvent.click(adminTab);

    await waitFor(() => {
      expect(document.cookie).toContain("mt_space=admin");
      expect(mockPush).toHaveBeenCalledWith("/admin");
      expect(screen.getByRole("link", { name: /Quản trị hệ thống/i })).toBeTruthy();
    });
  });

  it("preserves mt_space=admin cookie while rolesLoaded is false (prevents login race condition)", async () => {
    document.cookie = "mt_space=admin; Path=/";
    mockAuthState.rolesLoaded = false;
    mockAuthState.adminRoles = [];

    render(
      <AppShell>
        <div>Nội dung</div>
      </AppShell>
    );

    expect(document.cookie).toContain("mt_space=admin");
  });

  it("auto-syncs Expert space on /professional routes and recognizes legacy PROFESSIONAL role", async () => {
    mockPathname = "/professional/availability";
    document.cookie = "mt_space=user; Path=/";
    mockAuthState.expertApplicationStatus = null;
    mockAuthState.user = { id: "u-pro", email: "pro@example.com", fullName: "Hà", role: "PROFESSIONAL" };

    render(
      <AppShell>
        <div>Lịch chuyên gia</div>
      </AppShell>
    );

    const expertTab = screen.getByRole("tab", { name: /Không gian chuyên gia/i });
    await waitFor(() => {
      expect(expertTab.getAttribute("aria-selected")).toBe("true");
      expect(document.cookie).toContain("mt_space=expert");
    });
  });

  it("auto-syncs Admin space on /admin routes even when mt_space cookie was user", async () => {
    mockPathname = "/admin/users";
    document.cookie = "mt_space=user; Path=/";
    mockAuthState.adminRoles = ["ops_admin"];
    mockAuthState.expertApplicationStatus = null;

    render(
      <AppShell>
        <div>Quản trị</div>
      </AppShell>
    );

    const adminTab = screen.getByRole("tab", { name: /Không gian quản trị/i });
    await waitFor(() => {
      expect(adminTab.getAttribute("aria-selected")).toBe("true");
      expect(document.cookie).toContain("mt_space=admin");
    });
  });
});
