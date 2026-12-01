// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const mockRooms = [
  {
    room_id: "apt-1",
    appointment_id: "apt-1",
    peer_role: "professional" as const,
    peer_display_name: "ThS. Tâm lý lâm sàng",
    peer_is_verified: true,
    scheduled_time: "2099-05-01 09:00",
    appointment_status: "accepted",
    format: "online",
    can_send: true,
    message_count: 1,
    last_message: "Chào bạn, hẹn gặp ở buổi tư vấn.",
    last_message_at: "2026-12-01T10:00:00Z",
  },
];

const mockMessages = [
  {
    id: "m-1",
    appointment_id: "apt-1",
    sender_role: "professional" as const,
    sender_display_name: "ThS. Tâm lý lâm sàng",
    content: "Chào bạn, hẹn gặp ở buổi tư vấn.",
    created_at: "2026-12-01T10:00:00Z",
  },
];

const apiMocks = vi.hoisted(() => ({
  listConsultationRooms: vi.fn(),
  listConsultationMessages: vi.fn(),
  sendConsultationMessage: vi.fn(),
}));

vi.mock("@/lib/consultationChatApi", () => apiMocks);

describe("Frontend /consultation-chat 1-on-1 page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    apiMocks.listConsultationRooms.mockResolvedValue(mockRooms);
    apiMocks.listConsultationMessages.mockResolvedValue(mockMessages);
    apiMocks.sendConsultationMessage.mockResolvedValue({
      id: "m-2",
      appointment_id: "apt-1",
      sender_role: "user",
      sender_display_name: "Người dùng",
      content: "Xin chào chuyên gia",
      created_at: "2026-12-01T10:05:00Z",
    });
  });

  it("loads rooms, selects active room, displays decrypted messages, and sends a new message", async () => {
    const { default: ConsultationChatPage } = await import(
      "@/app/(protected)/consultation-chat/page"
    );
    render(<ConsultationChatPage />);

    await waitFor(() => {
      expect(screen.getAllByText("ThS. Tâm lý lâm sàng").length).toBeGreaterThanOrEqual(1);
      expect(screen.getAllByText("Chào bạn, hẹn gặp ở buổi tư vấn.").length).toBeGreaterThanOrEqual(1);
    });

    const input = screen.getByPlaceholderText(/Nhập tin nhắn/i);
    fireEvent.change(input, { target: { value: "Xin chào chuyên gia" } });
    fireEvent.click(screen.getByRole("button", { name: /Gửi/i }));

    await waitFor(() => {
      expect(apiMocks.sendConsultationMessage).toHaveBeenCalledWith("apt-1", "Xin chào chuyên gia");
      expect(screen.getAllByText("Xin chào chuyên gia").length).toBeGreaterThanOrEqual(2);
    });
  });

  it("renders EmptyState when user has no consultation rooms", async () => {
    apiMocks.listConsultationRooms.mockResolvedValue([]);
    const { default: ConsultationChatPage } = await import(
      "@/app/(protected)/consultation-chat/page"
    );
    render(<ConsultationChatPage />);

    await waitFor(() => {
      expect(screen.getByText(/Chưa có cuộc trò chuyện nào/i)).toBeTruthy();
    });
  });

  it("enforces Calm Wellness semantic tokens, zero fetch/localStorage, and wires /consultation-chat in MENU_ITEMS", () => {
    for (const rel of [
      "lib/consultationChatApi.ts",
      "app/(protected)/consultation-chat/page.tsx",
    ]) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toMatch(/(?:bg|text|border|placeholder|from|to|via|accent|ring)-\[#/);
      expect(content).not.toMatch(/shadow-\[0_0_|shadow-glow/);
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
    }

    const menuItems = fs.readFileSync(path.join(srcRoot, "components/layout/menuItems.ts"), "utf-8");
    const navbar = fs.readFileSync(path.join(srcRoot, "components/layout/Navbar.tsx"), "utf-8");
    expect(menuItems).toContain('"/consultation-chat"');
    expect(navbar).toContain('"/consultation-chat"');
  });
});
