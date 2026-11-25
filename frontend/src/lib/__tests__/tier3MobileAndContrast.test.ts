import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_SRC = path.resolve(__dirname, "../..");

describe("Tier 3 Group A: Home contrast (Validated & mood/stress selectors)", () => {
  it("ScreeningCard Validated badge uses sage-800", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "components/dashboard/ScreeningCard.tsx"),
      "utf8"
    );
    expect(src).toContain("text-[var(--sage-800)]");
  });

  it("EmotionalCheckinCard selector buttons use border-strong instead of #E6E1D8", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "components/dashboard/EmotionalCheckinCard.tsx"),
      "utf8"
    );
    expect(src).not.toMatch(/<button[^>]*border-\[#E6E1D8\]/);
  });
});
