// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useParams: () => ({ postId: "post-101" }),
}));

import CompanionPage from "@/app/(protected)/companion/page";
import CommunityPostDetailPage from "@/app/(protected)/community/[postId]/page";
import CommunityPage from "@/app/(protected)/community/page";

function makeOk(data: unknown, status = 200) {
  return {
    status,
    headers: new Headers(),
    json: async () => ({ success: true, data }),
  };
}

describe("Fix: companion session sync, community comments load, and debounced server search", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("re-syncs counsel session list from GET /api/v1/chat/sessions?mode=counsel after creating a new session and renders both old and new sessions", async () => {
    Element.prototype.scrollIntoView = vi.fn();

    const oldSession = {
      id: "sess-old",
      title: "Phiên cũ hôm qua",
      mode: "counsel",
      status: "open",
      started_at: "2026-11-28T10:00:00Z",
      closed_at: null,
    };
    const oldSessionClosed = {
      ...oldSession,
      status: "closed",
      closed_at: "2026-11-29T10:00:00Z",
    };
    const newSession = {
      id: "sess-new",
      title: "Phiên mới từ server",
      mode: "counsel",
      status: "open",
      started_at: "2026-11-29T10:00:00Z",
      closed_at: null,
    };

    let created = false;
    let listGetCalls = 0;

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.includes("/chat/sessions?mode=counsel") && method === "GET") {
        listGetCalls += 1;
        const items = created ? [newSession, oldSessionClosed] : [oldSession];
        return makeOk({ items, total: items.length, limit: 20, offset: 0 });
      }
      if (url.endsWith("/chat/sessions") && method === "POST") {
        created = true;
        // Trả về title rỗng từ POST để kiểm chứng UI thật sự lấy dữ liệu đồng bộ từ GET list
        return makeOk({ ...newSession, title: "" }, 201);
      }
      if (url.includes("/chat/sessions/sess-old") && method === "GET") {
        return makeOk({ ...oldSession, messages: [] });
      }
      if (url.includes("/chat/sessions/sess-new") && method === "GET") {
        return makeOk({ ...newSession, messages: [] });
      }
      return makeOk({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CompanionPage />);

    await waitFor(() => {
      expect(screen.getByText("Phiên cũ hôm qua")).toBeTruthy();
    });
    expect(listGetCalls).toBe(1);

    fireEvent.click(screen.getByRole("button", { name: /Phiên mới/i }));

    await waitFor(() => {
      expect(listGetCalls).toBeGreaterThanOrEqual(2);
      expect(screen.getByText("Phiên mới từ server")).toBeTruthy();
      expect(screen.getByText("Phiên cũ hôm qua")).toBeTruthy();
    });
  });

  it("loads comment tree from GET /api/v1/community/posts/{id}/comments on /community/[postId] mount", async () => {
    const post = {
      id: "post-101",
      title: "Chia sẻ một ngày bình yên",
      content: "Hôm nay mình đi bộ 20 phút và thấy nhẹ nhàng hơn.",
      topic_code: "self_care",
      author_name: "Người ẩn danh #A1B2",
      anonymous_label: "Người ẩn danh #A1B2",
      is_anonymous: true,
      likes_count: 2,
      comments_count: 2,
      created_at: "2026-11-29T08:00:00Z",
    };
    const commentsTree = [
      {
        id: "cmt-1",
        post_id: "post-101",
        parent_id: null,
        depth: 0,
        author_label: "Người ẩn danh #C3D4",
        is_anonymous: true,
        content: "Bình luận cũ vẫn còn sau khi F5",
        created_at: "2026-11-29T08:10:00Z",
      },
      {
        id: "cmt-2",
        post_id: "post-101",
        parent_id: "cmt-1",
        depth: 1,
        author_label: "Người ẩn danh #E5F6",
        is_anonymous: true,
        content: "Phản hồi lồng nhau cấp 1",
        created_at: "2026-11-29T08:15:00Z",
      },
    ];

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.endsWith("/community/posts/post-101/comments") && method === "GET") {
        return makeOk(commentsTree);
      }
      if (url.endsWith("/community/posts/post-101/reactions") && method === "GET") {
        return makeOk({ post_id: "post-101", counts: { empathy: 1, listen: 1, encourage: 0 } });
      }
      if (url.endsWith("/community/posts/post-101") && method === "GET") {
        return makeOk(post);
      }
      if (url.includes("/community/posts?") && method === "GET") {
        return makeOk([post]);
      }
      if (url.includes("/community/saved") && method === "GET") {
        return makeOk([]);
      }
      return makeOk({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CommunityPostDetailPage />);

    await waitFor(() => {
      expect(screen.getByText("Bình luận cũ vẫn còn sau khi F5")).toBeTruthy();
      expect(screen.getByText("Phản hồi lồng nhau cấp 1")).toBeTruthy();
    });

    expect(
      fetchMock.mock.calls.some(
        ([u, o]) =>
          String(u).endsWith("/api/v1/community/posts/post-101/comments") &&
          ((o?.method || "GET").toUpperCase() === "GET")
      )
    ).toBe(true);
  });

  it("sends search query param to GET /api/v1/community/posts?search=... with 300ms debounce", async () => {
    const fetchMock = vi.fn().mockImplementation(async (url: string) => {
      if (url.includes("search=")) {
        return makeOk([
          {
            id: "post-search-1",
            title: "Cách ngủ ngon hơn",
            content: "Mình tập thở trước khi ngủ.",
            topic_code: "sleep",
            author_name: "Người ẩn danh #1111",
            anonymous_label: "Người ẩn danh #1111",
            is_anonymous: true,
            likes_count: 1,
            comments_count: 0,
            created_at: "2026-11-29T09:00:00Z",
          },
        ]);
      }
      return makeOk([]);
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<CommunityPage />);

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalled();
    });

    const searchInput = screen.getByPlaceholderText(/Tìm theo tiêu đề hoặc nội dung/i);
    fireEvent.change(searchInput, { target: { value: "ngủ ngon" } });

    // Ngay lập tức chưa gọi search (debounce 300ms)
    const immediateSearchCalls = fetchMock.mock.calls.filter(([u]) =>
      String(u).includes("search=")
    );
    expect(immediateSearchCalls.length).toBe(0);

    await waitFor(
      () => {
        const searchCall = fetchMock.mock.calls.find(([u]) => {
          const s = String(u);
          return s.includes("/api/v1/community/posts?") && s.includes("search=");
        });
        expect(searchCall).toBeTruthy();
        const urlObj = new URL(String(searchCall![0]), "http://localhost");
        expect(urlObj.searchParams.get("search")).toBe("ngủ ngon");
      },
      { timeout: 1500 }
    );
  });
});
