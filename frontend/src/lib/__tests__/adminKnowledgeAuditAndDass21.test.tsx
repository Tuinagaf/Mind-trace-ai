// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const apiClientMocks = vi.hoisted(() => ({
  get: vi.fn(),
  post: vi.fn(),
}));

const screeningV2Mocks = vi.hoisted(() => ({
  getScreeningV2Registry: vi.fn(),
  submitQuickScreening: vi.fn(),
  submitDass21Stress: vi.fn(),
  submitDass21Full: vi.fn(),
}));

vi.mock("@/lib/apiClient", () => ({
  apiClient: apiClientMocks,
  ApiError: class ApiError extends Error {},
}));

vi.mock("@/lib/screeningV2Api", () => screeningV2Mocks);

const mockDass21Questions = Array.from({ length: 21 }, (_, idx) => {
  const num = idx + 1;
  const id = `DASS_${String(num).padStart(2, "0")}`;
  const subscale = [3, 5, 10, 13, 16, 17, 21].includes(num)
    ? "depression"
    : [2, 4, 7, 9, 15, 19, 20].includes(num)
      ? "anxiety"
      : "stress";
  return { id, order: num, subscale, text: `Câu hỏi DASS ${num}` };
});

describe("Bước 3: Admin Audit Logs, Admin Knowledge Management & Full 21-item DASS-21", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    apiClientMocks.get.mockImplementation((url: string) => {
      if (url.startsWith("/admin/audit-logs")) {
        return Promise.resolve([
          {
            id: "log-1",
            action: "knowledge_publish",
            target_user_id: null,
            role: "ops_admin",
            created_at: "2026-12-01T10:00:00Z",
            detail: { source: "service", role: "ops_admin" },
          },
          {
            id: "log-2",
            action: "expert_review",
            target_user_id: "usr-99",
            role: "expert_reviewer",
            created_at: "2026-12-01T09:00:00Z",
            detail: { decision: "approved" },
          },
        ]);
      }
      if (url.startsWith("/admin/knowledge")) {
        return Promise.resolve([
          {
            id: "kb-1",
            slug: "hit-tho-sau",
            title: "Kỹ thuật hít thở sâu giảm căng thẳng",
            body: "Nội dung hướng dẫn thực hành hít thở sâu trong 5 phút mỗi ngày.",
            status: "draft",
            published_at: null,
            created_at: "2026-12-01T08:00:00Z",
          },
        ]);
      }
      return Promise.resolve([]);
    });

    apiClientMocks.post.mockImplementation((url: string, body?: Record<string, unknown>) => {
      if (url === "/admin/knowledge") {
        return Promise.resolve({
          id: "kb-2",
          slug: body?.slug || "bai-moi",
          title: body?.title || "Bài mới",
          body: body?.body || "Nội dung bài viết mới rất đầy đủ.",
          status: "draft",
          published_at: null,
          created_at: "2026-12-01T11:00:00Z",
        });
      }
      if (url.endsWith("/publish")) {
        return Promise.resolve({
          slug: "hit-tho-sau",
          status: "published",
          published_at: "2026-12-01T11:30:00Z",
        });
      }
      return Promise.resolve({});
    });

    screeningV2Mocks.getScreeningV2Registry.mockResolvedValue({
      disclaimer_vi: "Chỉ mang tính tham khảo.",
      scales: {
        "PHQ-4": {
          code: "PHQ-4",
          tier: 1,
          recall_period: "2 tuần qua",
          title: "PHQ-4",
          description: "Sàng lọc nhanh",
          disclaimer: "Chỉ tham khảo",
          estimated_minutes: 1,
          options: [
            { value: 0, label: "Không bao giờ" },
            { value: 1, label: "Vài ngày" },
          ],
          questions: [
            { id: "PHQ2_1", order: 1, text: "Q1" },
          ],
        },
        "DASS-21-STRESS": {
          code: "DASS-21-STRESS",
          tier: 2,
          recall_period: "1 tuần qua",
          title: "DASS-21 Stress",
          description: "7 câu",
          disclaimer: "Chỉ tham khảo",
          estimated_minutes: 2,
          options: [
            { value: 0, label: "Không đúng" },
            { value: 1, label: "Đúng phần nào" },
          ],
          questions: [{ id: "DASS_01", order: 1, text: "Stress Q1" }],
        },
        "DASS-21": {
          code: "DASS-21",
          tier: 2,
          recall_period: "1 tuần qua",
          title: "Thang đo đầy đủ DASS-21 (Trầm cảm, Lo âu & Căng thẳng)",
          description: "21 câu chuẩn Lovibond",
          disclaimer: "Chỉ tham khảo",
          estimated_minutes: 5,
          options: [
            { value: 0, label: "Không đúng với tôi chút nào cả" },
            { value: 1, label: "Đúng với tôi phần nào" },
            { value: 2, label: "Đúng với tôi phần nhiều" },
            { value: 3, label: "Hoàn toàn đúng với tôi" },
          ],
          questions: mockDass21Questions,
        },
      },
    });

    screeningV2Mocks.submitDass21Full.mockResolvedValue({
      id: "res-dass21-1",
      questionnaire_code: "DASS-21",
      total_raw_score: 21,
      score: 42,
      max_score: 126,
      severity_level: "moderate",
      severity_label_vi: "Trung bình",
      subscales: {
        depression: {
          label_vi: "Trầm cảm",
          raw_score: 7,
          score: 14,
          max_score: 42,
          severity_level: "moderate",
          severity_label_vi: "Trung bình",
        },
        anxiety: {
          label_vi: "Lo âu",
          raw_score: 7,
          score: 14,
          max_score: 42,
          severity_level: "moderate",
          severity_label_vi: "Trung bình",
        },
        stress: {
          label_vi: "Căng thẳng",
          raw_score: 7,
          score: 14,
          max_score: 42,
          severity_level: "normal",
          severity_label_vi: "Bình thường",
        },
      },
      interpretation_vi: "DASS-21: Trầm cảm 14/42 (Trung bình), Lo âu 14/42 (Trung bình), Căng thẳng 14/42 (Bình thường).",
      recommendations_vi: ["Duy trì thói quen chăm sóc tinh thần."],
      is_crisis_signal: false,
      disclaimer_vi: "Chỉ mang tính tham khảo.",
      created_at: "2026-12-01T12:00:00Z",
    });
  });

  it("keeps new admin & screening files free of fetch(), localStorage, hardcoded hex colors, and shadow-glow", () => {
    const files = [
      "components/admin/AdminAuditLogsSection.tsx",
      "components/admin/AdminKnowledgeSection.tsx",
      "components/screening/ScreeningV2Section.tsx",
      "lib/screeningV2Api.ts",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("shadow-glow");
    }
  });

  it("renders AdminAuditLogsSection from GET /admin/audit-logs and filters by action", async () => {
    const { AdminAuditLogsSection } = await import(
      "../../components/admin/AdminAuditLogsSection"
    );
    render(<AdminAuditLogsSection />);

    expect(await screen.findByText("knowledge_publish")).toBeTruthy();
    expect(screen.getByText("expert_review")).toBeTruthy();

    const filterInput = screen.getByPlaceholderText(/Lọc theo hành động/i);
    fireEvent.change(filterInput, { target: { value: "expert_review" } });

    await waitFor(() => {
      expect(screen.queryByText("knowledge_publish")).toBeNull();
    });
    expect(screen.getByText("expert_review")).toBeTruthy();
  });

  it("creates a draft and publishes an article in AdminKnowledgeSection", async () => {
    const { AdminKnowledgeSection } = await import(
      "../../components/admin/AdminKnowledgeSection"
    );
    render(<AdminKnowledgeSection />);

    expect(
      await screen.findByText("Kỹ thuật hít thở sâu giảm căng thẳng")
    ).toBeTruthy();

    // Publish existing draft
    const publishBtn = screen.getByRole("button", { name: /^Xuất bản$/i });
    fireEvent.click(publishBtn);

    await waitFor(() => {
      expect(apiClientMocks.post).toHaveBeenCalledWith(
        "/admin/knowledge/hit-tho-sau/publish"
      );
    });
    expect(
      await screen.findByText(/Đã xuất bản bài viết lên Thư viện Kiến thức/i)
    ).toBeTruthy();

    // Create new draft
    fireEvent.change(screen.getByLabelText(/Tiêu đề bài viết/i), {
      target: { value: "Ngủ ngon hơn mỗi tối" },
    });
    fireEvent.change(screen.getByLabelText(/Đường dẫn \(slug\)/i), {
      target: { value: "ngu-ngon-hon-moi-toi" },
    });
    fireEvent.change(screen.getByLabelText(/Nội dung bài viết/i), {
      target: { value: "Thực hành tắt thiết bị điện tử trước khi ngủ 45 phút." },
    });
    fireEvent.click(screen.getByRole("button", { name: /Lưu bản nháp/i }));

    await waitFor(() => {
      expect(apiClientMocks.post).toHaveBeenCalledWith("/admin/knowledge", {
        slug: "ngu-ngon-hon-moi-toi",
        title: "Ngủ ngon hơn mỗi tối",
        body: "Thực hành tắt thiết bị điện tử trước khi ngủ 45 phút.",
      });
    });
  });

  it("runs full 21-item DASS-21 in ScreeningV2Section and renders 3-subscale breakdown", async () => {
    const { ScreeningV2Section } = await import(
      "../../components/screening/ScreeningV2Section"
    );
    render(<ScreeningV2Section />);

    const startFullBtn = await screen.findByRole("button", {
      name: /Bắt đầu DASS-21 \(21 câu\)/i,
    });
    fireEvent.click(startFullBtn);

    for (let i = 1; i <= 21; i++) {
      expect(await screen.findByText(`Câu hỏi DASS ${i}`)).toBeTruthy();
      fireEvent.click(screen.getByText("Đúng với tôi phần nào"));
      const actionBtn =
        i < 21
          ? screen.getByRole("button", { name: /Tiếp theo/i })
          : screen.getByRole("button", { name: /Xem kết quả/i });
      fireEvent.click(actionBtn);
    }

    await waitFor(() => {
      expect(screeningV2Mocks.submitDass21Full).toHaveBeenCalledTimes(1);
    });
    expect(
      await screen.findByText(/Kết quả chi tiết 3 phân thang DASS-21/i)
    ).toBeTruthy();
    expect(screen.getAllByText(/14 \/ 42/i).length).toBe(3);
  });
});
