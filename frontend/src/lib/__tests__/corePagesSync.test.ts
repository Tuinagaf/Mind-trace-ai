import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const protectedRoot = path.resolve(__dirname, "../../app/(protected)");

describe("Core pages sync: token safety & apiClient", () => {
  for (const page of ["companion", "screening", "journal", "ai-analysis"]) {
    it(`${page}/page.tsx has no hardcoded hex colors, no localStorage, no direct fetch, and uses apiRequest`, () => {
      const content = fs.readFileSync(path.join(protectedRoot, page, "page.tsx"), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
      expect(content).toMatch(/apiClient|apiRequest/);
    });
  }
});
