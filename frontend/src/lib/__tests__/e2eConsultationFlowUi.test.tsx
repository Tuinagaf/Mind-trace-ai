// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const appointmentsMocks = vi.hoisted(() => ({
  listMyAppointments: vi.fn(),
  cancelMyAppointment: vi.fn(),
  confirmAppointmentShare: vi.fn(),
  formatDateTimeVi: vi.fn((s: string) => s),
  formatVnd: vi.fn((v: string) => v),
  LIST_PAGE_SIZE: 20,
}));

const chatMocks = vi.hoisted(() => ({
  listConsultationRooms: vi.fn(),
  listConsultationMessages: vi.fn(),
  sendConsultationMessage: vi.fn(),
}));

vi.mock("@/lib/appointmentsApi", () => appointmentsMocks);
vi.mock("@/lib/consultationChatApi", () => chatMocks);

describe("Đợt 1 UI: Consultation Summary & Read-Only Completed Chat", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    appointmentsMocks.listMyAppointments.mockResolvedValue([
      {
        id: "apt-done-1",
        professional_id: "pro-1",
        professional_title: "ThS. Lê Thanh Hà",
        slot_id: "slot-1",
        scheduled_at: "2026-12-01T09:00:00Z",
        scheduled_time: "01/12/2026 09:00",
        format: "online",
        status: "completed",
        notes: "Kết quả DASS-21 mức cao",
        price_total: "500.000 VNĐ",
        location_text: "https://meet.example.com/room",
        decline_reason: null,
        proposed_alt_time: null,
        agreed_share: true,
        confirmed_at: "2026-11-30T10:00:00Z",
        summary_shareable: "Tập trung thực hành thở 4-7-8 và giảm áp lực buổi tối.",
        follow_up_plan: "Ghi nhật ký giấc ngủ 7 ngày.",
        created_at: "2026-11-30T09:00:00Z",
      },
    ]);

    chatMocks.listConsultationRooms.mockResolvedValue([
      {
        room_id: "apt-done-1",
        appointment_id: "apt-done-1",
        peer_role: "professional",
        peer_display_name: "ThS. Lê Thanh Hà",
        peer_is_verified: true,
        scheduled_time: "01/12/2026 09:00",
        appointment_status: "completed",
        format: "online",
        can_send: false,
        summary_shareable: "Tập trung thực hành thở 4-7-8 và giảm áp lực buổi tối.",
        follow_up_plan: "Ghi nhật ký giấc ngủ 7 ngày.",
        message_count: 1,
        last_message: "Cảm ơn em đã tham gia buổi tư vấn.",
        last_message_at: "2026-12-01T10:00:00Z",
      },
    ]);
    chatMocks.listConsultationMessages.mockResolvedValue([
      {
        id: "m-1",
        appointment_id: "apt-done-1",
        sender_role: "professional",
        sender_display_name: "ThS. Lê Thanh Hà",
        content: "Cảm ơn em đã tham gia buổi tư vấn.",
        created_at: "2026-12-01T10:00:00Z",
      },
    ]);
  });

  it("keeps modified Đợt 1 frontend files free of fetch(), localStorage, hardcoded hex colors, and shadow-glow", () => {
    const files = [
      "app/(protected)/appointments/page.tsx",
      "app/(protected)/consultation-chat/page.tsx",
      "app/(protected)/experts/page.tsx",
      "app/(protected)/professional/page.tsx",
      "components/screening/ScreeningV2Section.tsx",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("shadow-glow");
    }
  });

  it("renders expert consultation summary and follow-up plan on /appointments", async () => {
    const { default: AppointmentsPage } = await import(
      "../../app/(protected)/appointments/page"
    );
    render(<AppointmentsPage />);

    expect(
      await screen.findByText(/Tóm tắt buổi tư vấn từ chuyên gia/i)
    ).toBeTruthy();
    expect(
      screen.getByText(/Tập trung thực hành thở 4-7-8/i)
    ).toBeTruthy();
    expect(screen.getByText(/Ghi nhật ký giấc ngủ 7 ngày/i)).toBeTruthy();
  });

  it("renders read-only notice and consultation summary on completed /consultation-chat room", async () => {
    const { default: ConsultationChatPage } = await import(
      "../../app/(protected)/consultation-chat/page"
    );
    render(<ConsultationChatPage />);

    expect(
      await screen.findByText(/Tóm tắt buổi tư vấn từ chuyên gia/i)
    ).toBeTruthy();
    expect(
      screen.getByText(/Lịch hẹn này không còn ở trạng thái hoạt động/i)
    ).toBeTruthy();
    expect(screen.queryByPlaceholderText(/Nhập tin nhắn/i)).toBeNull();
  });
});
