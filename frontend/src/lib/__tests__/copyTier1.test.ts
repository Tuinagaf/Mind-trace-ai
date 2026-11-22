import { describe, expect, it } from "vitest";
import { COPY_VI } from "../../../../shared/copy/vi";

const REQUIRED_GROUPS = [
  "dashboard",
  "community",
  "experts",
  "settings",
  "history",
  "tarot",
  "numerology",
  "aiAnalysis",
  "profile",
  "appointments",
  "navbar",
  "sidebar",
] as const;

describe("Tier 1 Copy Completeness (shared/copy/vi.ts)", () => {
  it("contains all required screen/navigation copy groups with non-empty strings", () => {
    const copy = COPY_VI as Record<string, Record<string, unknown>>;
    for (const group of REQUIRED_GROUPS) {
      expect(copy[group], `Missing group: ${group}`).toBeDefined();
      const entries = Object.entries(copy[group]);
      expect(entries.length, `Empty group: ${group}`).toBeGreaterThan(0);
      for (const [k, v] of entries) {
        expect(typeof v, `${group}.${k} must be string`).toBe("string");
        expect((v as string).trim().length, `${group}.${k} must not be empty`).toBeGreaterThan(0);
      }
    }
  });
});
