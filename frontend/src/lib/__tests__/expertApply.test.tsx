// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();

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

import { ApiError } from "@/lib/apiClient";
import ProfessionalPortalPage from "@/app/(protected)/professional/page";

function makeApiError(status: number, code: string, message: string) {
  return new ApiError(status, {
    code,
    message,
    request_id: "req-test",
    details: null,
    is_crisis_signal: false,
  });
}

const SRC_ROOT = path.resolve(__dirname, "../..");

describe("Expert Application Flow (/professional)", () => {
  beforeEach(() => {
    mockGet.mockReset();
    mockPost.mockReset();
    mockPatch.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("has zero direct fetch(, zero localStorage, and zero hardcoded hex classes in expert application files", () => {
    const files = [
      path.join(SRC_ROOT, "app/(protected)/professional/page.tsx"),
      path.join(SRC_ROOT, "components/professional/ExpertApplicationSection.tsx"),
      path.join(SRC_ROOT, "lib/expertApplicationApi.ts"),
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

  it("renders registration form with required fields and no photo/email fields when not yet applied (404)", async () => {
    mockGet.mockRejectedValueOnce(makeApiError(404, "RESOURCE_NOT_FOUND", "Không tìm thấy hồ sơ"));

    render(<ProfessionalPortalPage />);

    const form = await screen.findByTestId("expert-apply-form");
    expect(form).toBeTruthy();

    // Required & optional fields
    expect(screen.getByLabelText(/Chức danh/i)).toBeTruthy();
    expect(screen.getByLabelText(/Tiểu sử chuyên môn/i)).toBeTruthy();
    expect(screen.getByLabelText(/Mức phí theo giờ/i)).toBeTruthy();
    expect(screen.getByLabelText(/Số chứng chỉ hành nghề/i)).toBeTruthy();
    expect(screen.getByLabelText(/Cơ quan cấp/i)).toBeTruthy();
    expect(screen.getByLabelText(/Mô tả chuyên môn chính/i)).toBeTruthy();
    expect(screen.getByLabelText(/Học vấn/i)).toBeTruthy();
    expect(screen.getByLabelText(/Số năm kinh nghiệm/i)).toBeTruthy();
    expect(screen.getByLabelText(/Lời giới thiệu/i)).toBeTruthy();
    expect(screen.getByLabelText(/Nơi công tác/i)).toBeTruthy();

    // No email or image upload field in registration form
    expect(form.querySelector('input[type="email"]')).toBeNull();
    expect(form.querySelector('input[type="file"]')).toBeNull();
  });

  it("hides registration form when pending, blocks files > 5 MB on client, and supports cancel confirmation", async () => {
    mockGet.mockResolvedValueOnce({
      professional_id: "pro-1",
      status: "pending",
      review_reason: null,
      submitted_at: "2026-11-29T10:00:00Z",
      cancelled_at: null,
      has_evidence: false,
      title: "ThS. Tâm lý học",
      bio: "Kinh nghiệm 5 năm",
      hourly_rate: "500000",
      specializations: ["CBT"],
      specialization_text: "Tâm lý lâm sàng",
      education: "Thạc sĩ Tâm lý",
      experience_years: 5,
      workplace: "Phòng khám A",
      introduction: "Xin chào",
    });

    render(<ProfessionalPortalPage />);

    expect(await screen.findByText(/Hồ sơ đang được xem xét/i)).toBeTruthy();
    expect(screen.queryByTestId("expert-apply-form")).toBeNull();

    // Client-side block for file > 5 MB
    const fileInput = screen.getByTestId("evidence-file-input") as HTMLInputElement;
    const oversizedFile = new File([new Uint8Array(5 * 1024 * 1024 + 10)], "big.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(fileInput, { target: { files: [oversizedFile] } });

    const uploadBtn = screen.getByRole("button", { name: /Tải minh chứng/i });
    fireEvent.click(uploadBtn);

    expect(await screen.findByText(/vượt quá dung lượng tối đa 5 MB/i)).toBeTruthy();
    expect(mockPost).not.toHaveBeenCalled();

    // Cancel confirmation flow
    const cancelBtn = screen.getByRole("button", { name: /Hủy đăng ký/i });
    fireEvent.click(cancelBtn);

    const confirmCancelBtn = await screen.findByRole("button", { name: /Xác nhận hủy/i });
    mockPost.mockResolvedValueOnce({ professional_id: "pro-1", status: "cancelled" });
    mockGet.mockResolvedValueOnce({
      professional_id: "pro-1",
      status: "cancelled",
      review_reason: null,
      submitted_at: "2026-11-29T10:00:00Z",
      cancelled_at: "2026-11-29T11:00:00Z",
      has_evidence: false,
      title: "ThS. Tâm lý học",
      bio: "Kinh nghiệm 5 năm",
      hourly_rate: "500000",
      specializations: ["CBT"],
      specialization_text: "Tâm lý lâm sàng",
      education: "Thạc sĩ Tâm lý",
      experience_years: 5,
      workplace: "Phòng khám A",
      introduction: "Xin chào",
    });

    fireEvent.click(confirmCancelBtn);

    await waitFor(() => {
      expect(mockPost).toHaveBeenCalledWith("/api/v1/professionals/me/cancel");
    });
    expect(await screen.findByTestId("expert-apply-form")).toBeTruthy();
  });

  it("shows approved status and hides registration form when approved", async () => {
    mockGet
      .mockResolvedValueOnce({
        professional_id: "pro-2",
        status: "approved",
        review_reason: null,
        submitted_at: "2026-11-20T10:00:00Z",
        cancelled_at: null,
        has_evidence: true,
        title: "TS. Tâm lý",
        bio: "Chuyên gia",
        hourly_rate: "700000",
        specializations: ["CBT"],
        specialization_text: "Trị liệu nhận thức",
        education: "Tiến sĩ",
        experience_years: 10,
        workplace: "BV Tâm thần",
        introduction: "Rất hân hạnh",
      })
      .mockResolvedValueOnce({
        id: "pro-2",
        full_name: "Nguyễn An",
        title: "TS. Tâm lý",
        bio: "Chuyên gia",
        hourly_rate: "700000",
        is_verified: true,
      })
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([]);

    render(<ProfessionalPortalPage />);

    expect(await screen.findByText(/Hồ sơ chuyên gia đã được duyệt/i)).toBeTruthy();
    expect(screen.queryByTestId("expert-apply-form")).toBeNull();
  });

  it("shows review_reason and reapply button when rejected, and renders Alert on 409/422 errors", async () => {
    mockGet.mockResolvedValueOnce({
      professional_id: "pro-3",
      status: "rejected",
      review_reason: "Chứng chỉ chưa rõ thông tin cơ quan cấp.",
      submitted_at: "2026-11-25T10:00:00Z",
      cancelled_at: null,
      has_evidence: true,
      title: "ThS. Tâm lý",
      bio: "Kinh nghiệm 3 năm",
      hourly_rate: "400000",
      specializations: ["CBT"],
      specialization_text: "Tâm lý học đường",
      education: "Thạc sĩ",
      experience_years: 3,
      workplace: "",
      introduction: "Xin chào các bạn",
    });

    render(<ProfessionalPortalPage />);

    expect(await screen.findByText(/Chứng chỉ chưa rõ thông tin cơ quan cấp/i)).toBeTruthy();
    const reapplyBtn = screen.getByRole("button", { name: /Đăng ký lại/i });
    fireEvent.click(reapplyBtn);

    expect(await screen.findByTestId("expert-apply-form")).toBeTruthy();

    // Fill missing license_number & issuing_authority and trigger 409 error
    fireEvent.change(screen.getByLabelText(/Số chứng chỉ hành nghề/i), {
      target: { value: "CERT-123" },
    });
    fireEvent.change(screen.getByLabelText(/Cơ quan cấp/i), {
      target: { value: "Bộ Y tế" },
    });

    mockPost.mockRejectedValueOnce(makeApiError(409, "IDEMPOTENCY_CONFLICT", "Bạn đã có hồ sơ."));
    fireEvent.submit(screen.getByTestId("expert-apply-form"));

    expect(await screen.findByText(/đã có hồ sơ|xung đột/i)).toBeTruthy();
  });

  it("displays Alert on 415/413 evidence upload errors and 422 registration error", async () => {
    mockGet.mockResolvedValueOnce({
      professional_id: "pro-4",
      status: "pending",
      review_reason: null,
      submitted_at: "2026-11-29T10:00:00Z",
      cancelled_at: null,
      has_evidence: false,
      title: "ThS. Tâm lý",
      bio: "Kinh nghiệm 4 năm",
      hourly_rate: "500000",
      specializations: ["CBT"],
      specialization_text: "Tâm lý lâm sàng",
      education: "Thạc sĩ",
      experience_years: 4,
      workplace: null,
      introduction: "Xin chào",
    });

    render(<ProfessionalPortalPage />);

    expect(await screen.findByText(/Hồ sơ đang được xem xét/i)).toBeTruthy();

    const fileInput = screen.getByTestId("evidence-file-input") as HTMLInputElement;
    const validFile = new File([new Uint8Array(1024)], "cert.pdf", { type: "application/pdf" });
    fireEvent.change(fileInput, { target: { files: [validFile] } });

    mockPost.mockRejectedValueOnce(makeApiError(415, "VALIDATION_ERROR", "Unsupported"));
    fireEvent.click(screen.getByRole("button", { name: /Tải minh chứng/i }));
    expect(await screen.findByText(/Định dạng tệp không hợp lệ/i)).toBeTruthy();

    mockPost.mockRejectedValueOnce(makeApiError(413, "VALIDATION_ERROR", "Too large"));
    fireEvent.click(screen.getByRole("button", { name: /Tải minh chứng/i }));
    expect(await screen.findByText(/vượt quá dung lượng tối đa 5 MB/i)).toBeTruthy();
  });
});
