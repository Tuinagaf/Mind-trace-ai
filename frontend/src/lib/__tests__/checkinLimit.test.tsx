// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EmotionalCheckinCard } from "@/components/dashboard/EmotionalCheckinCard";

const CARD_PATH = path.resolve(__dirname, "../../components/dashboard/EmotionalCheckinCard.tsx");

function makeOk(data: unknown) {
  return {
    status: 200,
    headers: new Headers(),
    json: async () => ({ success: true, data }),
  };
}

describe("EmotionalCheckinCard 2/day limit UI", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not call fetch( directly and has zero hardcoded hex color classes", () => {
    const src = fs.readFileSync(CARD_PATH, "utf8");
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/(bg|text|border|accent|placeholder)-\[#/);
  });

  it("shows 'Đã ghi nhận sáng', locks save button when can_checkin=false, and shows 'Lần tiếp theo sau HH:mm'", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("/dashboard/checkin/today")) {
        return makeOk({
          checkins_today: [
            {
              id: "chk-m1",
              mood_score: 4,
              mood_label: "tốt",
              energy_level: 4,
              stress_level: 2,
              slot_label: "morning",
              created_at: "2026-11-29T01:00:00Z",
            },
          ],
          next_allowed_at: "2026-11-29T16:00:00+07:00",
          can_checkin: false,
        });
      }
      return makeOk({});
    });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Đã ghi nhận sáng/i)).toBeTruthy();
      expect(screen.getByText(/Lần tiếp theo sau 16:00/i)).toBeTruthy();
    });

    expect(screen.getByText("Sáng")).toBeTruthy();
    expect(screen.getByText("Tối")).toBeTruthy();
    expect(screen.queryByText("Trưa")).toBeNull();
    expect(screen.queryByText("Chiều")).toBeNull();

    const saveBtn = screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }) as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);
  });
});
