import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const layoutRoot = path.resolve(__dirname, "../../components/layout");
const appRoot = path.resolve(__dirname, "../../app");

describe("Layout shell sync & MENU_ITEMS", () => {
  it("keeps AppShell, Sidebar, MobileNav free of localStorage, fetch(, and hardcoded hex colors", () => {
    for (const file of ["AppShell.tsx", "Sidebar.tsx", "MobileNav.tsx"]) {
      const content = fs.readFileSync(path.join(layoutRoot, file), "utf-8");
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
    }
  });

  it("defines MENU_ITEMS with only real routes and uses /dashboard instead of /", async () => {
    const mod = await import("../../components/layout/menuItems");
    expect(Array.isArray(mod.MENU_ITEMS)).toBe(true);
    const hrefs = mod.MENU_ITEMS.map((item: { href: string }) => item.href);
    expect(hrefs).toContain("/dashboard");
    expect(hrefs).toContain("/admin");
    expect(hrefs).not.toContain("/");
    for (const forbidden of ["/knowledge", "/chat"]) {
      expect(hrefs).not.toContain(forbidden);
    }
    for (const href of hrefs) {
      const routeDir = path.join(appRoot, "(protected)", href.replace(/^\//, ""), "page.tsx");
      expect(fs.existsSync(routeDir)).toBe(true);
    }
  });

  it("uses MENU_ITEMS in Sidebar.tsx and MobileNav.tsx", () => {
    const sidebar = fs.readFileSync(path.join(layoutRoot, "Sidebar.tsx"), "utf-8");
    const mobile = fs.readFileSync(path.join(layoutRoot, "MobileNav.tsx"), "utf-8");
    expect(sidebar).toContain("MENU_ITEMS");
    expect(mobile).toContain("MENU_ITEMS");
  });

  it("does not trap fixed modals inside a low z-index stacking context on AppShell <main>", () => {
    const appShell = fs.readFileSync(path.join(layoutRoot, "AppShell.tsx"), "utf-8");
    const mainTag = appShell.match(/<main\b[^>]*>/)?.[0] ?? "";
    expect(mainTag).not.toMatch(/\bz-\d+\b/);
  });
});
