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

describe("Tier 3 Group B: Touch targets >= 44x44 for Navbar and icon buttons", () => {
  it("Navbar buttons/links have min-h-[44px] min-w-[44px]", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "components/layout/Navbar.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px] min-w-[44px]");
  });

  it("EmotionalCheckinCard 6 check-in buttons have min-h-[44px]", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "components/dashboard/EmotionalCheckinCard.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px]");
  });
});
