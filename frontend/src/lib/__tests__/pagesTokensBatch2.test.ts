import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../app/(protected)");

describe("Pages batch 2 (numerology, appointments): semantic tokens", () => {
  for (const page of ["numerology", "appointments"]) {
    it(`${page}/page.tsx has no hardcoded hex colors (bg-[#, text-[#, border-[#)`, () => {
      const content = fs.readFileSync(path.join(root, page, "page.tsx"), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
    });
  }
});
