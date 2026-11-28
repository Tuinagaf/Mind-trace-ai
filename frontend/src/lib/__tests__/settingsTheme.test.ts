import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const settingsPath = path.resolve(__dirname, "../../app/(protected)/settings/page.tsx");

describe("Settings page: semantic tokens for dark mode", () => {
  it("has no hardcoded hex colors (text-[#, bg-[#, border-[#) and uses semantic tokens", () => {
    const content = fs.readFileSync(settingsPath, "utf-8");
    expect(content).not.toMatch(/(?:text|bg|border)-\[#/);
    expect(content).toMatch(/text-ink|text-primary/);
    expect(content).toContain("bg-surface-muted");
  });
});
