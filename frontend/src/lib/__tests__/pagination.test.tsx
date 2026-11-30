// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockApiRequest = vi.fn();
const mockApiGet = vi.fn();

vi.mock("@/lib/apiClient", async () => {
  const actual = await vi.importActual<typeof import("@/lib/apiClient")>("@/lib/apiClient");
  return {
    ...actual,
    apiRequest: (...args: unknown[]) => mockApiRequest(...args),
    apiClient: {
      ...actual.apiClient,
      get: (...args: unknown[]) => mockApiGet(...args),
    },
  };
});

import { NotificationBell } from "@/components/layout/NotificationBell";
import { MemoryPanel } from "@/components/companion/MemoryPanel";
import { COPY_VI } from "../../../../shared/copy/vi";

const SRC_ROOT = path.resolve(__dirname, "../..");

function makeNotifications(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      id: `notif-${n}`,
      title: `Thông báo ${n}`,
      message: `Nội dung thông báo ${n}`,
      notification_type: "info",
      is_read: false,
      created_at: "2026-11-30T08:00:00Z",
    };
  });
}

function makeMemories(start: number, count: number) {
  return Array.from({ length: count }, (_, idx) => {
    const n = start + idx;
    return {
      id: `mem-${n}`,
      content: `Ghi nhớ số ${n}`,
      source_session_id: null,
      created_at: "2026-11-30T08:00:00Z",
      updated_at: "2026-11-30T08:00:00Z",
    };
  });
}

describe("Offset Pagination (usePaginatedList, NotificationBell, MemoryPanel)", () => {
  beforeEach(() => {
    mockApiRequest.mockReset();
    mockApiGet.mockReset();
  });

  afterEach(() => {
    cleanup();
  });

  it("has zero direct fetch(, zero localStorage, and zero hardcoded hex classes", () => {
    const files = [
      path.join(SRC_ROOT, "lib/usePaginatedList.ts"),
      path.join(SRC_ROOT, "components/layout/NotificationBell.tsx"),
      path.join(SRC_ROOT, "components/companion/MemoryPanel.tsx"),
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

  it("paginates NotificationBell via GET /api/v1/notifications?limit=20&offset=N, appends pages, and hides Load More on last page", async () => {
    mockApiRequest
      .mockResolvedValueOnce({
        items: makeNotifications(1, 20),
        total: 23,
        unread_count: 5,
        limit: 20,
        offset: 0,
      })
      .mockResolvedValueOnce({
        items: makeNotifications(21, 3),
        total: 23,
        unread_count: 5,
        limit: 20,
        offset: 20,
      });

    render(<NotificationBell />);

    fireEvent.click(screen.getByRole("button", { name: COPY_VI.notifications.bellLabel }));

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith("/api/v1/notifications?limit=20&offset=0");
    });

    expect(await screen.findByText("Thông báo 1")).toBeTruthy();
    const loadMoreBtn = screen.getByRole("button", { name: /Tải thêm/i });
    expect(loadMoreBtn).toBeTruthy();

    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(mockApiRequest).toHaveBeenCalledWith("/api/v1/notifications?limit=20&offset=20");
    });

    // Appended, not replaced
    expect(await screen.findByText("Thông báo 21")).toBeTruthy();
    expect(screen.getByText("Thông báo 1")).toBeTruthy();

    // Last page (< 20 items) hides Load More
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Tải thêm/i })).toBeNull();
    });
  });

  it("paginates MemoryPanel via GET /chat/memory?limit=20&offset=N, appends pages, and hides Load More on last page", async () => {
    mockApiGet
      .mockResolvedValueOnce({
        items: makeMemories(1, 20),
        total: 22,
        limit: 20,
        offset: 0,
      })
      .mockResolvedValueOnce({
        items: makeMemories(21, 2),
        total: 22,
        limit: 20,
        offset: 20,
      });

    render(<MemoryPanel />);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith("/chat/memory?limit=20&offset=0");
    });

    expect(await screen.findByText("Ghi nhớ số 1")).toBeTruthy();
    const loadMoreBtn = screen.getByRole("button", { name: /Tải thêm/i });
    expect(loadMoreBtn).toBeTruthy();

    fireEvent.click(loadMoreBtn);

    await waitFor(() => {
      expect(mockApiGet).toHaveBeenCalledWith("/chat/memory?limit=20&offset=20");
    });

    // Appended, not replaced
    expect(await screen.findByText("Ghi nhớ số 21")).toBeTruthy();
    expect(screen.getByText("Ghi nhớ số 1")).toBeTruthy();

    // Last page (< 20 items) hides Load More
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: /Tải thêm/i })).toBeNull();
    });
  });
});
