// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const adminMocks = vi.hoisted(() => ({
  ADMIN_PAGE_SIZE: 20,
  formatPercent: vi.fn((r: number | null) =>
    r === null ? "—" : `${Math.round(r * 100)}%`
  ),
  getAdminStats: vi.fn(),
  getAdminQualityStats: vi.fn(),
  getAdminTraffic: vi.fn(),
  getAdminRetention: vi.fn(),
  validateTrafficDateRange: vi.fn(() => true),
}));

vi.mock("@/lib/adminApi", () => adminMocks);

describe("Đợt 4 UI: Admin Operational Quality KPIs", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    adminMocks.getAdminStats.mockResolvedValue({
      total_users: 42,
      active_users_30d: 18,
      checkins_30d: 95,
      community_posts: 12,
      open_reports: 1,
      professionals_by_status: {},
      reports_by_reason: {},
    });
    adminMocks.getAdminQualityStats.mockResolvedValue({
      experts_approved: 3,
      experts_rejected: 1,
      experts_reviewed_total: 4,
      expert_approval_rate: 0.75,
      expert_rejection_rate: 0.25,
      appeals_decided_total: 2,
      avg_appeal_resolution_hours: 4.5,
      reports_total: 5,
      reports_resolved_total: 4,
      reports_resolved_within_24h: 4,
      reports_resolved_within_24h_rate: 1.0,
      appointments_completed: 8,
      appointments_cancelled: 2,
      appointment_completion_rate: 0.8,
    });
    adminMocks.getAdminTraffic.mockResolvedValue([]);
    adminMocks.getAdminRetention.mockResolvedValue({
      consented_n: 20,
      overall: { total_users: 42, consented_n: 20, d1_rate: 0.5, d7_rate: 0.3, d30_rate: 0.2 },
      cohorts: [],
    });
  });

  it("keeps AdminOverviewSection free of fetch(), localStorage, hardcoded hex colors, and shadow-glow", () => {
    const content = fs.readFileSync(
      path.join(srcRoot, "components/admin/AdminOverviewSection.tsx"),
      "utf-8"
    );
    expect(content).not.toContain("fetch(");
    expect(content).not.toContain("localStorage");
    expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
    expect(content).not.toContain("shadow-glow");
  });

  it("renders operational quality KPIs inside AdminOverviewSection", async () => {
    const { AdminOverviewSection } = await import(
      "../../components/admin/AdminOverviewSection"
    );
    render(<AdminOverviewSection />);

    expect(await screen.findByText(/Chỉ số Chất lượng Vận hành/i)).toBeTruthy();
    expect(screen.getByText("75%")).toBeTruthy();
    expect(screen.getByText(/4\.5 giờ/i)).toBeTruthy();
    expect(screen.getByText("100%")).toBeTruthy();
    expect(screen.getByText("80%")).toBeTruthy();
  });
});
