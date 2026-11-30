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
import { AdminAppealsSection } from "@/components/admin/AdminAppealsSection";

const SRC_ROOT = path.resolve(__dirname, "../..");

function makeExperts(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      id: `exp-${n}`,
      title: `Chuyên gia ${n}`,
      bio: `Kinh nghiệm ${n}`,
      hourly_rate: "500000",
      hourly_rate_vnd: 500000,
      specializations: ["CBT"],
      experience_years: 5,
      formats: ["online"],
      open_slots: [],
    };
  });
}

function makeUserAppointments(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      id: `uapt-${n}`,
      professional_id: `pro-${n}`,
      professional_title: `Chuyên gia lịch ${n}`,
      slot_id: `slot-${n}`,
      scheduled_at: "2026-12-01T09:00:00Z",
      scheduled_time: "2026-12-01T09:00:00Z",
      format: "online",
      status: "requested",
      notes: null,
      price_total: "300000",
      location_text: null,
      decline_reason: null,
      proposed_alt_time: null,
      agreed_share: false,
      confirmed_at: null,
      created_at: "2026-11-30T09:00:00Z",
    };
  });
}

function makeProAppointments(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      id: `papt-${n}`,
      user_id: `user-${n}`,
      slot_id: `slot-${n}`,
      scheduled_at: "2026-12-01T09:00:00Z",
      scheduled_time: "2026-12-01T09:00:00Z",
      format: "online",
      status: "requested",
      notes: `Lý do lịch ${n}`,
      price_total: "300000",
      location_text: null,
      decline_reason: null,
      proposed_alt_time: null,
      agreed_share: false,
      confirmed_at: null,
      created_at: "2026-11-30T09:00:00Z",
    };
  });
}

function makeProClients(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      user_id: `client-u-${n}`,
      scope: "mood_summary",
      granted_at: "2026-11-30T09:00:00Z",
    };
  });
}

function makeAppeals(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      expert_id: `appeal-exp-${n}`,
      appeal_status: "open",
      appeal_deadline: "2026-12-07T09:00:00Z",
      appeal_text: `Nội dung kháng cáo ${n}`,
      submitted_at: "2026-11-30T09:00:00Z",
    };
  });
}

