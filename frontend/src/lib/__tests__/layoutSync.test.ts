import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const componentsRoot = path.resolve(__dirname, "../../components");

describe("Layout sync & ThemeSwitcher", () => {
  it("keeps Navbar, Sidebar, MobileNav, AppShell free of localStorage and direct fetch", () => {
    for (const file of [
      "layout/Navbar.tsx",
      "layout/Sidebar.tsx",
      "layout/MobileNav.tsx",
      "layout/AppShell.tsx",
    ]) {
      const content = fs.readFileSync(path.join(componentsRoot, file), "utf-8");
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
    }
  });

  it("provides ThemeSwitcher component using data-theme without localStorage", () => {
    const switcherPath = path.join(componentsRoot, "ui/ThemeSwitcher.tsx");
    expect(fs.existsSync(switcherPath)).toBe(true);
    const content = fs.readFileSync(switcherPath, "utf-8");
    expect(content).toContain("data-theme");
    expect(content).not.toContain("localStorage");
  });
});
