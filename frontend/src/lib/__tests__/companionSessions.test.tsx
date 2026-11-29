// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import CompanionPage from "@/app/(protected)/companion/page";

const FRONTEND_SRC = path.resolve(__dirname, "../..");

function collectCompanionFiles(): string[] {
  const files: string[] = [path.join(FRONTEND_SRC, "app/(protected)/companion/page.tsx")];
  const compDir = path.join(FRONTEND_SRC, "components/companion");
  if (fs.existsSync(compDir)) {
    for (const entry of fs.readdirSync(compDir, { withFileTypes: true })) {
      if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name)) {
        files.push(path.join(compDir, entry.name));
      }
    }
  }
  return files;
}

function makeOkResponse(data: unknown, status = 200) {
  return {
    status,
    headers: new Headers(),
    json: async () => ({ success: true, data }),
  };
}

const MOCK_FIVE_OPTIONS = [
  { option_code: "never", label_vi: "Không hề", score: 0 },
  { option_code: "rarely", label_vi: "Hiếm khi (1–2 ngày)", score: 1 },
  { option_code: "sometimes", label_vi: "Thỉnh thoảng (vài ngày)", score: 2 },
  { option_code: "often", label_vi: "Thường xuyên (hơn nửa số ngày)", score: 3 },
  { option_code: "almost_daily", label_vi: "Gần như mỗi ngày", score: 3 },
];

