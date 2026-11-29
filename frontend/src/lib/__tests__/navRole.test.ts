import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import type { MenuItem } from "../../components/layout/menuItems";

const srcRoot = path.resolve(__dirname, "../..");

describe("Role-based navigation & expert application CTA", () => {
  it("hides professional and admin items for regular users and shows them for matching roles", async () => {
    const mod = await import("../../components/layout/menuItems");
    expect(typeof mod.filterMenuItemsByRole).toBe("function");
    expect(typeof mod.canShowApplyExpertButton).toBe("function");

    const sampleItems: MenuItem[] = [
      ...mod.MENU_ITEMS,
      {
        name: "Quản trị hệ thống",
        href: "/admin-preview",
        icon: mod.MENU_ITEMS[0].icon,
        section: "Quản trị",
        roleScope: "admin",
      },
    ];

    // User thường: thấy mục User, KHÔNG thấy mục Chuyên gia (/professional) hay Quản trị
    const userVisible = mod
      .filterMenuItemsByRole(sampleItems, {
        adminRoles: [],
        expertApplicationStatus: null,
        userRole: "USER",
      })
      .map((i: MenuItem) => i.href);
    expect(userVisible).toContain("/dashboard");
    expect(userVisible).not.toContain("/professional");
    expect(userVisible).not.toContain("/admin-preview");

    // Chuyên gia pending/rejected/cancelled: vẫn KHÔNG thấy mục Chuyên gia
    for (const st of ["pending", "rejected", "cancelled"] as const) {
      const pendingVisible = mod
        .filterMenuItemsByRole(sampleItems, {
          adminRoles: [],
          expertApplicationStatus: st,
          userRole: "USER",
        })
        .map((i: MenuItem) => i.href);
      expect(pendingVisible).not.toContain("/professional");
      expect(pendingVisible).not.toContain("/admin-preview");
    }

    // Chuyên gia approved: thấy mục Chuyên gia, KHÔNG thấy Quản trị
    const proVisible = mod
      .filterMenuItemsByRole(sampleItems, {
        adminRoles: [],
        expertApplicationStatus: "approved",
        userRole: "professional",
      })
      .map((i: MenuItem) => i.href);
    expect(proVisible).toContain("/professional");
    expect(proVisible).not.toContain("/admin-preview");

    // Các vai trò quản trị: thấy mục Quản trị
    for (const adminRole of ["ops_admin", "moderator", "content_editor", "expert_reviewer"]) {
      const adminVisible = mod
        .filterMenuItemsByRole(sampleItems, {
          adminRoles: [adminRole],
          expertApplicationStatus: null,
          userRole: "USER",
        })
        .map((i: MenuItem) => i.href);
      expect(adminVisible).toContain("/admin-preview");
      expect(adminVisible).not.toContain("/professional");
    }
  });

  it("shows 'Đăng ký trở thành chuyên gia' CTA only when unapplied, cancelled, or rejected", async () => {
    const mod = await import("../../components/layout/menuItems");
    expect(mod.canShowApplyExpertButton(null)).toBe(true);
    expect(mod.canShowApplyExpertButton(undefined)).toBe(true);
    expect(mod.canShowApplyExpertButton("cancelled")).toBe(true);
    expect(mod.canShowApplyExpertButton("rejected")).toBe(true);
    expect(mod.canShowApplyExpertButton("pending")).toBe(false);
    expect(mod.canShowApplyExpertButton("approved")).toBe(false);
    expect(mod.canShowApplyExpertButton("suspended")).toBe(false);
  });

  it("loads roles via apiClient (no direct fetch() and no hardcoded hex colors)", () => {
    const authSrc = fs.readFileSync(path.join(srcRoot, "features/auth/AuthContext.tsx"), "utf-8");
    const sidebarSrc = fs.readFileSync(path.join(srcRoot, "components/layout/Sidebar.tsx"), "utf-8");
    const mobileSrc = fs.readFileSync(path.join(srcRoot, "components/layout/MobileNav.tsx"), "utf-8");
    const profileSrc = fs.readFileSync(path.join(srcRoot, "app/(protected)/profile/page.tsx"), "utf-8");

    expect(authSrc).toContain("/admin/me/roles");
    expect(authSrc).toContain("/professionals/me/application");
    expect(authSrc).not.toContain("fetch(");

    expect(sidebarSrc).toContain("filterMenuItemsByRole");
    expect(mobileSrc).toContain("filterMenuItemsByRole");
    expect(profileSrc).toContain("canApplyAsExpert");

    for (const src of [authSrc, sidebarSrc, mobileSrc, profileSrc]) {
      expect(src).not.toContain("fetch(");
      expect(src).not.toMatch(/(?:bg|text|border)-\[#/);
    }
  });
});
