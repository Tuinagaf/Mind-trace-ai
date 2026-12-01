// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const wellnessMocks = vi.hoisted(() => ({
  getWellnessPlan: vi.fn(),
  getWellnessVersions: vi.fn(),
  upsertWellnessBaseline: vi.fn(),
  submitWellnessDailyCheckin: vi.fn(),
  resolveWellnessAdjustment: vi.fn(),
  submitActivityFeedback: vi.fn(),
  activateLowEnergyMode: vi.fn(),
  pauseWellnessPlan: vi.fn(),
  resumeWellnessPlan: vi.fn(),
  proposeWeeklyReview: vi.fn(),
  proposeMonthlyReview: vi.fn(),
}));

vi.mock("@/lib/wellnessApi", () => wellnessMocks);

describe("Đợt 2 UI: Transparent Multi-Signal Wellness Decision Card", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    wellnessMocks.getWellnessVersions.mockResolvedValue({ versions: [] });
    wellnessMocks.getWellnessPlan.mockResolvedValue({
      plan: {
        id: "plan-1",
        status: "active",
        current_version: 1,
        needs_profile: {
          focus_areas: ["calm_mind"],
          daily_time_minutes: 10,
          preferred_pace: "gentle",
          personal_note: null,
        },
        baseline_plan: {},
        weekly_goals: [],
        monthly_goals: [],
        updated_at: "2026-12-02T00:00:00Z",
      },
      daily_plan: {
        id: "dp-1",
        local_day: "2026-12-02",
        status: "active",
        mood_score: 2,
        mood_label: "Mệt mỏi",
        energy_level: 2,
        available_minutes: 10,
        activities: [],
        updated_at: "2026-12-02T00:00:00Z",
      },
      pending_adjustments: [],
      weekly_review: {
        period_days: 7,
        checkin_count: 3,
        avg_mood_score: 2.3,
        avg_energy_level: 2.0,
        completed_activities: 4,
        skipped_activities: 1,
        swapped_activities: 0,
        summary_vi: "Tuần qua khá căng thẳng.",
      },
      monthly_review: {
        period_days: 30,
        checkin_count: 10,
        avg_mood_score: 3.0,
        avg_energy_level: 2.8,
        completed_activities: 12,
        skipped_activities: 3,
        swapped_activities: 1,
        summary_vi: "Tháng qua ổn định.",
      },
      safety: {
        level: "none",
        is_crisis: false,
        encourage_professional: false,
        message_vi: "",
        reasons: [],
      },
      signal_decision: {
        decision: "reduce_and_suggest_expert",
        recommended_pace: "ultra_gentle",
        recommend_low_energy: true,
        recommend_expert: true,
        preferred_categories: ["breathing"],
        avoid_categories: ["movement"],
        reason_vi:
          "Kết quả DASS-21 gần nhất ở ngưỡng cần quan tâm — hệ thống giữ nhịp rất nhẹ nhàng và gợi ý kết nối chuyên gia.",
        signals_used: [
          {
            source: "daily_mood",
            label_vi: "Cảm xúc 7 ngày",
            status: "declining",
            summary_vi: "Trung bình 2.3/5 qua 5 ngày (declining).",
          },
          {
            source: "screening",
            label_vi: "Sàng lọc gần nhất",
            status: "elevated",
            summary_vi: "DASS-21 — mức severe.",
          },
        ],
        non_diagnostic_notice_vi: "Không phải chẩn đoán y khoa.",
      },
      activity_library: [],
      disclaimer_vi: "Không phải chẩn đoán y khoa.",
    });
  });

  it("keeps wellness-plan files free of fetch(), localStorage, hardcoded hex colors, and shadow-glow", () => {
    for (const rel of [
      "lib/wellnessApi.ts",
      "app/(protected)/wellness-plan/page.tsx",
    ]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("shadow-glow");
    }
  });

  it("renders transparent multi-signal reason, sources used, preferred categories, and /experts link", async () => {
    const { default: WellnessPlanPage } = await import(
      "../../app/(protected)/wellness-plan/page"
    );
    render(<WellnessPlanPage />);

    expect(
      await screen.findByText(/Tín hiệu tổng hợp điều chỉnh lộ trình/i)
    ).toBeTruthy();
    expect(
      screen.getByText(/Kết quả DASS-21 gần nhất ở ngưỡng cần quan tâm/i)
    ).toBeTruthy();
    expect(screen.getByText(/Cảm xúc 7 ngày/i)).toBeTruthy();
    expect(screen.getByText(/Sàng lọc gần nhất/i)).toBeTruthy();
    expect(screen.getByText(/breathing/i)).toBeTruthy();

    const expertLink = screen.getByRole("link", { name: /Kết nối chuyên gia/i });
    expect(expertLink.getAttribute("href")).toContain("/experts?");
  });
});
