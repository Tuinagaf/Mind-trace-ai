// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const remindersMocks = vi.hoisted(() => ({
  getUpcomingReminders: vi.fn(),
  formatCountdownVi: vi.fn((m: number) => `Còn khoảng ${m} phút`),
}));

vi.mock("@/lib/remindersApi", () => remindersMocks);

describe("Đợt 3 UI: Upcoming Appointment Reminder Banner", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    remindersMocks.getUpcomingReminders.mockResolvedValue({
      reminders: [
        {
          appointment_id: "apt-rem-1",
          scheduled_at: "2026-12-02T08:00:00Z",
          scheduled_time: "02/12/2026 15:00",
          format: "online",
          location_text: "https://meet.example.com/room",
          peer_title: "ThS. Lê Thanh Hà",
          role: "user",
          window: "1h",
          minutes_until: 35,
        },
      ],
      generated_count: 1,
    });
  });

  it("keeps reminder files free of fetch(), localStorage, hardcoded hex colors, and shadow-glow", () => {
    for (const rel of [
      "lib/remindersApi.ts",
      "components/appointments/UpcomingReminderBanner.tsx",
    ]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("shadow-glow");
    }
  });

  it("renders 1h upcoming reminder banner with countdown and /consultation-chat link", async () => {
    const { UpcomingReminderBanner } = await import(
      "../../components/appointments/UpcomingReminderBanner"
    );
    render(<UpcomingReminderBanner />);

    expect(
      await screen.findByText(/Lịch hẹn sắp diễn ra trong vòng 1 giờ tới/i)
    ).toBeTruthy();
    expect(screen.getByText(/ThS\. Lê Thanh Hà/i)).toBeTruthy();
    expect(screen.getByText(/Còn khoảng 35 phút/i)).toBeTruthy();
    const chatLink = screen.getByRole("link", { name: /Mở phòng nhắn tin 1-1/i });
    expect(chatLink.getAttribute("href")).toBe("/consultation-chat");
  });
});
