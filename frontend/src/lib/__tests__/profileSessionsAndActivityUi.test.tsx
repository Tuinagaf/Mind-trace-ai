// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import fs from "node:fs";
import path from "node:path";

const mockListAuthSessions = vi.fn();
const mockRevokeAuthSession = vi.fn();
const mockRevokeOtherSessions = vi.fn();
const mockListMyCommunityPosts = vi.fn();
const mockListMyCommunityComments = vi.fn();
const mockToggleMyPostVisibility = vi.fn();

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/accountActivityApi", () => ({
  listAuthSessions: () => mockListAuthSessions(),
  revokeAuthSession: (familyId: string) => mockRevokeAuthSession(familyId),
  revokeOtherSessions: () => mockRevokeOtherSessions(),
  listMyCommunityPosts: (limit?: number) => mockListMyCommunityPosts(limit),
  listMyCommunityComments: (limit?: number) =>
    mockListMyCommunityComments(limit),
  toggleMyPostVisibility: (postId: string, isHidden: boolean) =>
    mockToggleMyPostVisibility(postId, isHidden),
}));

import { ProfileSessionsSection } from "@/components/profile/ProfileSessionsSection";
import { ProfileCommunityActivitySection } from "@/components/profile/ProfileCommunityActivitySection";

describe("ProfileSessionsSection & ProfileCommunityActivitySection (Đợt 5)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders current session badge WITHOUT a revoke button and allows revoking other sessions", async () => {
    mockListAuthSessions.mockResolvedValue([
      {
        family_id: "fam-current",
        platform: "web",
        created_at: "2026-12-02T01:00:00+00:00",
        expires_at: "2026-12-16T01:00:00+00:00",
        is_current: true,
      },
      {
        family_id: "fam-other",
        platform: "ios",
        created_at: "2026-12-01T10:00:00+00:00",
        expires_at: "2026-12-15T10:00:00+00:00",
        is_current: false,
      },
    ]);
    mockRevokeAuthSession.mockResolvedValue({
      family_id: "fam-other",
      revoked: true,
    });

    render(<ProfileSessionsSection />);

    expect(await screen.findByText("Thiết bị hiện tại")).toBeTruthy();
    // Only 1 per-device revoke button exists (for fam-other, NEVER for fam-current)
    const revokeButtons = screen.getAllByRole("button", {
      name: "Đăng xuất thiết bị này",
    });
    expect(revokeButtons).toHaveLength(1);

    fireEvent.click(revokeButtons[0]);

    await waitFor(() => {
      expect(mockRevokeAuthSession).toHaveBeenCalledWith("fam-other");
    });
    await waitFor(() => {
      expect(screen.queryByText("Ứng dụng iOS")).toBeNull();
    });
    expect(screen.getByText("Thiết bị hiện tại")).toBeTruthy();
  });

  it("supports revoking all other sessions in one action", async () => {
    mockListAuthSessions.mockResolvedValue([
      {
        family_id: "fam-current",
        platform: "web",
        created_at: "2026-12-02T01:00:00+00:00",
        expires_at: "2026-12-16T01:00:00+00:00",
        is_current: true,
      },
      {
        family_id: "fam-other-1",
        platform: "android",
        created_at: "2026-12-01T10:00:00+00:00",
        expires_at: "2026-12-15T10:00:00+00:00",
        is_current: false,
      },
    ]);
    mockRevokeOtherSessions.mockResolvedValue({ revoked_count: 1 });

    render(<ProfileSessionsSection />);

    const revokeOthersBtn = await screen.findByRole("button", {
      name: /Đăng xuất khỏi tất cả thiết bị khác/i,
    });
    fireEvent.click(revokeOthersBtn);

    await waitFor(() => {
      expect(mockRevokeOtherSessions).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.queryByText("Ứng dụng Android")).toBeNull();
    });
  });

  it("renders authored posts with hide toggle and switches to authored comments tab", async () => {
    mockListMyCommunityPosts.mockResolvedValue([
      {
        id: "post-1",
        title: "Nhật ký buổi tối",
        content: "Mình đã thử thở sâu 5 phút trước khi ngủ.",
        topic_code: "talk",
        is_anonymous: true,
        is_hidden: false,
        likes_count: 3,
        comments_count: 1,
        created_at: "2026-12-02T01:00:00+00:00",
      },
    ]);
    mockListMyCommunityComments.mockResolvedValue([
      {
        id: "cmt-1",
        post_id: "post-1",
        post_title: "Nhật ký buổi tối",
        content: "Cảm ơn mọi người đã chia sẻ kinh nghiệm!",
        is_anonymous: false,
        created_at: "2026-12-02T01:05:00+00:00",
      },
    ]);
    mockToggleMyPostVisibility.mockResolvedValue({
      id: "post-1",
      is_hidden: true,
    });

    render(<ProfileCommunityActivitySection />);

    expect(await screen.findByText("Nhật ký buổi tối")).toBeTruthy();

    const hideBtn = screen.getByRole("button", { name: /Ẩn bài/i });
    fireEvent.click(hideBtn);

    await waitFor(() => {
      expect(mockToggleMyPostVisibility).toHaveBeenCalledWith("post-1", true);
    });
    expect(await screen.findByText("Đang ẩn")).toBeTruthy();

    const commentsTab = screen.getByRole("tab", {
      name: /Bình luận đã viết/i,
    });
    fireEvent.click(commentsTab);

    expect(
      await screen.findByText("Cảm ơn mọi người đã chia sẻ kinh nghiệm!")
    ).toBeTruthy();
  });

  it("preserves Calm Wellness UI hygiene (no fetch, no localStorage, no hardcoded hex, no shadow-glow)", () => {
    const files = [
      path.resolve(
        __dirname,
        "../../components/profile/ProfileSessionsSection.tsx"
      ),
      path.resolve(
        __dirname,
        "../../components/profile/ProfileCommunityActivitySection.tsx"
      ),
    ];
    for (const filePath of files) {
      const src = fs.readFileSync(filePath, "utf-8");
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("localStorage");
      expect(src).not.toContain("shadow-glow");
      expect(src).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });
});
