// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const mockOverview = {
  plan: {
    id: "plan-1",
    status: "active",
    current_version: 1,
    needs_profile: {
      focus_areas: ["calm_mind", "daily_rhythm"],
      daily_time_minutes: 10,
      preferred_pace: "gentle",
      personal_note: "",
    },
    baseline_plan: { summary_vi: "Lộ trình nhẹ nhàng hằng ngày." },
    weekly_goals: [{ id: "wk1", focus_area: "calm_mind", title: "Thở chậm 3 phút mỗi ngày", pace: "gentle" }],
    monthly_goals: [{ id: "mo1", focus_area: "calm_mind", title: "Nhận diện sớm tín hiệu căng thẳng", pace: "gentle" }],
    updated_at: "2026-12-01T10:00:00Z",
  },
  daily_plan: {
    id: "daily-1",
    local_day: "2026-12-01",
    status: "active",
    mood_score: 3,
    mood_label: "Bình thường",
    energy_level: 3,
    available_minutes: 10,
    activities: [
      {
        id: "box_breathing_3m",
        title: "Thở hộp 4-4-4-4",
        category: "breathing",
        duration_minutes: 3,
        effort_level: "low",
        description_vi: "Hít vào 4 giây, giữ 4 giây, thở ra 4 giây, nghỉ 4 giây.",
        status: "pending",
      },
    ],
    updated_at: "2026-12-01T10:00:00Z",
  },
  pending_adjustments: [
    {
      id: "adj-1",
      proposal_type: "daily_adapt",
      status: "pending",
      local_day: "2026-12-01",
      reason_vi: "Năng lượng hôm nay hơi thấp, gợi ý giảm thời lượng hoạt động.",
      reflection_prompt_vi: "Điều nhỏ nào giúp bạn thấy dễ chịu hơn lúc này?",
      proposed_payload: { activities: [] },
      ai_generated: false,
      confirmed_at: null,
      created_at: "2026-12-01T10:00:00Z",
    },
  ],
  weekly_review: { period_days: 7, checkins_count: 3, completed_activities: 4, summary_vi: "Tuần qua bạn đã duy trì nhịp nhẹ nhàng." },
  monthly_review: { period_days: 30, checkins_count: 10, completed_activities: 12, summary_vi: "Tháng qua bạn giữ được sự đều đặn." },
  safety: {
    level: "normal",
    is_crisis: false,
    encourage_professional: false,
    detected_flags: [],
    message_vi: "",
    emergency_contacts: null,
    disclaimer_vi: "Lộ trình tự chăm sóc này chỉ mang tính hỗ trợ, không phải chẩn đoán y khoa.",
  },
  activity_library: [
    {
      id: "warm_water_pause",
      title: "Uống một ngụm nước ấm",
      category: "rest",
      duration_minutes: 3,
      effort_level: "low",
      description_vi: "Dừng lại 3 phút uống nước ấm và thả lỏng vai.",
    },
  ],
  disclaimer_vi: "Lộ trình tự chăm sóc này chỉ mang tính hỗ trợ, không phải chẩn đoán y khoa.",
};

const apiMocks = vi.hoisted(() => ({
  getWellnessPlan: vi.fn(),
  getWellnessLibrary: vi.fn(),
  upsertWellnessBaseline: vi.fn(),
  submitWellnessDailyCheckin: vi.fn(),
  resolveWellnessAdjustment: vi.fn(),
  recordWellnessActivityFeedback: vi.fn(),
  activateLowEnergyMode: vi.fn(),
  pauseWellnessPlan: vi.fn(),
  resumeWellnessPlan: vi.fn(),
  getWeeklyReview: vi.fn(),
  proposeWeeklyReview: vi.fn(),
  getMonthlyReview: vi.fn(),
  proposeMonthlyReview: vi.fn(),
  listWellnessVersions: vi.fn(),
}));

vi.mock("@/lib/wellnessApi", () => apiMocks);

describe("Frontend /wellness-plan page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getWellnessPlan.mockResolvedValue(mockOverview);
    apiMocks.resolveWellnessAdjustment.mockResolvedValue({
      resolved_action: "apply",
      adjustment: { ...mockOverview.pending_adjustments[0], status: "applied" },
      overview: { ...mockOverview, pending_adjustments: [] },
    });
    apiMocks.recordWellnessActivityFeedback.mockResolvedValue({
      safety: mockOverview.safety,
      overview: mockOverview,
    });
    apiMocks.activateLowEnergyMode.mockResolvedValue({
      message_vi: "Đã chuyển sang chế độ cực nhẹ.",
      overview: { ...mockOverview, daily_plan: { ...mockOverview.daily_plan, status: "low_energy_rest" } },
    });
    apiMocks.pauseWellnessPlan.mockResolvedValue({
      status: "paused",
      message_vi: "Đã tạm nghỉ lộ trình.",
      overview: { ...mockOverview, plan: { ...mockOverview.plan, status: "paused" } },
    });
    apiMocks.listWellnessVersions.mockResolvedValue({
      items: [{ id: "v1", version_number: 1, change_source: "initial_baseline", summary_vi: "Khởi tạo mục tiêu nền ban đầu.", created_at: "2026-12-01T10:00:00Z" }],
    });
  });

  it("loads overview, resolves pending adjustment, records feedback, and activates low-energy mode", async () => {
    const { default: WellnessPlanPage } = await import("@/app/(protected)/wellness-plan/page");
    render(<WellnessPlanPage />);

    await waitFor(() => {
      expect(screen.getByText("Thở hộp 4-4-4-4")).toBeTruthy();
    });

    // Pending adjustment confirmation
    fireEvent.click(screen.getByRole("button", { name: /Áp dụng đề xuất/i }));
    await waitFor(() => {
      expect(apiMocks.resolveWellnessAdjustment).toHaveBeenCalledWith("adj-1", { action: "apply" });
    });

    // Activity feedback
    fireEvent.click(screen.getByRole("button", { name: /Hoàn thành/i }));
    await waitFor(() => {
      expect(apiMocks.recordWellnessActivityFeedback).toHaveBeenCalledWith(
        "box_breathing_3m",
        expect.objectContaining({ outcome: "completed" })
      );
    });

    // Low-energy rest mode
    fireEvent.click(screen.getByRole("button", { name: /Hôm nay mình không đủ sức/i }));
    await waitFor(() => {
      expect(apiMocks.activateLowEnergyMode).toHaveBeenCalledTimes(1);
    });
  });

  it("enforces Calm Wellness semantic tokens, zero fetch/localStorage, and wires /wellness-plan in MENU_ITEMS", () => {
    for (const rel of ["lib/wellnessApi.ts", "app/(protected)/wellness-plan/page.tsx"]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border|placeholder|from|to|via|accent|ring)-\[#/);
      expect(content).not.toMatch(/shadow-\[0_0_|shadow-glow/);
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
    }

    const menuItems = fs.readFileSync(path.join(srcRoot, "components/layout/menuItems.ts"), "utf-8");
    const navbar = fs.readFileSync(path.join(srcRoot, "components/layout/Navbar.tsx"), "utf-8");
    expect(menuItems).toContain('"/wellness-plan"');
    expect(navbar).toContain('"/wellness-plan"');
  });
});