describe("Companion AI Counsel Sessions, Memory, Mood, Guided Screening", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not call fetch( directly in companion page or components", () => {
    const files = collectCompanionFiles();
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(content, `${path.basename(file)} must not call fetch( directly`).not.toMatch(/\bfetch\s*\(/);
    }
  });

  it("has zero hardcoded hex color classes in companion page and components", () => {
    const files = collectCompanionFiles();
    for (const file of files) {
      const content = fs.readFileSync(file, "utf8");
      expect(
        content,
        `${path.basename(file)} must not contain hardcoded hex classes`
      ).not.toMatch(/(bg|text|border|from|to|placeholder)-\[#/);
    }
  });

  it("renders mandatory non-diagnosis disclaimer on companion screen", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/chat/sessions")) {
        return makeOkResponse({ items: [], total: 0, limit: 20, offset: 0 });
      }
      return makeOkResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    await waitFor(() => {
      expect(
        screen.getByText(/Mô phỏng hỗ trợ, không phải chẩn đoán y khoa\./i)
      ).toBeTruthy();
    });
  });

  it("locks input and shows 'Tạo phiên mới để tiếp tục' when selected session is closed", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const closedSession = {
      id: "sess-closed-1",
      title: "Phiên đã đóng",
      mode: "counsel",
      status: "closed",
      started_at: "2026-11-28T10:00:00Z",
      closed_at: "2026-11-28T10:30:00Z",
    };

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url.includes("/chat/sessions/sess-closed-1") && (!init?.method || init.method === "GET")) {
        return makeOkResponse({
          ...closedSession,
          messages: [
            {
              id: "m1",
              sender_type: "user",
              content: "Hôm nay hơi mệt",
              is_crisis_flag: false,
              created_at: "2026-11-28T10:05:00Z",
            },
            {
              id: "m2",
              sender_type: "companion",
              content: "Mình đang lắng nghe bạn.",
              is_crisis_flag: false,
              created_at: "2026-11-28T10:05:05Z",
            },
          ],
        });
      }
      if (url.includes("/chat/sessions") && (!init?.method || init.method === "GET")) {
        return makeOkResponse({ items: [closedSession], total: 1, limit: 20, offset: 0 });
      }
      return makeOkResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    await waitFor(() => {
      expect(screen.getByText("Mình đang lắng nghe bạn.")).toBeTruthy();
    });

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(screen.getByRole("button", { name: /Tạo phiên mới để tiếp tục/i })).toBeTruthy();
  });

  it("renders guided screening with at least 5 backend options and elevated result details", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions") && method === "GET") {
        return makeOkResponse({ items: [], total: 0, limit: 20, offset: 0 });
      }
      if (url.endsWith("/chat/screening/sessions") && method === "POST") {
        return makeOkResponse(
          {
            session: {
              id: "scr-1",
              title: "",
              mode: "screening",
              status: "open",
              started_at: "2026-11-29T09:00:00Z",
              closed_at: null,
            },
            max_rounds: 6,
            min_items: 5,
            question: {
              item_code: "sleep",
              topic_code: "sleep",
              question_vi: "Trong 2 tuần gần đây, bạn có gặp khó khăn khi đi vào giấc ngủ không?",
              options: MOCK_FIVE_OPTIONS,
            },
          },
          201
        );
      }
      if (url.endsWith("/chat/screening/sessions/scr-1/answer") && method === "POST") {
        return makeOkResponse({
          completed: true,
          session: {
            id: "scr-1",
            title: "",
            mode: "screening",
            status: "closed",
            started_at: "2026-11-29T09:00:00Z",
            closed_at: "2026-11-29T09:05:00Z",
          },
          answered_count: 5,
          result: {
            session_id: "scr-1",
            total_score: 14,
            level_code: "elevated",
            referral_recommended: true,
            items: { sleep: 3 },
            scale_note: null,
            message:
              "Chỉ số của bạn ở một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. Bạn nên trao đổi với chuyên gia.",
            suggested_professionals: [
              { id: "pro-1", display_name: "ThS. Nguyễn Minh Anh", title: "Chuyên gia tâm lý" },
            ],
            created_at: "2026-11-29T09:05:00Z",
          },
        });
      }
      if (url.endsWith("/chat/screening/sessions/scr-1/result") && method === "GET") {
        return makeOkResponse({
          session_id: "scr-1",
          total_score: 14,
          level_code: "elevated",
          referral_recommended: true,
          items: { sleep: 3 },
          scale_note: null,
          message:
            "Chỉ số của bạn ở một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. Bạn nên trao đổi với chuyên gia.",
          suggested_professionals: [
            { id: "pro-1", display_name: "ThS. Nguyễn Minh Anh", title: "Chuyên gia tâm lý" },
          ],
          created_at: "2026-11-29T09:05:00Z",
        });
      }
      return makeOkResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const screeningTab = await screen.findByRole("button", { name: /^Sàng lọc$/i });
    fireEvent.click(screeningTab);

    expect(screen.getByText(/Mô phỏng sàng lọc, không phải chẩn đoán/i)).toBeTruthy();

    const startBtn = screen.getByRole("button", { name: /Bắt đầu sàng lọc/i });
    fireEvent.click(startBtn);

    await waitFor(() => {
      expect(
        screen.getByText(/Trong 2 tuần gần đây, bạn có gặp khó khăn khi đi vào giấc ngủ không\?/i)
      ).toBeTruthy();
    });

    const optionButtons = screen.getAllByTestId("screening-option-btn");
    expect(optionButtons.length).toBeGreaterThanOrEqual(5);

    fireEvent.click(optionButtons[4]);

    await waitFor(() => {
      expect(screen.getByText(/Chỉ số của bạn ở một số mục đang cao hơn bình thường/i)).toBeTruthy();
      expect(screen.getByText("ThS. Nguyễn Minh Anh")).toBeTruthy();
      expect(screen.getByRole("link", { name: /Xem chuyên gia/i })).toBeTruthy();
    });
  });

  it("renders memory panel with 100 limit and requires typing 'XÓA' to delete all", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions") && method === "GET") {
        return makeOkResponse({ items: [], total: 0, limit: 20, offset: 0 });
      }
      if (url.includes("/chat/memory") && method === "GET") {
        return makeOkResponse({
          items: [
            {
              id: "mem-1",
              content: "Mình thích đi bộ buổi tối để thư giãn",
              source_session_id: null,
              created_at: "2026-11-28T10:00:00Z",
              updated_at: "2026-11-28T10:00:00Z",
            },
          ],
          total: 1,
          limit: 100,
          offset: 0,
        });
      }
      if (url.includes("/chat/memory?confirm=true") && method === "DELETE") {
        return { status: 204, headers: new Headers(), json: async () => ({}) };
      }
      return makeOkResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const memoryTab = await screen.findByRole("button", { name: /^Bộ nhớ$/i });
    fireEvent.click(memoryTab);

    await waitFor(() => {
      expect(screen.getByText("Mình thích đi bộ buổi tối để thư giãn")).toBeTruthy();
      expect(screen.getByText(/1\s*\/\s*100/)).toBeTruthy();
    });

    fireEvent.click(screen.getByRole("button", { name: /Xóa tất cả/i }));
    const confirmInput = screen.getByPlaceholderText(/XÓA/i);
    const confirmBtn = screen.getByRole("button", { name: /Xác nhận xóa tất cả/i }) as HTMLButtonElement;
    expect(confirmBtn.disabled).toBe(true);

    fireEvent.change(confirmInput, { target: { value: "XÓA" } });
    expect(confirmBtn.disabled).toBe(false);
    fireEvent.click(confirmBtn);

    await waitFor(() => {
      expect(
        fetchMock.mock.calls.some(
          ([u, opts]) => String(u).includes("/chat/memory?confirm=true") && opts?.method === "DELETE"
        )
      ).toBe(true);
    });
  });

  it("renders mood chart with 1-5 labels and popular topics without raw negative scores", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions") && method === "GET") {
        return makeOkResponse({ items: [], total: 0, limit: 20, offset: 0 });
      }
      if (url.includes("/chat/mood") && method === "GET") {
        return makeOkResponse([
          {
            day: "2026-11-25",
            score: -0.65,
            label: 2,
            topics: ["work", "sleep"],
            session_count: 1,
          },
          {
            day: "2026-11-28",
            score: 0.45,
            label: 4,
            topics: ["work"],
            session_count: 2,
          },
        ]);
      }
      return makeOkResponse({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const moodTab = await screen.findByRole("button", { name: /^Cảm xúc$/i });
    fireEvent.click(moodTab);

    await waitFor(() => {
      expect(screen.getAllByTestId("mood-point")).toHaveLength(2);
      expect(screen.getByText(/work/i)).toBeTruthy();
      expect(screen.queryByText("-0.65")).toBeNull();
    });
  });
});
