import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const dashboardDir = path.resolve(__dirname, "../../components/dashboard");

const DASHBOARD_FILES = [
  "EmotionalTrendCharts.tsx",
  "EmotionalCheckinCard.tsx",
  "AIAnalysisCard.tsx",
  "ScreeningCard.tsx",
  "CommunityHighlightCard.tsx",
  "SelfExplorationCard.tsx",
  "WelcomeBanner.tsx",
  "ExpertConsultationCard.tsx",
  "ConversationStressCard.tsx",
];

describe("Dashboard components: semantic tokens", () => {
  for (const file of DASHBOARD_FILES) {
    it(`${file} has no hardcoded hex colors (bg-[#, text-[#, border-[#) and uses semantic text tokens`, () => {
      const content = fs.readFileSync(path.join(dashboardDir, file), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).toMatch(/text-ink|text-primary/);
    });
  }
});
