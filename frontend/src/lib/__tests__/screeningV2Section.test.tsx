// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const mockRegistry = {
  disclaimer_vi: "Kết quả chỉ có giá trị tham khảo và sàng lọc, không phải chẩn đoán y khoa.",
  scales: {
    "PHQ-4": {
      code: "PHQ-4",
      tier: 1,
      recall_period: "2 tuần qua",
      title: "Sàng lọc nhanh Tầng 1 — PHQ-4",
      description: "4 câu sàng lọc nhanh PHQ-2 và GAD-2.",
      disclaimer: "Không phải chẩn đoán y khoa.",
      estimated_minutes: 1,
      options: [
        { value: 0, label: "Không bao giờ" },
        { value: 1, label: "Vài ngày" },
        { value: 2, label: "Hơn một nửa số ngày" },
        { value: 3, label: "Gần như mỗi ngày" },
      ],
      questions: [
        { id: "PHQ2_1", subscale: "PHQ-2", order: 1, maps_to: "phq9_1", text: "Câu PHQ2 số 1" },
        { id: "PHQ2_2", subscale: "PHQ-2", order: 2, maps_to: "phq9_2", text: "Câu PHQ2 số 2" },
        { id: "GAD2_1", subscale: "GAD-2", order: 3, maps_to: "gad7_1", text: "Câu GAD2 số 1" },
        { id: "GAD2_2", subscale: "GAD-2", order: 4, maps_to: "gad7_2", text: "Câu GAD2 số 2" },
      ],
      safety_item: {
        id: "SAFETY_1",
        included_in_total_score: false,
        text: "Câu hỏi an toàn tách riêng",
      },
    },
    "DASS-21-STRESS": {
      code: "DASS-21-STRESS",
      tier: 2,
      recall_period: "1 tuần qua",
      title: "Thang đo Căng thẳng — DASS-21 Stress",
      description: "7 câu đánh giá căng thẳng.",
      disclaimer: "Không phải chẩn đoán y khoa.",
      estimated_minutes: 2,
      options: [
        { value: 0, label: "Không đúng chút nào" },
        { value: 1, label: "Đúng phần nào" },
        { value: 2, label: "Đúng phần nhiều" },
        { value: 3, label: "Hoàn toàn đúng" },
      ],
      questions: [
        { id: "DASS_01", order: 1, text: "DASS 01" },
        { id: "DASS_06", order: 2, text: "DASS 06" },
        { id: "DASS_08", order: 3, text: "DASS 08" },
        { id: "DASS_11", order: 4, text: "DASS 11" },
        { id: "DASS_12", order: 5, text: "DASS 12" },
        { id: "DASS_14", order: 6, text: "DASS 14" },
        { id: "DASS_18", order: 7, text: "DASS 18" },
      ],
    },
  },
};

const apiMocks = vi.hoisted(() => ({
  getScreeningV2Registry: vi.fn(),
  submitQuickScreening: vi.fn(),
  submitDass21Stress: vi.fn(),
}));

vi.mock("@/lib/screeningV2Api", () => apiMocks);

describe("Screening V2 UI (PHQ-4 Quick Screening & DASS-21 Stress)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.getScreeningV2Registry.mockResolvedValue(mockRegistry);
    apiMocks.submitQuickScreening.mockResolvedValue({
      id: "res-phq4",
      questionnaire_code: "PHQ-4",
      score: 5,
      max_score: 12,
      phq2_score: 4,
      gad2_score: 1,
      severity_level: "mild",
      severity_label_vi: "Nhẹ",
      interpretation_vi: "Điểm sàng lọc nhanh PHQ-4 là 5/12.",
      recommendations_vi: ["Tiếp tục PHQ-9 để đánh giá kỹ hơn."],
      recommended_tier2: ["PHQ-9"],
      reusable_answers: { phq9_1: 2, phq9_2: 2, gad7_1: 1, gad7_2: 0 },
      is_crisis_signal: false,
      disclaimer_vi: mockRegistry.disclaimer_vi,
      created_at: "2026-12-01T10:00:00Z",
    });
    apiMocks.submitDass21Stress.mockResolvedValue({
      id: "res-dass",
      questionnaire_code: "DASS-21-STRESS",
      raw_score: 10,
      score: 20,
      max_score: 42,
      severity_level: "moderate",
      severity_label_vi: "Trung bình",
      interpretation_vi: "Điểm căng thẳng DASS-21 Stress chuẩn hóa là 20/42.",
      recommendations_vi: ["Sắp xếp lại lịch nghỉ ngơi."],
      is_crisis_signal: false,
      disclaimer_vi: mockRegistry.disclaimer_vi,
      created_at: "2026-12-01T10:00:00Z",
    });
  });

  it("completes PHQ-4 quick screening and triggers Tier-2 reuse callback", async () => {
    const onStartTier2 = vi.fn();
    const { ScreeningV2Section } = await import("@/components/screening/ScreeningV2Section");
    render(<ScreeningV2Section onStartTier2={onStartTier2} />);

    await waitFor(() => {
      expect(screen.getByText(/Sàng lọc nhanh Tầng 1 — PHQ-4/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Bắt đầu PHQ-4/i }));

    // Answer 4 PHQ-4 questions + 1 safety question
    for (let i = 0; i < 4; i++) {
      fireEvent.click(screen.getByRole("button", { name: /Vài ngày/i }));
      fireEvent.click(screen.getByRole("button", { name: /Tiếp theo/i }));
    }
    fireEvent.click(screen.getByRole("button", { name: /Không bao giờ/i }));
    fireEvent.click(screen.getByRole("button", { name: /Xem kết quả/i }));

    await waitFor(() => {
      expect(apiMocks.submitQuickScreening).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/5 \/ 12/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Tiếp tục PHQ-9/i }));
    expect(onStartTier2).toHaveBeenCalledWith("PHQ-9", {
      phq9_1: 2,
      phq9_2: 2,
      gad7_1: 1,
      gad7_2: 0,
    });
  });

  it("completes DASS-21 Stress subscale and renders normalized 0-42 score", async () => {
    const { ScreeningV2Section } = await import("@/components/screening/ScreeningV2Section");
    render(<ScreeningV2Section />);

    await waitFor(() => {
      expect(screen.getByText(/DASS-21 Stress/i)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Bắt đầu DASS-21 Stress/i }));

    for (let i = 0; i < 7; i++) {
      fireEvent.click(screen.getByRole("button", { name: /Đúng phần nào/i }));
      fireEvent.click(
        screen.getByRole("button", { name: i === 6 ? /Xem kết quả/i : /Tiếp theo/i })
      );
    }

    await waitFor(() => {
      expect(apiMocks.submitDass21Stress).toHaveBeenCalledTimes(1);
      expect(screen.getByText(/20 \/ 42/)).toBeTruthy();
    });
  });

  it("enforces Calm Wellness semantic tokens, zero fetch/localStorage, and integrates into screening/page.tsx", () => {
    for (const rel of [
      "lib/screeningV2Api.ts",
      "components/screening/ScreeningV2Section.tsx",
      "app/(protected)/screening/page.tsx",
    ]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border|placeholder|from|to|via|accent|ring)-\[#/);
      expect(content).not.toMatch(/shadow-\[0_0_|shadow-glow/);
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
    }

    const pageSrc = fs.readFileSync(path.join(srcRoot, "app/(protected)/screening/page.tsx"), "utf-8");
    expect(pageSrc).toContain("ScreeningV2Section");
  });
});
