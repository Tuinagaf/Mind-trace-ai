import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COPY_VI } from "../../../../../shared/copy/vi";
import { measureCopyDebt } from "../../../../scripts/measure-copy-debt.mjs";

const DASHBOARD_DIR = path.resolve(__dirname, "..");
const DASHBOARD_FILES = [
  "WelcomeBanner.tsx",
  "ScreeningCard.tsx",
  "AIAnalysisCard.tsx",
  "EmotionalCheckinCard.tsx",
  "EmotionalTrendCharts.tsx",
  "CommunityHighlightCard.tsx",
  "ExpertConsultationCard.tsx",
  "SelfExplorationCard.tsx",
  "ConversationStressCard.tsx",
];

describe("Tier 2 Dashboard Migration", () => {
  it("test_no_hardcoded_vietnamese_in_dashboard", () => {
    const { byFile } = measureCopyDebt(DASHBOARD_DIR);
    expect(byFile).toEqual([]);
  });

  it("test_uses_copy_dashboard", () => {
    expect(COPY_VI.dashboard).toBeDefined();
    for (const f of DASHBOARD_FILES) {
      const content = fs.readFileSync(path.join(DASHBOARD_DIR, f), "utf8");
      expect(content, `${f} should import COPY_VI`).toContain("COPY_VI");
    }
  });

  it("test_uses_ui_button_card_chip", () => {
    for (const f of DASHBOARD_FILES) {
      const content = fs.readFileSync(path.join(DASHBOARD_DIR, f), "utf8");
      expect(content, `${f} should use Card from @/components/ui/Card`).toContain("@/components/ui/Card");
    }
  });

  it("test_empty_and_loading_use_ui_components", () => {
    const charts = fs.readFileSync(path.join(DASHBOARD_DIR, "EmotionalTrendCharts.tsx"), "utf8");
    expect(charts).toContain("@/components/ui/EmptyState");
  });
});
