import { describe, it, expect, vi, afterEach } from "vitest";
import { apiClient, ApiError } from "@/lib/apiClient";
import { loadMoreJournalsWithCursorFallback } from "@/features/journal/journalPagination";

describe("apiClient & cursor fallback", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("unwraps success envelope and returns data", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({
        success: true,
        data: { id: "u1", email: "test@example.com" },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await apiClient.get<{ id: string; email: string }>("/auth/me");
    expect(result).toEqual({ id: "u1", email: "test@example.com" });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/v1/auth/me",
      expect.objectContaining({ method: "GET" })
    );
  });

  it("throws ApiError with code, request_id, and is_crisis_signal on error envelope", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      status: 422,
      json: async () => ({
        success: false,
        error: {
          code: "CRISIS_DETECTED",
          message: "Phát hiện dấu hiệu khủng hoảng.",
          request_id: "req-abc-123",
          details: [{ field: "content", reason: "crisis" }],
          is_crisis_signal: true,
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    try {
      await apiClient.post("/journals", { title: "test" });
      expect.unreachable("Should have thrown ApiError");
    } catch (err) {
      expect(err).toBeInstanceOf(ApiError);
      const apiErr = err as ApiError;
      expect(apiErr.status).toBe(422);
      expect(apiErr.code).toBe("CRISIS_DETECTED");
      expect(apiErr.request_id).toBe("req-abc-123");
      expect(apiErr.is_crisis_signal).toBe(true);
      expect(apiErr.details).toEqual([{ field: "content", reason: "crisis" }]);
    }
  });

  it("reloads first page when cursor returns BAD_REQUEST (400)", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        status: 400,
        json: async () => ({
          success: false,
          error: {
            code: "BAD_REQUEST",
            message: "Con trỏ phân trang không hợp lệ.",
            request_id: "req-400",
            details: null,
            is_crisis_signal: false,
          },
        }),
      })
      .mockResolvedValueOnce({
        status: 200,
        json: async () => ({
          success: true,
          data: [
            {
              id: "j-1",
              title: "First page item",
              content: "Hello",
              mood_score: 4,
              mood_tag: "Thư thái",
              tags: [],
              is_private: true,
              created_at: "2026-11-20T10:00:00Z",
              updated_at: "2026-11-20T10:00:00Z",
            },
          ],
          meta: { next_cursor: "fresh-cursor-2" },
        }),
      });
    vi.stubGlobal("fetch", fetchMock);

    const res = await loadMoreJournalsWithCursorFallback("expired-cursor-1", (cursor) =>
      apiClient.getWithMeta<any[]>(
        cursor ? `/journals?limit=20&cursor=${encodeURIComponent(cursor)}` : "/journals?limit=20"
      )
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      "/api/v1/journals?limit=20&cursor=expired-cursor-1",
      expect.objectContaining({ method: "GET" })
    );
    expect(fetchMock).toHaveBeenNthCalledWith(
      2,
      "/api/v1/journals?limit=20",
      expect.objectContaining({ method: "GET" })
    );
    expect(res.refreshed).toBe(true);
    expect(res.entries).toHaveLength(1);
    expect(res.entries[0].id).toBe("j-1");
    expect(res.nextCursor).toBe("fresh-cursor-2");
  });
});
