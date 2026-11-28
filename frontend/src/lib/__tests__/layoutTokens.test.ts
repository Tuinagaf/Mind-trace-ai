import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

const TARGET_FILES = [
  "app/(protected)/layout.tsx",
  "app/(auth)/login/page.tsx",
  "app/(auth)/register/page.tsx",
];

describe("Layout & Auth pages: semantic tokens", () => {
  for (const rel of TARGET_FILES) {
    it(`${rel} has no hardcoded hex colors (bg-[#, text-[#, border-[#)`, () => {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
    });
  }
});
