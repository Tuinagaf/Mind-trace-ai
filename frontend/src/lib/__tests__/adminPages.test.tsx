// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockGetBlob = vi.fn();

const mockAuthState = {
  user: { id: "u-1", email: "user@example.com", fullName: "Minh", role: "USER" },
  status: "authenticated" as const,
  adminRoles: [] as string[],
  expertApplicationStatus: null as "pending" | "approved" | "rejected" | "cancelled" | "suspended" | null,
  logout: vi.fn(),
};

const mockSpaceState = {
  activeSpace: "user" as "user" | "expert" | "admin",
  availableSpaces: ["user"] as Array<"user" | "expert" | "admin">,
  setSpace: vi.fn(),
};

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => mockAuthState,
}));

vi.mock("@/components/layout/SpaceContext", () => ({
  useSpace: () => mockSpaceState,
}));

vi.mock("@/lib/apiClient", async () => {
  const actual = await vi.importActual<typeof import("@/lib/apiClient")>("@/lib/apiClient");
  return {
    ...actual,
    apiClient: {
      get: (...args: unknown[]) => mockGet(...args),
      post: (...args: unknown[]) => mockPost(...args),
      getBlob: (...args: unknown[]) => mockGetBlob(...args),
    },
  };
});

import AdminPage from "@/app/(protected)/admin/page";

const SRC_ROOT = path.resolve(__dirname, "../..");

describe("Admin Dashboard & Moderation Pages (/admin)", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockGetBlob.mockReset();
    mockSpaceState.setSpace.mockReset();
    mockAuthState.adminRoles = [];
    mockSpaceState.activeSpace = "user";
    mockSpaceState.availableSpaces = ["user"];
  });

  afterEach(() => {
    cleanup();
  });

  it("has zero direct fetch(, zero localStorage, and zero hardcoded hex classes in admin files", () => {
    const files = [
      path.join(SRC_ROOT, "app/(protected)/admin/page.tsx"),
      path.join(SRC_ROOT, "lib/adminApi.ts"),
      path.join(SRC_ROOT, "components/admin/AdminOverviewSection.tsx"),
      path.join(SRC_ROOT, "components/admin/AdminAppealsSection.tsx"),
      path.join(SRC_ROOT, "components/admin/AdminExpertReviewSection.tsx"),
      path.join(SRC_ROOT, "components/admin/AdminReportsSection.tsx"),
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

  it("hides admin dashboard from regular users and makes zero admin API calls", () => {
    mockAuthState.adminRoles = [];
    mockSpaceState.activeSpace = "user";

    render(<AdminPage />);

    expect(screen.getByText(/không có quyền truy cập/i)).toBeTruthy();
    expect(screen.queryByTestId("admin-overview-section")).toBeNull();
    expect(mockGet).not.toHaveBeenCalled();
  });

  it("renders KPIs from API with no fake numbers, small-cell 'Chưa đủ dữ liệu', and consented_n label", async () => {
    mockAuthState.adminRoles = ["ops_admin"];
    mockSpaceState.activeSpace = "admin";
    mockSpaceState.availableSpaces = ["user", "admin"];

    mockGet.mockImplementation((pathArg: string) => {
      if (pathArg === "/api/v1/admin/stats") {
        return Promise.resolve({
          total_users: 42,
          active_users_30d: 19,
          checkins_30d: 120,
          community_posts: 33,
          open_reports: 2,
          professionals_by_status: {
            pending: { count: null, suppressed: true },
            approved: { count: 14, suppressed: false },
          },
          reports_by_reason: {
            spam: { count: null, suppressed: true },
          },
        });
      }
      if (pathArg.startsWith("/api/v1/admin/stats/traffic")) {
        return Promise.resolve([
          {
            period_start: "2026-11-28",
            active_users: 12,
            app_opens: 25,
            consented_n: 17,
          },
        ]);
      }
      if (pathArg === "/api/v1/admin/stats/retention") {
        return Promise.resolve({
          consented_n: 17,
          overall: {
            total_users: 42,
            consented_n: 17,
            d1_rate: 0.5,
            d7_rate: 0.25,
            d30_rate: 0.1,
          },
          cohorts: [
            {
              cohort_day: "2026-11-20",
              cohort_size: null,
              suppressed: true,
              d1_rate: null,
              d7_rate: null,
              d30_rate: null,
            },
          ],
        });
      }
      if (pathArg.startsWith("/api/v1/admin/appeals")) {
        return Promise.resolve([]);
      }
      if (pathArg.startsWith("/api/v1/admin/reports")) {
        return Promise.resolve([]);
      }
      return Promise.resolve([]);
    });

    render(<AdminPage />);

    expect(await screen.findByTestId("admin-overview-section")).toBeTruthy();
    const totalUserNodes = await screen.findAllByText("42");
    expect(totalUserNodes.length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("120")).toBeTruthy();

    // Small-cell suppressed shows "Chưa đủ dữ liệu"
    const suppressedNodes = await screen.findAllByText(/Chưa đủ dữ liệu/i);
    expect(suppressedNodes.length).toBeGreaterThanOrEqual(2);

    // consented_n label
    const consentedNodes = await screen.findAllByText(/17 người đồng ý chia sẻ/i);
    expect(consentedNodes.length).toBeGreaterThanOrEqual(1);
  });

  it("blocks rejecting an expert without a reason (1-1000 chars) for expert_reviewer", async () => {
    mockAuthState.adminRoles = ["expert_reviewer"];
    mockSpaceState.activeSpace = "admin";
    mockSpaceState.availableSpaces = ["user", "admin"];

    mockGet.mockResolvedValueOnce([
      {
        expert_id: "exp-123",
        verification_status: "pending",
        submitted_at: "2026-11-29T10:00:00Z",
        created_at: "2026-11-29T09:00:00Z",
        specialization_text: "Tâm lý lâm sàng",
        education: "Thạc sĩ Tâm lý",
        experience_years: 5,
        workplace: "Phòng khám A",
        has_evidence: true,
      },
    ]);

    render(<AdminPage />);

    expect(screen.queryByTestId("admin-overview-section")).toBeNull();
    const selectBtn = await screen.findByTestId("select-expert-exp-123");
    fireEvent.click(selectBtn);

    const rejectBtn = await screen.findByRole("button", { name: /Từ chối hồ sơ/i });
    fireEvent.click(rejectBtn);

    expect(await screen.findByText(/Lý do từ chối bắt buộc/i)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();
  });

  it("loads community reports with Load More pagination and resolves report for moderator", async () => {
    mockAuthState.adminRoles = ["moderator"];
    mockSpaceState.activeSpace = "admin";
    mockSpaceState.availableSpaces = ["user", "admin"];

    const page1 = Array.from({ length: 10 }, (_, idx) => ({
      id: `rep-${idx + 1}`,
      post_id: `post-${idx + 1}`,
      reason_code: "spam",
      status: "open",
      created_at: "2026-11-29T10:00:00Z",
    }));
    mockGet.mockResolvedValueOnce(page1);

    render(<AdminPage />);

    expect(await screen.findByText(/\brep-1\b/i)).toBeTruthy();
    expect(screen.getByRole("button", { name: /Tải thêm/i })).toBeTruthy();

    mockPost.mockResolvedValueOnce({ id: "rep-1", status: "resolved", action: "hide_post" });
    fireEvent.click(screen.getByTestId("report-hide-rep-1"));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/api/v1/admin/reports/rep-1/resolve", {
        action: "hide_post",
      });
    });
  });
});
