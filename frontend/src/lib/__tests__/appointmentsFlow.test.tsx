// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockPush = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

vi.mock("@/lib/apiClient", async () => {
  const actual = await vi.importActual<typeof import("@/lib/apiClient")>("@/lib/apiClient");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => mockGet(...args),
      post: (...args: unknown[]) => mockPost(...args),
      patch: (...args: unknown[]) => mockPatch(...args),
    },
  };
});

import ExpertsPage from "@/app/(protected)/experts/page";
import AppointmentsPage from "@/app/(protected)/appointments/page";
import ProfessionalPortalPage from "@/app/(protected)/professional/page";

const SRC_ROOT = path.resolve(__dirname, "../..");

function makeConsecutiveSlots(count: number) {
  const base = Date.parse("2026-12-01T09:00:00Z");
  return Array.from({ length: count }, (_, idx) => ({
    id: `slot-${idx + 1}`,
    professional_id: "pro-1",
    starts_at: new Date(base + idx * 30 * 60 * 1000).toISOString(),
    duration_minutes: 30,
    status: "open",
  }));
}

describe("Appointments & Expert Search Flow", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("has zero direct fetch(, zero localStorage, zero hardcoded hex classes, and no demo banner text", () => {
    const files = [
      path.join(SRC_ROOT, "app/(protected)/experts/page.tsx"),
      path.join(SRC_ROOT, "app/(protected)/appointments/page.tsx"),
      path.join(SRC_ROOT, "app/(protected)/professional/page.tsx"),
      path.join(SRC_ROOT, "lib/appointmentsApi.ts"),
      path.join(SRC_ROOT, "components/appointments/AppointmentMessagesPanel.tsx"),
      path.join(SRC_ROOT, "components/professional/ExpertScheduleSection.tsx"),
    ];
    for (const full of files) {
      expect(fs.existsSync(full), `Missing file: ${full}`).toBe(true);
      const src = fs.readFileSync(full, "utf8");
      expect(src, `${path.basename(full)} must not call fetch(`).not.toMatch(/\bfetch\s*\(/);
      expect(src, `${path.basename(full)} must not use localStorage`).not.toContain("localStorage");
      expect(src, `${path.basename(full)} must not contain hardcoded hex classes`).not.toMatch(
        /(bg|text|border)-\[#/
      );
    }
  });

  it("loads experts via GET /api/v1/experts without demo banner and blocks selecting more than 8 slots on client", async () => {
    const nineSlots = makeConsecutiveSlots(9);
    mockGet.mockResolvedValueOnce([
      {
        id: "pro-1",
        title: "ThS. Tâm lý Lâm sàng",
        bio: "Hỗ trợ lo âu và căng thẳng",
        hourly_rate: "600000",
        hourly_rate_vnd: 600000,
        specializations: ["CBT", "Lo âu"],
        experience_years: 6,
        formats: ["online", "offline"],
        open_slots: nineSlots,
      },
    ]);

    render(<ExpertsPage />);

    expect(await screen.findByText("ThS. Tâm lý Lâm sàng")).toBeTruthy();
    expect(screen.queryByText(/dữ liệu thử nghiệm/i)).toBeNull();

    // Open booking for this expert
    const bookBtn = screen.getByRole("button", { name: /Chọn lịch|Đặt lịch/i });
    fireEvent.click(bookBtn);

    // Click first 8 slots -> allowed
    for (let i = 1; i <= 8; i++) {
      fireEvent.click(screen.getByTestId(`slot-btn-slot-${i}`));
    }
    // Click 9th slot -> blocked on client with Alert
    fireEvent.click(screen.getByTestId("slot-btn-slot-9"));

    expect(await screen.findByText(/Chỉ được chọn tối đa 8 slot/i)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("loads user appointments via GET /api/v1/appointments with confirm-share buttons and messages for accepted status", async () => {
    mockGet.mockResolvedValueOnce([
      {
        id: "apt-acc-1",
        professional_id: "pro-1",
        professional_title: "ThS. Tâm lý Lâm sàng",
        slot_id: "slot-1",
        scheduled_at: "2026-12-01T09:00:00Z",
        scheduled_time: "2026-12-01T09:00:00Z",
        format: "online",
        status: "accepted",
        notes: "Khó ngủ",
        price_total: "300000",
        location_text: null,
        decline_reason: null,
        proposed_alt_time: null,
        agreed_share: false,
        confirmed_at: "2026-11-30T10:00:00Z",
        created_at: "2026-11-29T10:00:00Z",
      },
    ]);

    render(<AppointmentsPage />);

    expect(await screen.findByText("ThS. Tâm lý Lâm sàng")).toBeTruthy();
    const agreeBtn = screen.getByRole("button", { name: /Đồng ý chia sẻ hồ sơ tóm tắt/i });
    const rejectBtn = screen.getByRole("button", { name: /Từ chối chia sẻ/i });
    expect(agreeBtn).toBeTruthy();
    expect(rejectBtn).toBeTruthy();

    mockPost.mockResolvedValueOnce({
      id: "apt-acc-1",
      status: "accepted",
      agreed_share: true,
    });
    mockGet.mockResolvedValueOnce([
      {
        id: "apt-acc-1",
        professional_id: "pro-1",
        professional_title: "ThS. Tâm lý Lâm sàng",
        slot_id: "slot-1",
        scheduled_at: "2026-12-01T09:00:00Z",
        scheduled_time: "2026-12-01T09:00:00Z",
        format: "online",
        status: "accepted",
        notes: "Khó ngủ",
        price_total: "300000",
        location_text: null,
        decline_reason: null,
        proposed_alt_time: null,
        agreed_share: true,
        confirmed_at: "2026-11-30T10:00:00Z",
        created_at: "2026-11-29T10:00:00Z",
      },
    ]);

    fireEvent.click(agreeBtn);
    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/api/v1/appointments/apt-acc-1/confirm-share", {
        agreed: true,
      });
    });
  });

  it("blocks offline accept without location_text and blocks decline without reason or proposed_alt_time on expert schedule", async () => {
    const twentyAppointments = Array.from({ length: 20 }, (_, idx) => ({
      id: `apt-pro-${idx + 1}`,
      user_id: `user-${idx + 1}`,
      slot_id: `slot-${idx + 1}`,
      scheduled_at: "2026-12-01T09:00:00Z",
      scheduled_time: "2026-12-01T09:00:00Z",
      format: idx === 0 ? "offline" : "online",
      status: "requested",
      notes: "Cần tư vấn",
      price_total: "300000",
      location_text: null,
      decline_reason: null,
      proposed_alt_time: null,
      agreed_share: false,
      confirmed_at: null,
      created_at: "2026-11-29T10:00:00Z",
    }));

    mockGet
      .mockResolvedValueOnce({
        professional_id: "pro-1",
        status: "approved",
        review_reason: null,
        submitted_at: "2026-11-20T10:00:00Z",
        cancelled_at: null,
        has_evidence: true,
        title: "TS. Tâm lý",
        bio: "Chuyên gia",
        hourly_rate: "600000",
        specializations: ["CBT"],
        specialization_text: "Tâm lý",
        education: "Tiến sĩ",
        experience_years: 8,
        workplace: "Phòng khám A",
        introduction: "Xin chào",
      })
      .mockResolvedValueOnce({
        id: "pro-1",
        full_name: "Nguyễn An",
        title: "TS. Tâm lý",
        bio: "Chuyên gia",
        hourly_rate: "600000",
        is_verified: true,
      })
      .mockResolvedValueOnce(twentyAppointments)
      .mockResolvedValueOnce([]);

    render(<ProfessionalPortalPage />);

    // Pagination "Tải thêm" button visible because 12 > 10 page size
    expect(await screen.findByRole("button", { name: /Tải thêm/i })).toBeTruthy();

    // Try accepting offline appointment #1 without location_text -> blocked on client
    fireEvent.click(screen.getByTestId("open-accept-apt-pro-1"));
    fireEvent.click(screen.getByTestId("submit-accept-apt-pro-1"));

    expect(await screen.findByText(/bắt buộc nhập địa điểm/i)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();

    // Try declining appointment #1 with neither reason nor proposed_alt_time -> blocked on client
    fireEvent.click(screen.getByTestId("open-decline-apt-pro-1"));
    fireEvent.click(screen.getByTestId("submit-decline-apt-pro-1"));

    expect(await screen.findByText(/lý do từ chối hoặc đề xuất thời gian/i)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("supports 45-min and 60-min consecutive slots and per-slot price_override_vnd in booking summary", async () => {
    const { areSlotsConsecutive, computeBookingSummary } = await import("@/lib/appointmentsApi");

    const slots45 = [
      {
        id: "s1",
        professional_id: "pro-1",
        starts_at: "2026-12-20T09:00:00Z",
        duration_minutes: 45,
        session_type: "CALL_PAID" as const,
        price_override_vnd: 100000,
        status: "open" as const,
      },
      {
        id: "s2",
        professional_id: "pro-1",
        starts_at: "2026-12-20T09:45:00Z",
        duration_minutes: 45,
        session_type: "CALL_PAID" as const,
        price_override_vnd: null,
        status: "open" as const,
      },
    ];
    expect(areSlotsConsecutive(slots45)).toBe(true);
    const sum = computeBookingSummary(slots45, 600000);
    expect(sum?.durationMinutes).toBe(90);
    expect(sum?.totalVnd).toBe(550000); // 100k override + 450k standard

    const nonConsecutive = [
      slots45[0],
      { ...slots45[1], starts_at: "2026-12-20T10:00:00Z" },
    ];
    expect(areSlotsConsecutive(nonConsecutive)).toBe(false);
  });
});
