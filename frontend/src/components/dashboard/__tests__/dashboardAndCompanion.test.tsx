// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EmotionalCheckinCard } from "@/components/dashboard/EmotionalCheckinCard";
import CompanionPage from "@/app/(protected)/companion/page";

describe("Dashboard Check-in & Companion Chat component tests", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("EmotionalCheckinCard posts to /dashboard/checkin with Idempotency-Key and invalidates overview", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({
        success: true,
        data: {
          id: "chk-1",
          mood_score: 5,
          mood_label: "tuyệt vời",
          energy_level: 4,
          stress_level: 2,
          note: null,
          created_at: "2026-11-20T12:00:00Z",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");

    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByText("tuyệt vời"));
    fireEvent.click(screen.getByLabelText("Căng thẳng mức 2"));
    fireEvent.click(screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/dashboard/checkin");
    expect(init.method).toBe("POST");
    expect(init.headers["Idempotency-Key"]).toBeTruthy();
    expect(JSON.parse(init.body)).toEqual({
      mood_score: 5,
      mood_label: "tuyệt vời",
      energy_level: 4,
      stress_level: 2,
      note: null,
    });

    await waitFor(() => {
      expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ["dashboard", "overview"] });
      expect(screen.getByText("Đã lưu điểm danh cảm xúc hôm nay.")).toBeTruthy();
    });
  });

  it("CompanionPage posts user message to /ai/chat", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({
        success: true,
        data: {
          reply: "Mình đang lắng nghe bạn đây.",
          conversation_id: "conv_active",
          is_crisis_signal: false,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    fireEvent.change(input, { target: { value: "Hôm nay mình hơi căng thẳng công việc" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/ai/chat");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual({
      message: "Hôm nay mình hơi căng thẳng công việc",
    });

    await waitFor(() => {
      expect(screen.getByText("Mình đang lắng nghe bạn đây.")).toBeTruthy();
    });
  });
});
