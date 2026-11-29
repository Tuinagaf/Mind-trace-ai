// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { MoodChartPanel } from "@/components/companion/MoodChartPanel";

const COMPANION_DIR = path.resolve(__dirname, "../../components/companion");

function makeOk(data: unknown, status = 200) {
  return {
    status,
    headers: new Headers(),
    json: async () => ({ success: true, data }),
  };
}

describe("AI Deep Questions inside Mood tab (MoodChartPanel)", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("has zero direct fetch( and zero hardcoded hex classes in companion components", () => {
    for (const entry of fs.readdirSync(COMPANION_DIR)) {
      if (!/\.(ts|tsx)$/.test(entry)) continue;
      const src = fs.readFileSync(path.join(COMPANION_DIR, entry), "utf8");
      expect(src, `${entry} must not call fetch(`).not.toMatch(/\bfetch\s*\(/);
      expect(src, `${entry} must not have hex classes`).not.toMatch(/(bg|text|border)-\[#/);
    }
  });

  it("shows non-diagnosis label and 'Cho phép AI hỏi sâu' link to /settings when consent is OFF", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/chat/mood")) {
        return makeOk([]);
      }
      if (url.includes("/me/consents")) {
        return makeOk({
          items: [
            { key: "ai_deep_questions", granted: false, granted_at: null, revoked_at: null, version: "2026-11-29" },
          ],
        });
      }
      return makeOk({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MoodChartPanel />);

    await waitFor(() => {
      expect(screen.getByText(/Mô phỏng sàng lọc, không phải chẩn đoán/i)).toBeTruthy();
      const link = screen.getByRole("link", { name: /Cho phép AI hỏi sâu/i });
      expect(link).toBeTruthy();
      expect(link.getAttribute("href")).toBe("/settings");
    });
  });

  it("starts deep questions flow with >=5 options and renders screening suggestion result when consent is ON", async () => {
    const options = [
      { option_code: "never", label_vi: "Không hề", score: 0 },
      { option_code: "rarely", label_vi: "Hiếm khi", score: 1 },
      { option_code: "sometimes", label_vi: "Thỉnh thoảng", score: 2 },
      { option_code: "often", label_vi: "Thường xuyên", score: 3 },
      { option_code: "almost_daily", label_vi: "Gần như mỗi ngày", score: 3 },
    ];

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/mood")) {
        return makeOk([]);
      }
      if (url.includes("/me/consents")) {
        return makeOk({
          items: [
            { key: "ai_deep_questions", granted: true, granted_at: "2026-11-29T09:00:00Z", revoked_at: null, version: "2026-11-29" },
          ],
        });
      }
      if (url.endsWith("/chat/deep-questions/start") && method === "POST") {
        return makeOk(
          {
            session_id: "dq-sess-1",
            round: 1,
            max_rounds: 8,
            question: {
              item_code: "dq_1",
              question_vi: "Điều gì đang ảnh hưởng nhiều nhất đến giấc ngủ của bạn?",
              options,
            },
          },
          201
        );
      }
      if (url.endsWith("/chat/deep-questions/dq-sess-1/answer") && method === "POST") {
        return makeOk({
          completed: true,
          session_id: "dq-sess-1",
          round: 1,
          max_rounds: 8,
          result: {
            session_id: "dq-sess-1",
            level_code: "elevated",
            referral_recommended: true,
            message:
              "Một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. Bạn nên trao đổi với chuyên gia.",
            disclaimer: "Mô phỏng sàng lọc, không phải chẩn đoán",
            rounds_completed: 1,
          },
        });
      }
      if (url.endsWith("/chat/deep-questions/dq-sess-1/result") && method === "GET") {
        return makeOk({
          session_id: "dq-sess-1",
          level_code: "elevated",
          referral_recommended: true,
          message:
            "Một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. Bạn nên trao đổi với chuyên gia.",
          disclaimer: "Mô phỏng sàng lọc, không phải chẩn đoán",
          rounds_completed: 1,
        });
      }
      return makeOk({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<MoodChartPanel />);

    const input = await screen.findByPlaceholderText(/Chia sẻ ngắn điều khiến bạn bận tâm/i);
    fireEvent.change(input, { target: { value: "Dạo này mình ngủ chập chờn." } });
    fireEvent.click(screen.getByRole("button", { name: /Bắt đầu hỏi sâu/i }));

    await waitFor(() => {
      expect(screen.getByText(/Điều gì đang ảnh hưởng nhiều nhất đến giấc ngủ của bạn\?/i)).toBeTruthy();
    });

    const optBtns = screen.getAllByTestId("deep-question-option-btn");
    expect(optBtns.length).toBeGreaterThanOrEqual(5);

    fireEvent.click(optBtns[4]);

    await waitFor(() => {
      expect(
        screen.getByText(/Một số mục đang cao hơn bình thường\. Đây là gợi ý sàng lọc, không phải chẩn đoán\./i)
      ).toBeTruthy();
    });
  });
});
