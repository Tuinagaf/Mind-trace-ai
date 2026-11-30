// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockGetBlob = vi.fn();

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

import { ApiError } from "@/lib/apiClient";
import { AdminExpertReviewSection } from "@/components/admin/AdminExpertReviewSection";

const SRC_ROOT = path.resolve(__dirname, "../..");

function makeExpertItem(index: number, status: string = "pending") {
  return {
    expert_id: `exp-${index}`,
    verification_status: status,
    submitted_at: `2026-11-${String((index % 28) + 1).padStart(2, "0")}T10:00:00Z`,
    created_at: `2026-11-${String((index % 28) + 1).padStart(2, "0")}T09:00:00Z`,
    specialization_text: `Tâm lý lâm sàng ${index}`,
    education: `Thạc sĩ Tâm lý ${index}`,
    experience_years: 4 + (index % 5),
    workplace: `Phòng khám ${index}`,
    has_evidence: index % 2 === 1,
  };
}

describe("Admin Expert Applications List (AdminExpertReviewSection)", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockGetBlob.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("has zero direct fetch(, zero localStorage, and zero hardcoded hex classes", () => {
    const files = [
      path.join(SRC_ROOT, "components/admin/AdminExpertReviewSection.tsx"),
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

  it("removes manual expert_id input, calls GET /api/v1/admin/experts?status=pending&limit=20&offset=0, supports Load More, and hides email/evidence_path", async () => {
    const page1 = Array.from({ length: 20 }, (_, i) => makeExpertItem(i + 1, "pending"));
    const page2 = [makeExpertItem(21, "pending")];

    mockGet.mockResolvedValueOnce(page1).mockResolvedValueOnce(page2);

    const { container } = render(<AdminExpertReviewSection />);

    // No manual expert_id input
    expect(container.querySelector("#admin-expert-id")).toBeNull();
    expect(screen.queryByLabelText(/Mã hồ sơ chuyên gia/i)).toBeNull();

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        "/api/v1/admin/experts?status=pending&limit=20&offset=0"
      );
    });

    expect(await screen.findByText("Tâm lý lâm sàng 1")).toBeTruthy();
    expect(screen.getByText("Thạc sĩ Tâm lý 1")).toBeTruthy();
    expect(screen.getByText("Phòng khám 1")).toBeTruthy();

    // Must not render email or evidence_path
    expect(container.textContent).not.toMatch(/evidence_path|@example\.com/i);

    // Load More button calls offset=20
    const loadMoreBtn = screen.getByRole("button", { name: /Tải thêm/i });
    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledWith(
        "/api/v1/admin/experts?status=pending&limit=20&offset=20"
      );
    });
    expect(await screen.findByText("Tâm lý lâm sàng 21")).toBeTruthy();
  });

  it("opens detail on row selection, blocks reject without reason, and reloads list after approval", async () => {
    const items = [makeExpertItem(1, "pending")];
    mockGet.mockResolvedValueOnce(items).mockResolvedValueOnce([]);

    render(<AdminExpertReviewSection />);

    const selectBtn = await screen.findByTestId("select-expert-exp-1");
    fireEvent.click(selectBtn);

    expect(await screen.findByRole("button", { name: /Xem minh chứng/i })).toBeTruthy();

    // Reject without reason -> blocked on client
    fireEvent.click(screen.getByRole("button", { name: /Từ chối hồ sơ/i }));
    expect(await screen.findByText(/Lý do từ chối bắt buộc/i)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();

    // Approve -> calls review endpoint and reloads list
    mockPost.mockResolvedValueOnce({ expert_id: "exp-1", status: "approved", reviewed_at: null });
    fireEvent.click(screen.getByRole("button", { name: /Phê duyệt hồ sơ/i }));

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/api/v1/admin/experts/exp-1/review", {
        decision: "approved",
        reason: undefined,
      });
    });
    await waitFor(() => {
      expect(mockGet).toHaveBeenCalledTimes(2);
    });
  });

  it("renders Alert on 403/422 error and EmptyState when list is empty", async () => {
    mockGet.mockRejectedValueOnce(
      new ApiError(403, {
        code: "AUTH_FORBIDDEN",
        message: "Forbidden",
        request_id: "req-1",
        details: null,
        is_crisis_signal: false,
      })
    );

    render(<AdminExpertReviewSection />);
    expect(await screen.findByText(/không có quyền/i)).toBeTruthy();

    cleanup();
    mockGet.mockResolvedValueOnce([]);
    render(<AdminExpertReviewSection />);
    expect(await screen.findByText(/Chưa có hồ sơ chuyên gia/i)).toBeTruthy();
  });
});
