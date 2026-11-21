// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

const mockGet = vi.fn();
const mockPost = vi.fn();
const mockPatch = vi.fn();
const mockDelete = vi.fn();

vi.mock("@/lib/apiClient", () => ({
  apiClient: {
    get: (...args: any[]) => mockGet(...args),
    post: (...args: any[]) => mockPost(...args),
    patch: (...args: any[]) => mockPatch(...args),
    delete: (...args: any[]) => mockDelete(...args),
  },
  ApiError: class ApiError extends Error {
    is_crisis_signal = false;
  },
}));

vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => ({ status: "authenticated", user: { id: "u1", email: "demo@mindtrace.ai" } }),
}));

vi.mock("@/components/common/CrisisAlertModal", () => ({
  CrisisAlertModal: () => null,
}));

import JournalPage from "../page";

const SERVER_UUID = "11111111-2222-4333-8444-555555555555";

describe("JournalPage server ID usage", () => {
  beforeEach(() => {
    cleanup();
    vi.clearAllMocks();
    mockGet.mockResolvedValue({ items: [], next_cursor: null });
    mockPost.mockResolvedValue({
      id: SERVER_UUID,
      title: "Tiêu đề test",
      content: "Nội dung test",
      mood_tag: "Bình yên",
      mood_score: 4,
      tags: ["Nhật ký"],
      is_private: true,
      created_at: "2026-11-21T10:00:00Z",
      updated_at: "2026-11-21T10:00:00Z",
    });
    mockPatch.mockResolvedValue({ id: SERVER_UUID });
    mockDelete.mockResolvedValue(undefined);
    vi.stubGlobal("confirm", () => true);
  });

  it("test_created_entry_uses_server_id: bản ghi sau POST dùng UUID từ server, không có tiền tố j_", async () => {
    const { container } = render(<JournalPage />);
    fireEvent.click(screen.getByText("Viết nhật ký mới"));
    fireEvent.change(container.querySelector("form input[type='text']")!, { target: { value: "Tiêu đề test" } });
    fireEvent.change(container.querySelector("form textarea")!, { target: { value: "Nội dung test" } });
    fireEvent.click(screen.getByText("Xuất bản bài viết"));

    await waitFor(() => expect(mockPost).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByText("Tiêu đề test")).toBeTruthy());

    // Bấm xóa để kiểm tra ID đang giữ trong state
    fireEvent.click(screen.getAllByTitle("Xóa bài")[0]);
    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(`/journals/${SERVER_UUID}`));
  });

  it("test_delete_uses_server_id: DELETE gửi đúng /journals/<UUID>", async () => {
    const { container } = render(<JournalPage />);
    fireEvent.click(screen.getByText("Viết nhật ký mới"));
    fireEvent.change(container.querySelector("form input[type='text']")!, { target: { value: "Tiêu đề test" } });
    fireEvent.change(container.querySelector("form textarea")!, { target: { value: "Nội dung test" } });
    fireEvent.click(screen.getByText("Xuất bản bài viết"));

    await waitFor(() => expect(screen.getByText("Tiêu đề test")).toBeTruthy());
    fireEvent.click(screen.getAllByTitle("Xóa bài")[0]);

    await waitFor(() => expect(mockDelete).toHaveBeenCalledWith(`/journals/${SERVER_UUID}`));
  });

  it("test_edit_uses_server_id: PATCH dùng đúng UUID", async () => {
    const { container } = render(<JournalPage />);
    fireEvent.click(screen.getByText("Viết nhật ký mới"));
    fireEvent.change(container.querySelector("form input[type='text']")!, { target: { value: "Tiêu đề test" } });
    fireEvent.change(container.querySelector("form textarea")!, { target: { value: "Nội dung test" } });
    fireEvent.click(screen.getByText("Xuất bản bài viết"));

    await waitFor(() => expect(screen.getByText("Tiêu đề test")).toBeTruthy());
    fireEvent.click(screen.getAllByTitle("Chỉnh sửa")[0]);
    fireEvent.change(container.querySelector("form input[type='text']")!, { target: { value: "Tiêu đề đã sửa" } });
    fireEvent.click(container.querySelector("form button[type='submit']")!);

    await waitFor(() => expect(mockPatch).toHaveBeenCalledWith(`/journals/${SERVER_UUID}`, expect.any(Object)));
  });

  it("test_no_temp_id_prefix_in_src: không còn 'j_' + Date.now() trong frontend/src", () => {
    const journalPagePath = path.resolve(process.cwd(), "src/app/(protected)/journal/page.tsx");
    const content = fs.readFileSync(journalPagePath, "utf8");
    expect(content).not.toContain('"j_" + Date.now()');
  });
});