describe("Server-side offset pagination (limit=20) for 5 list endpoints", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();
    mockPush.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("has zero direct fetch(, zero localStorage, and zero hardcoded hex classes", () => {
    const files = [
      path.join(SRC_ROOT, "app/(protected)/experts/page.tsx"),
      path.join(SRC_ROOT, "app/(protected)/appointments/page.tsx"),
      path.join(SRC_ROOT, "app/(protected)/professional/page.tsx"),
      path.join(SRC_ROOT, "components/professional/ExpertScheduleSection.tsx"),
      path.join(SRC_ROOT, "components/admin/AdminAppealsSection.tsx"),
      path.join(SRC_ROOT, "lib/appointmentsApi.ts"),
      path.join(SRC_ROOT, "lib/adminApi.ts"),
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

  it("1. paginates GET /api/v1/experts with limit=20&offset=N, appends, and hides Load More on last page", async () => {
    mockGet
      .mockResolvedValueOnce(makeExperts(1, 20))
      .mockResolvedValueOnce(makeExperts(21, 2));

    render(<ExpertsPage />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/experts\?.*limit=20.*offset=0|\/api\/v1\/experts\?.*offset=0.*limit=20/)
      );
    });
    expect(await screen.findByText("Chuyên gia 1")).toBeTruthy();

    const loadMoreBtn = screen.getByRole("button", { name: /Tải thêm/i });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/experts\?.*limit=20.*offset=20|\/api\/v1\/experts\?.*offset=20.*limit=20/)
      );
    });
    expect(await screen.findByText("Chuyên gia 21")).toBeTruthy();
    expect(screen.getByText("Chuyên gia 1")).toBeTruthy();

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Tải thêm/i })).toBeNull();
    });
  });

  it("2. paginates GET /api/v1/appointments with limit=20&offset=N, appends, and hides Load More on last page", async () => {
    mockGet
      .mockResolvedValueOnce(makeUserAppointments(1, 20))
      .mockResolvedValueOnce(makeUserAppointments(21, 2));

    render(<AppointmentsPage />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/appointments\?.*limit=20.*offset=0|\/api\/v1\/appointments\?.*offset=0.*limit=20/)
      );
    });
    expect(await screen.findByText("Chuyên gia lịch 1")).toBeTruthy();

    const loadMoreBtn = screen.getByRole("button", { name: /Tải thêm/i });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/appointments\?.*limit=20.*offset=20|\/api\/v1\/appointments\?.*offset=20.*limit=20/)
      );
    });
    expect(await screen.findByText("Chuyên gia lịch 21")).toBeTruthy();
    expect(screen.getByText("Chuyên gia lịch 1")).toBeTruthy();

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Tải thêm/i })).toBeNull();
    });
  });

  it("3 & 4. paginates GET /api/v1/professionals/me/appointments and /me/clients with limit=20&offset=N", async () => {
    mockGet.mockImplementation((url: string) => {
      if (url === "/api/v1/professionals/me/application") {
        return Promise.resolve({
          professional_id: "pro-1",
          status: "approved",
          review_reason: null,
          submitted_at: "2026-11-20T10:00:00Z",
          cancelled_at: null,
          has_evidence: true,
          title: "TS. Tâm lý",
          bio: "Bio",
          hourly_rate: "600000",
          specializations: ["CBT"],
          specialization_text: "Tâm lý",
          education: "Tiến sĩ",
          experience_years: 8,
          workplace: "Phòng khám",
          introduction: "Xin chào",
        });
      }
      if (url === "/api/v1/professionals/me/profile") {
        return Promise.resolve({
          id: "pro-1",
          full_name: "Nguyễn An",
          title: "TS. Tâm lý",
          bio: "Bio",
          hourly_rate: "600000",
          is_verified: true,
        });
      }
      if (url.startsWith("/api/v1/professionals/me/appointments")) {
        return Promise.resolve(
          url.includes("offset=20") ? makeProAppointments(21, 2) : makeProAppointments(1, 20)
        );
      }
      if (url.startsWith("/api/v1/professionals/me/clients")) {
        return Promise.resolve(
          url.includes("offset=20") ? makeProClients(21, 2) : makeProClients(1, 20)
        );
      }
      return Promise.resolve([]);
    });

    render(<ProfessionalPortalPage />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/professionals\/me\/appointments\?.*(limit=20.*offset=0|offset=0.*limit=20)/)
      );
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/professionals\/me\/clients\?.*(limit=20.*offset=0|offset=0.*limit=20)/)
      );
    });

    expect(await screen.findByText(/Lý do lịch 1\b/)).toBeTruthy();
    expect(await screen.findByText("client-u-1")).toBeTruthy();

    // Load more appointments
    fireEvent.click(screen.getByTestId("schedule-load-more"));
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/professionals\/me\/appointments\?.*(limit=20.*offset=20|offset=20.*limit=20)/)
      );
    });
    expect(await screen.findByText(/Lý do lịch 21\b/)).toBeTruthy();
    expect(screen.getByText(/Lý do lịch 1\b/)).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByTestId("schedule-load-more")).toBeNull();
    });

    // Load more clients
    fireEvent.click(screen.getByTestId("clients-load-more"));
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/professionals\/me\/clients\?.*(limit=20.*offset=20|offset=20.*limit=20)/)
      );
    });
    expect(await screen.findByText("client-u-21")).toBeTruthy();
    expect(screen.getByText("client-u-1")).toBeTruthy();
    await waitFor(() => {
      expect(screen.queryByTestId("clients-load-more")).toBeNull();
    });
  });

  it("5. paginates GET /api/v1/admin/appeals with limit=20&offset=N, appends, and hides Load More on last page", async () => {
    mockGet
      .mockResolvedValueOnce(makeAppeals(1, 20))
      .mockResolvedValueOnce(makeAppeals(21, 2));

    render(<AdminAppealsSection />);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/admin\/appeals\?.*(limit=20.*offset=0|offset=0.*limit=20)/)
      );
    });
    expect(await screen.findByText(/appeal-exp-1\b/)).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Tải thêm/i }));

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        expect.stringMatching(/\/api\/v1\/admin\/appeals\?.*(limit=20.*offset=20|offset=20.*limit=20)/)
      );
    });
    expect(await screen.findByText(/appeal-exp-21\b/)).toBeTruthy();
    expect(screen.getByText(/appeal-exp-1\b/)).toBeTruthy();

    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Tải thêm/i })).toBeNull();
    });
  });
});
