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
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (String(url).includes("/dashboard/checkin/today")) {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { checkins_today: [], next_allowed_at: null, can_checkin: true },
          }),
        };
      }
      return {
        status: 201,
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
      };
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

    const getPostCalls = () =>
      fetchMock.mock.calls.filter(
        ([u, i]) => String(u) === "/api/v1/dashboard/checkin" && i?.method === "POST"
      );

    await waitFor(() => {
      expect(getPostCalls()).toHaveLength(1);
    });

    const [url, init] = getPostCalls()[0];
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
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (String(url).includes("/dashboard/checkin/today")) {
        return Promise.resolve({
          status: 200,
          json: async () => ({
            success: true,
            data: { checkins_today: [], next_allowed_at: null, can_checkin: true },
          }),
        });
      }
      return new Promise((resolve) => {
        resolveFetch = resolve;
      });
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
    fireEvent.click(saveBtn);

    const postCalls = fetchMock.mock.calls.filter(
      ([u, i]) => String(u) === "/api/v1/dashboard/checkin" && i?.method === "POST"
    );
    expect(postCalls).toHaveLength(1);

    resolveFetch({
      status: 201,
      json: async () => ({ success: true, data: { id: "chk-2" } }),
    });
    await waitFor(() => {
      expect(screen.getByText(COPY_VI.dashboard.checkinSuccess)).toBeTruthy();
    });
  });

  it("EmotionalCheckinCard reuses same Idempotency-Key when user retries after 500 error without editing", async () => {
    let postAttempt = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes("/dashboard/checkin/today")) {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { checkins_today: [], next_allowed_at: null, can_checkin: true },
          }),
        };
      }
      postAttempt += 1;
      if (postAttempt === 1) {
        return {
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
        };
      }
      return {
        status: 201,
        json: async () => ({ success: true, data: { id: "chk-retry" } }),
      };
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

    const getPostCalls = () =>
      fetchMock.mock.calls.filter(
        ([u, i]) => String(u) === "/api/v1/dashboard/checkin" && i?.method === "POST"
      );

    await waitFor(() => {
      expect(getPostCalls()).toHaveLength(2);
    });

    const key1 = getPostCalls()[0][1].headers["Idempotency-Key"];
    const key2 = getPostCalls()[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBe(key1);
  });

  it("EmotionalCheckinCard reuses same Idempotency-Key on retry after network error then succeeds", async () => {
    let postAttempt = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes("/dashboard/checkin/today")) {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { checkins_today: [], next_allowed_at: null, can_checkin: true },
          }),
        };
      }
      postAttempt += 1;
      if (postAttempt === 1) {
        throw new TypeError("Failed to fetch");
      }
      return {
        status: 201,
        json: async () => ({ success: true, data: { id: "chk-net-ok" } }),
      };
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

    const getPostCalls = () =>
      fetchMock.mock.calls.filter(
        ([u, i]) => String(u) === "/api/v1/dashboard/checkin" && i?.method === "POST"
      );

    await waitFor(() => {
      expect(getPostCalls()).toHaveLength(2);
      expect(screen.getByText(COPY_VI.dashboard.checkinSuccess)).toBeTruthy();
    });

    const key1 = getPostCalls()[0][1].headers["Idempotency-Key"];
    const key2 = getPostCalls()[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBe(key1);
  });

  it("EmotionalCheckinCard locks save button after 201 and does not send extra request on click", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes("/dashboard/checkin/today")) {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { checkins_today: [], next_allowed_at: null, can_checkin: true },
          }),
        };
      }
      return {
        status: 201,
        json: async () => ({ success: true, data: { id: "chk-201" } }),
      };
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
    const postCalls = fetchMock.mock.calls.filter(
      ([u, i]) => String(u) === "/api/v1/dashboard/checkin" && i?.method === "POST"
    );
    expect(postCalls).toHaveLength(1);
  });

  it("EmotionalCheckinCard generates a new Idempotency-Key when mood changes after network error", async () => {
    let postAttempt = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (String(url).includes("/dashboard/checkin/today")) {
        return {
          status: 200,
          json: async () => ({
            success: true,
            data: { checkins_today: [], next_allowed_at: null, can_checkin: true },
          }),
        };
      }
      postAttempt += 1;
      if (postAttempt === 1) {
        throw new TypeError("Network error");
      }
      return {
        status: 201,
        json: async () => ({ success: true, data: { id: "chk-mood-changed" } }),
      };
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

    const getPostCalls = () =>
      fetchMock.mock.calls.filter(
        ([u, i]) => String(u) === "/api/v1/dashboard/checkin" && i?.method === "POST"
      );

    await waitFor(() => {
      expect(getPostCalls()).toHaveLength(2);
    });

    const key1 = getPostCalls()[0][1].headers["Idempotency-Key"];
    const key2 = getPostCalls()[1][1].headers["Idempotency-Key"];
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
    const openSession = {
      id: "sess_active",
      title: "Phiên tâm sự",
      mode: "counsel",
      status: "open",
      started_at: "2026-11-29T09:00:00Z",
      closed_at: null,
    };
    let msgCounter = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions/sess_active/messages") && method === "POST") {
        msgCounter += 1;
        return {
          status: 201,
          headers: new Headers(),
          json: async () => ({
            success: true,
            data: {
              session_id: "sess_active",
              title: "Phiên tâm sự",
              user_message: {
                id: `u_${msgCounter}`,
                sender_type: "user",
                content: "Tin nhắn giống nhau",
                is_crisis_flag: false,
                created_at: "2026-11-29T09:01:00Z",
              },
              companion_message: {
                id: `c_${msgCounter}`,
                sender_type: "companion",
                content: "Mình đang lắng nghe bạn đây.",
                is_crisis_flag: false,
                created_at: "2026-11-29T09:01:01Z",
              },
              is_crisis_signal: false,
            },
          }),
        };
      }
      if (url.includes("/chat/sessions/sess_active") && method === "GET") {
        return {
          status: 200,
          headers: new Headers(),
          json: async () => ({ success: true, data: { ...openSession, messages: [] } }),
        };
      }
      return {
        status: 200,
        headers: new Headers(),
        json: async () => ({
          success: true,
          data: { items: [openSession], total: 1, limit: 20, offset: 0 },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    await waitFor(() => expect(screen.getByText("Phiên tâm sự")).toBeTruthy());

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    const form = input.closest("form")!;

    fireEvent.change(input, { target: { value: "Tin nhắn giống nhau" } });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([u, o]) =>
          String(u).includes("/messages") && (o?.method || "GET") === "POST"
        )
      ).toHaveLength(1)
    );

    fireEvent.change(input, { target: { value: "Tin nhắn giống nhau" } });
    fireEvent.submit(form);
    await waitFor(() =>
      expect(
        fetchMock.mock.calls.filter(([u, o]) =>
          String(u).includes("/messages") && (o?.method || "GET") === "POST"
        )
      ).toHaveLength(2)
    );

    const postCalls = fetchMock.mock.calls.filter(
      ([u, o]) => String(u).includes("/messages") && (o?.method || "GET") === "POST"
    );
    const key1 = postCalls[0][1].headers["Idempotency-Key"];
    const key2 = postCalls[1][1].headers["Idempotency-Key"];
    expect(postCalls[0][0]).toBe("/api/v1/chat/sessions/sess_active/messages");
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key1).not.toBe(key2);
  });

  it("CompanionPage blocks double-submit while isTyping (only 1 request)", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const openSession = {
      id: "sess_active",
      title: "Phiên tâm sự",
      mode: "counsel",
      status: "open",
      started_at: "2026-11-29T09:00:00Z",
      closed_at: null,
    };
    let resolveMessage!: (val: any) => void;
    const fetchMock = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions/sess_active/messages") && method === "POST") {
        return new Promise((resolve) => {
          resolveMessage = resolve;
        });
      }
      if (url.includes("/chat/sessions/sess_active") && method === "GET") {
        return Promise.resolve({
          status: 200,
          headers: new Headers(),
          json: async () => ({ success: true, data: { ...openSession, messages: [] } }),
        });
      }
      return Promise.resolve({
        status: 200,
        headers: new Headers(),
        json: async () => ({
          success: true,
          data: { items: [openSession], total: 1, limit: 20, offset: 0 },
        }),
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);
    await waitFor(() => expect(screen.getByText("Phiên tâm sự")).toBeTruthy());

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    const form = input.closest("form")!;

    fireEvent.change(input, { target: { value: "Đang gửi lần 1" } });
    fireEvent.submit(form);
    fireEvent.submit(form);

    const postCalls = fetchMock.mock.calls.filter(
      ([u, o]) => String(u).includes("/messages") && (o?.method || "GET") === "POST"
    );
    expect(postCalls).toHaveLength(1);

    resolveMessage({
      status: 201,
      headers: new Headers(),
      json: async () => ({
        success: true,
        data: {
          session_id: "sess_active",
          title: "Phiên tâm sự",
          user_message: {
            id: "u1",
            sender_type: "user",
            content: "Đang gửi lần 1",
            is_crisis_flag: false,
            created_at: "2026-11-29T09:01:00Z",
          },
          companion_message: {
            id: "c1",
            sender_type: "companion",
            content: "Xong",
            is_crisis_flag: false,
            created_at: "2026-11-29T09:01:01Z",
          },
          is_crisis_signal: false,
        },
      }),
    });
    await waitFor(() => {
      expect(screen.getByText("Xong")).toBeTruthy();
    });
  });

  it("CompanionPage resets inFlightRef and isTyping in finally after 500 error so next message can be sent", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const openSession = {
      id: "sess_active",
      title: "Phiên tâm sự",
      mode: "counsel",
      status: "open",
      started_at: "2026-11-29T09:00:00Z",
      closed_at: null,
    };
    let postAttempt = 0;
    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions/sess_active/messages") && method === "POST") {
        postAttempt += 1;
        if (postAttempt === 1) {
          return {
            status: 500,
            headers: new Headers(),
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
          };
        }
        return {
          status: 201,
          headers: new Headers(),
          json: async () => ({
            success: true,
            data: {
              session_id: "sess_active",
              title: "Phiên tâm sự",
              user_message: {
                id: "u2",
                sender_type: "user",
                content: "Tin nhắn tiếp theo",
                is_crisis_flag: false,
                created_at: "2026-11-29T09:02:00Z",
              },
              companion_message: {
                id: "c2",
                sender_type: "companion",
                content: "Đã gửi được tin nhắn tiếp theo",
                is_crisis_flag: false,
                created_at: "2026-11-29T09:02:01Z",
              },
              is_crisis_signal: false,
            },
          }),
        };
      }
      if (url.includes("/chat/sessions/sess_active") && method === "GET") {
        return {
          status: 200,
          headers: new Headers(),
          json: async () => ({ success: true, data: { ...openSession, messages: [] } }),
        };
      }
      return {
        status: 200,
        headers: new Headers(),
        json: async () => ({
          success: true,
          data: { items: [openSession], total: 1, limit: 20, offset: 0 },
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);
    await waitFor(() => expect(screen.getByText("Phiên tâm sự")).toBeTruthy());

    const input = screen.getByPlaceholderText(/Tâm sự cùng Mind Trace AI/i);
    const form = input.closest("form")!;

    fireEvent.change(input, { target: { value: "Tin nhắn gây lỗi 500" } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText("Lỗi máy chủ")).toBeTruthy();
    });

    fireEvent.change(input, { target: { value: "Tin nhắn tiếp theo" } });
    fireEvent.submit(form);

    await waitFor(() => {
      expect(screen.getByText("Đã gửi được tin nhắn tiếp theo")).toBeTruthy();
    });

    const postCalls = fetchMock.mock.calls.filter(
      ([u, o]) => String(u).includes("/messages") && (o?.method || "GET") === "POST"
    );
    expect(postCalls).toHaveLength(2);
    const key1 = postCalls[0][1].headers["Idempotency-Key"];
    const key2 = postCalls[1][1].headers["Idempotency-Key"];
    expect(key1).toBeTruthy();
    expect(key2).toBeTruthy();
    expect(key1).not.toBe(key2);
  });

  it("CompanionPage shows Vietnamese login prompt on 401 and does not auto-retry", async () => {
    Element.prototype.scrollIntoView = vi.fn();
    const fetchMock = vi.fn().mockResolvedValue({
      status: 401,
      headers: new Headers(),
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

    await waitFor(() => {
      expect(screen.getByText("Vui lòng đăng nhập để trò chuyện.")).toBeTruthy();
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});
