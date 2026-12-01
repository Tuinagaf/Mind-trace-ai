// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";

const frontendRoot = path.resolve(__dirname, "../../..");
const srcRoot = path.resolve(__dirname, "../..");
const publicBrandingDir = path.join(frontendRoot, "public", "branding");

describe("Batch 1: Branding assets, BrandLogo & AppShell polish", () => {
  it("contains synced branding assets in frontend/public/branding", () => {
    const expectedFiles = [
      "logotachnen.png",
      "logo-icon.png",
      "logo-icon-192.png",
      "favicon.ico",
      "favicon.png",
    ];
    for (const file of expectedFiles) {
      expect(fs.existsSync(path.join(publicBrandingDir, file))).toBe(true);
    }
  });

  it("configures branding favicons in app/layout.tsx while preserving apple-touch-icon", () => {
    const layoutSrc = fs.readFileSync(path.join(srcRoot, "app/layout.tsx"), "utf-8");
    expect(layoutSrc).toContain("/branding/favicon.ico");
    expect(layoutSrc).toContain("/branding/favicon.png");
    expect(layoutSrc).toContain("apple-touch-icon");
  });

  it("renders BrandLogo with /branding/logotachnen.png and semantic classes only", async () => {
    const brandLogoPath = path.join(srcRoot, "components/ui/BrandLogo.tsx");
    expect(fs.existsSync(brandLogoPath)).toBe(true);
    const brandLogoSrc = fs.readFileSync(brandLogoPath, "utf-8");
    expect(brandLogoSrc).not.toMatch(/(?:bg|text|border)-\[#/);
    expect(brandLogoSrc).not.toContain("localStorage");
    expect(brandLogoSrc).not.toContain("fetch(");
    expect(brandLogoSrc).toContain("motion-reduce:");

    const { BrandLogo } = await import("@/components/ui/BrandLogo");
    render(<BrandLogo size="md" />);
    const img = screen.getByRole("img", { name: /MIND TRACE AI/i });
    expect(img.getAttribute("src")).toBe("/branding/logotachnen.png");
  });

  it("integrates BrandLogo into Sidebar, MobileNav, and Navbar without hex colors or dead fixtures", () => {
    for (const rel of [
      "components/layout/Sidebar.tsx",
      "components/layout/MobileNav.tsx",
      "components/layout/Navbar.tsx",
      "components/layout/AppShell.tsx",
    ]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
    }

    const sidebar = fs.readFileSync(path.join(srcRoot, "components/layout/Sidebar.tsx"), "utf-8");
    const mobile = fs.readFileSync(path.join(srcRoot, "components/layout/MobileNav.tsx"), "utf-8");
    const navbar = fs.readFileSync(path.join(srcRoot, "components/layout/Navbar.tsx"), "utf-8");

    expect(sidebar).toContain("BrandLogo");
    expect(mobile).toContain("BrandLogo");
    expect(navbar).toContain("BrandLogo");
    // Dead unused demo notifications array removed from Navbar
    expect(navbar).not.toContain("ThS. Lê Thanh Hà");
  });
});
