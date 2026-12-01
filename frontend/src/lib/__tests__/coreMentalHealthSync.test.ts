import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

const CORE_FILES = [
  "components/dashboard/WelcomeBanner.tsx",
  "app/(protected)/dashboard/page.tsx",
  "app/(protected)/journal/page.tsx",
  "app/(protected)/companion/page.tsx",
  "app/(protected)/screening/page.tsx",
  "app/(protected)/history/page.tsx",
  "app/(protected)/ai-analysis/page.tsx",
];

describe("Batch 3: Core mental health pages Calm Wellness UI sync", () => {
  it("eliminates all hardcoded hex utility classes (including gradients/placeholders) across the 6 core pages and WelcomeBanner", () => {
    for (const rel of CORE_FILES) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content, `${rel} still contains hex utility`).not.toMatch(
        /(?:bg|text|border|from|to|via|placeholder|accent|ring)-\[#/
      );
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
    }
  });

  it("removes legacy dark-purple gradient leftovers in screening and history pages", () => {
    const screening = fs.readFileSync(path.join(srcRoot, "app/(protected)/screening/page.tsx"), "utf-8");
    const history = fs.readFileSync(path.join(srcRoot, "app/(protected)/history/page.tsx"), "utf-8");
    for (const hex of ["#211B38", "#120E22", "#171329"]) {
      expect(screening).not.toContain(hex);
      expect(history).not.toContain(hex);
    }
  });

  it("integrates BrandLogo and motion-reduce support into WelcomeBanner and Companion header", () => {
    const welcome = fs.readFileSync(path.join(srcRoot, "components/dashboard/WelcomeBanner.tsx"), "utf-8");
    const companion = fs.readFileSync(path.join(srcRoot, "app/(protected)/companion/page.tsx"), "utf-8");
    expect(welcome).toContain("BrandLogo");
    expect(welcome).toContain("motion-reduce:");
    expect(companion).toContain("BrandLogo");
    expect(companion).toContain("motion-reduce:");
  });
});
