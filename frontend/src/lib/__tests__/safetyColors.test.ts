import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");
const navbarPath = path.join(srcRoot, "components/layout/Navbar.tsx");
const crisisModalPath = path.join(srcRoot, "components/common/CrisisAlertModal.tsx");

describe("Safety-critical components: semantic tokens & preserved behavior", () => {
  it("Navbar.tsx has no hardcoded hex colors (bg-[#, text-[#, border-[#) and preserves navigation links", () => {
    const content = fs.readFileSync(navbarPath, "utf-8");
    expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
    expect(content).toContain('href="/companion"');
    expect(content).toContain('href="/profile"');
    expect(content).toContain("CRISIS_HOTLINE_VI.phone");
    expect(content).toContain("CRISIS_HOTLINE_VI.emergencyPhone");
  });

  it("CrisisAlertModal.tsx has no hardcoded hex colors and preserves 115 emergency link, warning text, and close button", () => {
    const content = fs.readFileSync(crisisModalPath, "utf-8");
    expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
    expect(content).toContain("CRISIS_HOTLINE_VI.emergencyPhone");
    expect(content).toContain("Bạn không đơn độc — Hãy liên hệ hỗ trợ ngay");
    expect(content).toContain("onClick={onClose}");
  });
});
