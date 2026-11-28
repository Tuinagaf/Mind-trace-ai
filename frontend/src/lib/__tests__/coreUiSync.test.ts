import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const protectedRoot = path.resolve(__dirname, "../../app/(protected)");

const PAGE_EXPECTATIONS: Record<string, { wrapper: string; animations: string[] }> = {
  companion: {
    wrapper: "sm:flex-row",
    animations: ["transition-colors"],
  },
  screening: {
    wrapper: "max-w-4xl",
    animations: ["animate-in", "transition-colors"],
  },
  journal: {
    wrapper: "max-w-5xl",
    animations: ["animate-spin", "transition-colors"],
  },
  "ai-analysis": {
    wrapper: "max-w-4xl",
    animations: ["animate-in", "transition-opacity"],
  },
};

describe("Stage 3: Core UI sync expectations (companion, screening, journal, ai-analysis)", () => {
  for (const [page, spec] of Object.entries(PAGE_EXPECTATIONS)) {
    it(`${page}/page.tsx matches upstream layout wrapper, animations, token safety, and apiClient`, () => {
      const content = fs.readFileSync(path.join(protectedRoot, page, "page.tsx"), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("localStorage");
      expect(content).not.toContain("fetch(");
      expect(content).toMatch(/apiClient|apiRequest/);
      expect(content).toContain(spec.wrapper);
      for (const anim of spec.animations) {
        expect(content, `${page}/page.tsx missing animation class "${anim}"`).toContain(anim);
      }
    });
  }
});
