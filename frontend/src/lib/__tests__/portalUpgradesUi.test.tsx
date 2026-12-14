// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

const mockListAdminUsers = vi.fn();
const mockGrantRole = vi.fn();
const mockRevokeRole = vi.fn();
const mockListSlots = vi.fn();
const mockCreateRecurring = vi.fn();
const mockUpdateSlotStatus = vi.fn();
const mockDeleteSlot = vi.fn();
const mockGetClientDetail = vi.fn();
const mockListClients = vi.fn();

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({
    user: { id: "admin-1", email: "demo.admin@mindtrace.app", fullName: "Admin", role: "ADMIN" },
    adminRoles: ["ops_admin"],
    expertApplicationStatus: null,
  }),
}));

vi.mock("@/lib/adminUsersApi", () => ({
  listAdminUsers: (...args: unknown[]) => mockListAdminUsers(...args),
  grantUserAdminRole: (...args: unknown[]) => mockGrantRole(...args),
  revokeUserAdminRole: (...args: unknown[]) => mockRevokeRole(...args),
}));

vi.mock("@/lib/expertPortalApi", () => ({
  listMyExpertSlots: (...args: unknown[]) => mockListSlots(...args),
  createSingleExpertSlots: vi.fn(),
  createRecurringExpertSlots: (...args: unknown[]) => mockCreateRecurring(...args),
  updateExpertSlotStatus: (...args: unknown[]) => mockUpdateSlotStatus(...args),
  updateExpertSlotType: vi.fn(),
  deleteExpertSlot: (...args: unknown[]) => mockDeleteSlot(...args),
  getEnrichedClientDetail: (...args: unknown[]) => mockGetClientDetail(...args),
}));

vi.mock("@/lib/appointmentsApi", () => ({
  listProfessionalClients: (...args: unknown[]) => mockListClients(...args),
  upsertAppointmentNotes: vi.fn().mockResolvedValue({}),
  cancelProfessionalAppointment: vi.fn().mockResolvedValue({ status: "cancelled" }),
}));

import { AdminRoleManagementSection } from "@/components/admin/AdminRoleManagementSection";
import { ExpertGoogleCalendarSection } from "@/components/professional/ExpertGoogleCalendarSection";
import { ExpertAvailabilitySection } from "@/components/professional/ExpertAvailabilitySection";
import { ExpertClientAnalyticsSection } from "@/components/professional/ExpertClientAnalyticsSection";

