// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { EmotionalCheckinCard } from "@/components/dashboard/EmotionalCheckinCard";
import CompanionPage from "@/app/(protected)/companion/page";
import { COPY_VI } from "../../../../../shared/copy/vi";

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
      expect(screen.getByText(COPY_VI.dashboard.checkinSuccess)).toBeTruthy();
    });
  });

  it("EmotionalCheckinCard blocks double-click while saving (only 1 request)", async () => {
    let resolveFetch!: (val: any) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    const saveBtn = screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i });
    fireEvent.click(saveBtn);
    fireEvent.click(saveBtn);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch({
      status: 200,
      json: async () => ({ success: true, data: { id: "chk-2" } }),
    });
    await waitFor(() => {
      expect(screen.getByText(COPY_VI.dashboard.checkinSuccess)).toBeTruthy();
    });
  });

  it("EmotionalCheckinCard reuses same Idempotency-Key when user retries after 500 error without editing", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 500,
        json: async () => ({
          success: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "Server error",
            request_id: "req-500",
            details: null,
            is_crisis_signal: false,
          },
        }),
      })
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({ success: true, data: { id: "chk-retry" } }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    const noteInput = screen.getByPlaceholderText(/Ghi chú nhanh/i) as HTMLInputElement;
    fireEvent.change(noteInput, { target: { value: "Ghi chú giữ lại khi lỗi" } });
    fireEvent.click(screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(COPY_VI.dashboard.checkinError);
    });
    expect(screen.queryByText(COPY_VI.dashboard.checkinSuccess)).toBeNull();
    expect(noteInput.value).toBe("Ghi chú giữ lại khi lỗi");

    fireEvent.click(screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const key1 = fetchMock.mock.calls[0][1].headers["Idempotency-Key"];
    const key2 = fetchMock.mock.calls[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBe(key1);
  });

  it("EmotionalCheckinCard reuses same Idempotency-Key on retry after network error then succeeds", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        status: 201,
        json: async () => ({ success: true, data: { id: "chk-net-ok" } }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    const saveBtn = screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(COPY_VI.dashboard.checkinError);
    });

    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(screen.getByText(COPY_VI.dashboard.checkinSuccess)).toBeTruthy();
    });

    const key1 = fetchMock.mock.calls[0][1].headers["Idempotency-Key"];
    const key2 = fetchMock.mock.calls[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBe(key1);
  });

  it("EmotionalCheckinCard locks save button after 201 and does not send extra request on click", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 201,
      json: async () => ({ success: true, data: { id: "chk-201" } }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    const saveBtn = screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(screen.getByText(COPY_VI.dashboard.checkinSuccess)).toBeTruthy();
    });

    expect((saveBtn as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(saveBtn);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("EmotionalCheckinCard generates a new Idempotency-Key when mood changes after network error", async () => {
    const fetchMock = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Network error"))
      .mockResolvedValueOnce({
        status: 201,
        json: async () => ({ success: true, data: { id: "chk-mood-changed" } }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(COPY_VI.dashboard.checkinError);
    });

    fireEvent.click(screen.getByText("tuyệt vời"));
    fireEvent.click(screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }));

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });

    const key1 = fetchMock.mock.calls[0][1].headers["Idempotency-Key"];
    const key2 = fetchMock.mock.calls[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key2).not.toBe(key1);
  });

  it("EmotionalCheckinCard shows checkinError and no success message on 422", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 422,
      json: async () => ({
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message: "Invalid input",
          request_id: "req-422",
          details: null,
          is_crisis_signal: false,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const queryClient = new QueryClient();
    render(
      <QueryClientProvider client={queryClient}>
        <EmotionalCheckinCard />
      </QueryClientProvider>
    );

    fireEvent.click(screen.getByRole("button", { name: /Lưu điểm danh cảm xúc/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(COPY_VI.dashboard.checkinError);
    });
    expect(screen.queryByText(COPY_VI.dashboard.checkinSuccess)).toBeNull();
  });

  it("CompanionPage sends two identical messages with distinct Idempotency-Keys", async () => {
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
    const form = input.closest("form")!;

    fireEvent.change(input, { target: { value: "Tin nhắn giống nhau" } });
    fireEvent.submit(form);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));

    fireEvent.change(input, { target: { value: "Tin nhắn giống nhau" } });
    fireEvent.submit(form);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));

    const key1 = fetchMock.mock.calls[0][1].headers["Idempotency-Key"];
    const key2 = fetchMock.mock.calls[1][1].headers["Idempotency-Key"];
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/ai/chat");
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key1).not.toBe(key2);
  });

  it("CompanionPage blocks double-submit while isTyping (only 1 request)", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    let resolveFetch!: (val: any) => void;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveFetch = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    const form = input.closest("form")!;

    fireEvent.change(input, { target: { value: "Đang gửi lần 1" } });
    fireEvent.submit(form);
    fireEvent.submit(form);

    expect(fetchMock).toHaveBeenCalledTimes(1);

    resolveFetch({
      status: 200,
      json: async () => ({
        success: true,
        data: { reply: "Xong", conversation_id: "conv_active", is_crisis_signal: false },
      }),
    });
    await waitFor(() => {
      expect(screen.getByText("Xong")).toBeTruthy();
    });
  });

  it("CompanionPage resets inFlightRef and isTyping in finally after 500 error so next message can be sent", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 500,
        json: async () => ({
          success: false,
          error: {
            code: "INTERNAL_ERROR",
            message: "Lỗi máy chủ",
            request_id: "req-ai-500",
            details: null,
            is_crisis_signal: false,
          },
        }),
      })
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          success: true,
          data: { reply: "Đã gửi được tin nhắn tiếp theo", conversation_id: "conv_active", is_crisis_signal: false },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    const form = input.closest("form")!;

    fireEvent.change(input, { target: { value: "Tin nhắn gây lỗi 500" } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(screen.getByText("Lỗi máy chủ")).toBeTruthy();
    });

    fireEvent.change(input, { target: { value: "Tin nhắn tiếp theo" } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Đã gửi được tin nhắn tiếp theo")).toBeTruthy();
    });

    const key1 = fetchMock.mock.calls[0][1].headers["Idempotency-Key"];
    const key2 = fetchMock.mock.calls[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key1).not.toBe(key2);
  });

  it("CompanionPage shows Vietnamese login prompt on 401 and does not auto-retry", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({
      status: 401,
      json: async () => ({
        success: false,
        error: {
          code: "AUTH_UNAUTHORIZED",
          message: "Unauthorized",
          request_id: "req-401",
          details: null,
          is_crisis_signal: false,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    fireEvent.change(input, { target: { value: "Chào AI" } });
    fireEvent.submit(input.closest("form")!);

    await waitFor(() => {
      expect(screen.getByText("Vui lòng đăng nhập để trò chuyện.")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
