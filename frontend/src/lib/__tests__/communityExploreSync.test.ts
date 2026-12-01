import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

const BATCH4_FILES = [
  "app/(protected)/community/page.tsx",
  "app/(protected)/community/[postId]/page.tsx",
  "app/(protected)/experts/page.tsx",
  "app/(protected)/appointments/page.tsx",
  "app/(protected)/tarot/page.tsx",
  "app/(protected)/numerology/page.tsx",
  "app/(protected)/profile/page.tsx",
  "app/(protected)/settings/page.tsx",
];

describe("Batch 4: Community, Experts, Appointments, Explore & Account UI sync", () => {
  it("keeps all 8 pages free of hardcoded hex classes, localStorage, and direct fetch(", () => {
    for (const rel of BATCH4_FILES) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content, `${rel} still contains hex utility`).not.toMatch(
        /(?:bg|text|border|from|to|via|placeholder|accent|ring)-\[#/
      );
      expect(content).not.toMatch(/localStorage\.(?:getItem|setItem)/);
      expect(content).not.toContain("fetch(");
    }
  });

  it("removes legacy neon glow shadows and respects reduced-motion in Tarot and Numerology", () => {
    const tarot = fs.readFileSync(path.join(srcRoot, "app/(protected)/tarot/page.tsx"), "utf-8");
    const numerology = fs.readFileSync(path.join(srcRoot, "app/(protected)/numerology/page.tsx"), "utf-8");

    expect(tarot).not.toContain("rgba(255,203,36");
    expect(tarot).not.toContain("shadow-glow");
    expect(tarot).toContain("motion-reduce:");

    expect(numerology).not.toContain("shadow-glow");
    expect(numerology).toContain("motion-safe:");
  });

  it("polishes Profile page with min-h-[44px] submit button and motion-reduce support", () => {
    const profile = fs.readFileSync(path.join(srcRoot, "app/(protected)/profile/page.tsx"), "utf-8");
    expect(profile).toContain("min-h-[44px]");
    expect(profile).toContain("motion-reduce:");
  });
});
