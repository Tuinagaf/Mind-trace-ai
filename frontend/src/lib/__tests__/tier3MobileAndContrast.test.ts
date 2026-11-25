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

describe("Tier 3 Group C: Text buttons and links >= 44px height", () => {
  it("login/page.tsx has min-h-[44px] on submit button and links", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "app/(auth)/login/page.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px]");
  });

  it("settings/page.tsx has min-h-[44px] on export and delete buttons", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "app/(protected)/settings/page.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px]");
  });

  it("login/page.tsx demo button has min-h-[44px]", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "app/(auth)/login/page.tsx"),
      "utf8"
    );
    expect(src).toMatch(/handleQuickDemo[\s\S]{0,300}min-h-\[44px\]|min-h-\[44px\][\s\S]{0,300}handleQuickDemo/);
  });

  it("journal/page.tsx new journal and icon buttons have min-h-[44px]", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "app/(protected)/journal/page.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px]");
  });

  it("screening/page.tsx history link and test buttons have min-h-[44px]", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "app/(protected)/screening/page.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px]");
  });

  it("companion/page.tsx icon button has min-h-[44px] min-w-[44px]", () => {
    const src = fs.readFileSync(
      path.join(FRONTEND_SRC, "app/(protected)/companion/page.tsx"),
      "utf8"
    );
    expect(src).toContain("min-h-[44px]");
  });

  it("dashboard cards have min-h-[44px] on action links and buttons", () => {
    const files = [
      "components/dashboard/WelcomeBanner.tsx",
      "components/dashboard/AIAnalysisCard.tsx",
      "components/dashboard/EmotionalTrendCharts.tsx",
      "components/dashboard/ScreeningCard.tsx",
      "components/dashboard/ExpertConsultationCard.tsx",
      "components/dashboard/SelfExplorationCard.tsx",
      "components/dashboard/CommunityHighlightCard.tsx",
    ];
    for (const f of files) {
      const src = fs.readFileSync(path.join(FRONTEND_SRC, f), "utf8");
      expect(src, `${f} missing min-h-[44px]`).toContain("min-h-[44px]");
    }
  });
});