describe("Full Portal Upgrades UI (Admin RBAC, Expert Calendar, Availability, Client Analytics)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    cleanup();
  });

  it("renders AdminRoleManagementSection and grants role to another user while locking self ops_admin", async () => {
    mockListAdminUsers.mockResolvedValue({
      total: 2,
      items: [
        {
          id: "admin-1",
          full_name: "Quản trị Mind Trace",
          email_masked: "de***@mindtrace.app",
          base_role: "ADMIN",
          admin_roles: ["ops_admin"],
          is_verified: true,
          created_at: null,
        },
        {
          id: "user-2",
          full_name: "Nguyễn Minh An",
          email_masked: "an***@mindtrace.app",
          base_role: "USER",
          admin_roles: [],
          is_verified: true,
          created_at: null,
        },
      ],
    });
    mockGrantRole.mockResolvedValue({
      user_id: "user-2",
      admin_roles: ["moderator"],
    });

    render(<AdminRoleManagementSection />);

    expect(await screen.findByText("Nguyễn Minh An")).toBeTruthy();
    const modButtons = screen.getAllByRole("button", { name: /Kiểm duyệt cộng đồng/i });
    fireEvent.click(modButtons[1]);

    await waitFor(() => {
      expect(mockGrantRole).toHaveBeenCalledWith("user-2", "moderator");
    });
  });

  it("renders ExpertGoogleCalendarSection and opens inline event notes drawer on click", async () => {
    const todayIso = new Date().toISOString();
    render(
      <ExpertGoogleCalendarSection
        appointments={[
          {
            id: "apt-1",
            user_id: "u-1",
            slot_id: null,
            scheduled_at: todayIso,
            scheduled_time: "10:00",
            format: "online",
            status: "accepted",
            notes: "Trao đổi giấc ngủ",
            price_total: "500000",
            location_text: "https://meet.example.com/1",
            decline_reason: null,
            proposed_alt_time: null,
            agreed_share: true,
            confirmed_at: todayIso,
            created_at: todayIso,
            client_name: "Nguyễn Minh An",
            summary_shareable: "Tóm tắt cũ",
            private_notes: "Ghi chú riêng tư",
            follow_up_plan: "Theo dõi 1 tuần",
          },
        ]}
        slots={[]}
        onSlotsChanged={vi.fn()}
        onAppointmentUpdated={vi.fn()}
      />
    );

    const eventBtn = screen.getByText("Nguyễn Minh An");
    fireEvent.click(eventBtn);

    expect(await screen.findByTestId("calendar-event-detail")).toBeTruthy();
    expect(screen.getByDisplayValue("Ghi chú riêng tư")).toBeTruthy();
  });

  it("renders ExpertAvailabilitySection and creates recurring weekly schedule", async () => {
    mockListSlots.mockResolvedValue([]);
    mockCreateRecurring.mockResolvedValue([{ id: "s1" }, { id: "s2" }]);

    render(<ExpertAvailabilitySection />);

    const applyBtn = await screen.findByRole("button", { name: /Áp dụng lịch cố định/i });
    fireEvent.click(applyBtn);

    await waitFor(() => {
      expect(mockCreateRecurring).toHaveBeenCalledTimes(1);
    });
  });

  it("renders ExpertClientAnalyticsSection with mood chart and 4 client KPIs", async () => {
    mockListClients.mockResolvedValue([
      { user_id: "u-1", display_name: "Nguyễn Minh An", completed_sessions: 2 },
    ]);
    mockGetClientDetail.mockResolvedValue({
      display_name: "Nguyễn Minh An",
      joined_at: "2026-11-01T00:00:00Z",
      completed_sessions: 2,
      wellness_metrics: {
        avg_mood_7d: 3.4,
        avg_energy_7d: 3.0,
        avg_stress_7d: 2.5,
        completed_activities: 5,
        skipped_activities: 1,
        completion_rate_pct: 83.3,
      },
      daily_moods: [{ day: "2026-12-03", score: 3.4, label: 3, topics: ["Giấc ngủ"] }],
      recent_checkins: [],
      shared_screenings: [
        {
          id: "sc-1",
          questionnaire_code: "DASS-21",
          score: 26,
          max_score: 63,
          severity_level: "moderate",
          interpretation: "Căng thẳng mức trung bình",
          is_crisis_signal: false,
          created_at: "2026-12-03T00:00:00Z",
        },
      ],
      shared_ai_insights: [],
      appointments: [],
    });

    render(<ExpertClientAnalyticsSection />);

    expect(await screen.findByText("3.4/5")).toBeTruthy();
    expect(screen.getByText("83.3%")).toBeTruthy();
    expect(screen.getByText("DASS-21")).toBeTruthy();
  });

  it("preserves Calm Wellness UI hygiene across all new Admin and Expert components", () => {
    const files = [
      path.resolve(__dirname, "../../components/admin/AdminRoleManagementSection.tsx"),
      path.resolve(__dirname, "../../components/admin/AdminSubpageLayout.tsx"),
      path.resolve(__dirname, "../../components/professional/ExpertGoogleCalendarSection.tsx"),
      path.resolve(__dirname, "../../components/professional/ExpertAvailabilitySection.tsx"),
      path.resolve(__dirname, "../../components/professional/ExpertClientAnalyticsSection.tsx"),
      path.resolve(__dirname, "../../components/layout/NotificationBell.tsx"),
    ];
    for (const filePath of files) {
      const src = fs.readFileSync(filePath, "utf-8");
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("localStorage");
      expect(src).not.toContain("shadow-glow");
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
