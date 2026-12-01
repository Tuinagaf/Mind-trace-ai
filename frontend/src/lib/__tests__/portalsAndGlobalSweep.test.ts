import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

function walkFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "__tests__") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, acc);
    } else if (entry.name.endsWith(".ts") || entry.name.endsWith(".tsx")) {
      acc.push(full);
    }
  }
  return acc;
}

describe("Batch 5: Professional & Admin Portals + Global Calm Wellness Sweep", () => {
  it("integrates BrandLogo into Professional and Admin portal headers", () => {
    const pro = fs.readFileSync(path.join(srcRoot, "app/(protected)/professional/page.tsx"), "utf-8");
    const admin = fs.readFileSync(path.join(srcRoot, "app/(protected)/admin/page.tsx"), "utf-8");
    expect(pro).toContain("BrandLogo");
    expect(admin).toContain("BrandLogo");
  });

  it("ensures zero hardcoded hex utility classes across all frontend/src files (excluding __tests__)", () => {
    const files = walkFiles(srcRoot);
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      if (/(?:bg|text|border|placeholder|from|to|via|accent|ring)-\[#/.test(content)) {
        offenders.push(path.relative(srcRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });

  it("ensures zero legacy neon glow shadows across all frontend/src files (excluding __tests__)", () => {
    const files = walkFiles(srcRoot);
    const offenders: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      if (/shadow-\[0_0_|shadow-glow/.test(content)) {
        offenders.push(path.relative(srcRoot, file));
      }
    }
    expect(offenders).toEqual([]);
  });
});
