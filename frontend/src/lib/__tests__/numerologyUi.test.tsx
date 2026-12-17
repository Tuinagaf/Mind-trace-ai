// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { calculateNumerologyProfile, calculateVipNumerology } from "../numerology";
import NumerologyPage from "@/app/(protected)/numerology/page";
import { COPY_VI } from "../../../../shared/copy/vi";
import { apiClient } from "@/lib/apiClient";

vi.mock("@/lib/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
  },
}));

describe("Numerology calculation, upgraded UI, and VIP report", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.get).mockResolvedValue({ is_vip: false });
  });

  afterEach(() => {
    cleanup();
  });

  it("computes Life Path steps, 4 core numbers, and Birth Chart 1-9 accurately", () => {
    const res = calculateNumerologyProfile("LÊ NHẬT THUẬN", "2005-09-20");

    expect(res.lifePathNumber).toBe(9);
    expect(res.isMasterLifePath).toBe(false);
    expect(res.digitSumExpression).toBe("2 + 0 + 0 + 5 + 0 + 9 + 2 + 0 = 18");
    expect(res.reductionSteps).toEqual([{ expression: "1 + 8 = 9", result: 9 }]);
    expect(res.destinyNumber).toBe(7);
    expect(res.soulUrgeNumber).toBe(1);
    expect(res.personalityNumber).toBe(33);
    expect(res.presentDigits).toEqual([2, 5, 9]);
    expect(res.missingDigits).toEqual([1, 3, 4, 6, 7, 8]);

    const cell2 = res.birthChartCells.find((c) => c.digit === 2);
    expect(cell2?.display).toBe("22");
  });

  it("preserves Master Number 11 during Life Path reduction", () => {
    const res = calculateNumerologyProfile("Nguyễn An", "1992-07-01");
    expect(res.initialTotal).toBe(29);
    expect(res.lifePathNumber).toBe(11);
    expect(res.isMasterLifePath).toBe(true);
  });

  it("computes VIP Birthday Number and Personal Year accurately", () => {
    const vip = calculateVipNumerology("2005-09-20", 2026);
    expect(vip.birthdayNumber).toBe(2);
    expect(vip.birthdayFormula).toBe("2 + 0 = 2");
    expect(vip.personalYearNumber).toBe(3);
  });

  it("renders upgraded Numerology result card, 5 switchable tabs, and locked VIP section for free users", async () => {
    render(<NumerologyPage />);

    fireEvent.change(screen.getByLabelText(COPY_VI.numerology.s45), {
      target: { value: "Lê Nhật Thuận" },
    });
    fireEvent.change(screen.getByLabelText(COPY_VI.numerology.s47), {
      target: { value: "2005-09-20" },
    });
    fireEvent.click(screen.getByRole("button", { name: COPY_VI.numerology.s48 }));

    expect(screen.getByText(COPY_VI.numerology.stepsTitle)).toBeTruthy();
    expect(screen.getByText(COPY_VI.numerology.birthChart.title)).toBeTruthy();
    expect(screen.getByText("22")).toBeTruthy();
    expect(screen.getByText("33")).toBeTruthy();
    expect(screen.getByText(COPY_VI.numerology.profiles[9].personalityTab.heading)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: COPY_VI.numerology.tabs.career }));
    expect(screen.getByText(COPY_VI.numerology.profiles[9].careerTab.heading)).toBeTruthy();

    fireEvent.click(screen.getByRole("tab", { name: COPY_VI.numerology.tabs.nameNumbers }));
    expect(screen.getByText(COPY_VI.numerology.tabFieldLabels.nameTabHeading)).toBeTruthy();

    // Privacy compliance (RULE.md 2.5)
    expect(screen.getByText(COPY_VI.numerology.privacyFooterNote)).toBeTruthy();

    // Locked VIP section
    expect(screen.getByText(COPY_VI.numerology.vip.birthdayLockedDesc)).toBeTruthy();
    const vipLinks = screen.getAllByRole("link", { name: COPY_VI.numerology.vip.upgradeBtn });
    expect(vipLinks.length).toBeGreaterThanOrEqual(2);
    expect(vipLinks[0].getAttribute("href")).toBe("/vip");
  });

  it("unlocks VIP Birthday Number, Personal Year, and Synthesis when user has active VIP", async () => {
    vi.mocked(apiClient.get).mockResolvedValue({ is_vip: true });
    render(<NumerologyPage />);

    await waitFor(() => {
      expect(screen.getByText(COPY_VI.numerology.vip.activeBadge)).toBeTruthy();
    });

    fireEvent.change(screen.getByLabelText(COPY_VI.numerology.s47), {
      target: { value: "2005-09-20" },
    });
    fireEvent.click(screen.getByRole("button", { name: COPY_VI.numerology.s48 }));

    expect(screen.getByText(/2 \+ 0 = 2/)).toBeTruthy();
    expect(
      screen.getByText(COPY_VI.numerology.vip.personalYearMeanings[3])
    ).toBeTruthy();
  });
});
