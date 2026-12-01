// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";

const srcRoot = path.resolve(__dirname, "../..");

const mockArticles = [
  {
    id: "art-1",
    slug: "hieu-ve-cang-thang-hoc-duong",
    title: "Hiểu về căng thẳng học đường và cách cân bằng",
    body: "Căng thẳng học đường là phản ứng tự nhiên khi áp lực vượt quá khả năng thích nghi.\n\nBạn có thể bắt đầu bằng việc hít thở sâu và chia nhỏ mục tiêu mỗi ngày.",
    published_at: "2026-11-28T08:00:00Z",
  },
  {
    id: "art-2",
    slug: "ve-sinh-giac-ngu-lanh-manh",
    title: "Vệ sinh giấc ngủ lành mạnh cho tâm trí thư thái",
    body: "Giấc ngủ sâu giúp hệ thần kinh phục hồi cảm xúc.\n\nHạn chế màn hình xanh 45 phút trước khi đi ngủ.",
    published_at: "2026-11-25T10:30:00Z",
  },
];

const knowledgeMocks = vi.hoisted(() => ({
  listKnowledgeArticles: vi.fn(),
  getKnowledgeArticleBySlug: vi.fn(),
  estimateReadingMinutes: vi.fn(() => 2),
}));

const profileMocks = vi.hoisted(() => ({
  patchMyProfile: vi.fn(),
  changePassword: vi.fn(),
}));

const routerMocks = vi.hoisted(() => ({
  push: vi.fn(),
  params: { slug: "hieu-ve-cang-thang-hoc-duong" } as { slug: string },
}));

const authMocks = vi.hoisted(() => ({
  user: {
    id: "u-1",
    email: "an@example.com",
    fullName: "Nguyễn An",
    role: "USER" as const,
    isVerified: true,
    createdAt: "2026-11-01T00:00:00Z",
  },
  isAuthenticated: true,
  canApplyAsExpert: true,
  logout: vi.fn(),
  updateUserProfile: vi.fn(),
}));

vi.mock("@/lib/knowledgeApi", () => knowledgeMocks);
vi.mock("@/lib/profileApi", () => profileMocks);
vi.mock("@/features/auth/AuthContext", () => ({
  useAuth: () => authMocks,
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: routerMocks.push }),
  useParams: () => routerMocks.params,
}));

describe("Bước 2: Knowledge Library (/knowledge) & Real Profile API (/profile)", () => {
  afterEach(() => {
    cleanup();
  });

  beforeEach(() => {
    vi.clearAllMocks();
    routerMocks.params = { slug: "hieu-ve-cang-thang-hoc-duong" };
    knowledgeMocks.listKnowledgeArticles.mockResolvedValue(mockArticles);
    knowledgeMocks.getKnowledgeArticleBySlug.mockResolvedValue(mockArticles[0]);
    profileMocks.patchMyProfile.mockResolvedValue({
      id: "u-1",
      full_name: "Nguyễn Minh An",
      email_masked: "a***@example.com",
      avatar_url: null,
      birth_date: "1998-05-12",
      gender: "female",
      bio: "Yêu thích thiền và viết nhật ký.",
      role: "USER",
      is_verified: true,
    });
    profileMocks.changePassword.mockResolvedValue({
      message: "Mật khẩu đã được thay đổi. Vui lòng đăng nhập lại.",
    });
  });

  it("keeps knowledge & profile modules free of fetch(), localStorage, hardcoded hex colors, and shadow-glow", () => {
    const files = [
      "lib/knowledgeApi.ts",
      "lib/profileApi.ts",
      "app/knowledge/page.tsx",
      "app/knowledge/[slug]/page.tsx",
      "app/(protected)/profile/page.tsx",
    ];
    for (const rel of files) {
      const content = fs.readFileSync(path.join(srcRoot, rel), "utf-8");
      expect(content).not.toContain("fetch(");
      expect(content).not.toContain("localStorage");
      expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(content).not.toContain("shadow-glow");
    }
  });

  it("renders published articles on /knowledge and filters them by search query", async () => {
    const { default: KnowledgePage } = await import("../../app/knowledge/page");
    render(<KnowledgePage />);

    expect(
      await screen.findByText("Hiểu về căng thẳng học đường và cách cân bằng")
    ).toBeTruthy();
    expect(
      screen.getByText("Vệ sinh giấc ngủ lành mạnh cho tâm trí thư thái")
    ).toBeTruthy();

    const searchInput = screen.getByPlaceholderText(/Tìm kiếm bài viết/i);
    fireEvent.change(searchInput, { target: { value: "giấc ngủ" } });

    await waitFor(() => {
      expect(
        screen.queryByText("Hiểu về căng thẳng học đường và cách cân bằng")
      ).toBeNull();
    });
    expect(
      screen.getByText("Vệ sinh giấc ngủ lành mạnh cho tâm trí thư thái")
    ).toBeTruthy();
  });

  it("renders article details on /knowledge/[slug] and not-found state for unknown slug", async () => {
    const { default: KnowledgeDetailPage } = await import(
      "../../app/knowledge/[slug]/page"
    );
    const { unmount } = render(<KnowledgeDetailPage />);

    expect(
      await screen.findByText("Hiểu về căng thẳng học đường và cách cân bằng")
    ).toBeTruthy();
    expect(
      screen.getByText(/Căng thẳng học đường là phản ứng tự nhiên/i)
    ).toBeTruthy();

    unmount();

    routerMocks.params = { slug: "khong-ton-tai" };
    knowledgeMocks.getKnowledgeArticleBySlug.mockResolvedValueOnce(null);
    render(<KnowledgeDetailPage />);

    expect(await screen.findByText(/Không tìm thấy bài viết/i)).toBeTruthy();
  });

  it("submits real PATCH /me/profile from /profile and shows confirmation", async () => {
    const { default: ProfilePage } = await import(
      "../../app/(protected)/profile/page"
    );
    render(<ProfilePage />);

    const nameInput = screen.getByLabelText(/Họ và tên/i) as HTMLInputElement;
    fireEvent.change(nameInput, { target: { value: "Nguyễn Minh An" } });

    const bioInput = screen.getByLabelText(/Giới thiệu ngắn/i) as HTMLTextAreaElement;
    fireEvent.change(bioInput, {
      target: { value: "Yêu thích thiền và viết nhật ký." },
    });

    const saveBtn = screen.getByRole("button", { name: /Cập nhật hồ sơ/i });
    fireEvent.click(saveBtn);

    await waitFor(() => {
      expect(profileMocks.patchMyProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          full_name: "Nguyễn Minh An",
          bio: "Yêu thích thiền và viết nhật ký.",
        })
      );
    });
    expect(await screen.findByText(/Đã lưu hồ sơ thành công/i)).toBeTruthy();
  });

  it("validates password confirmation and submits POST /auth/change-password on /profile", async () => {
    const { default: ProfilePage } = await import(
      "../../app/(protected)/profile/page"
    );
    render(<ProfilePage />);

    const currentInput = screen.getByLabelText(/Mật khẩu hiện tại/i);
    const newInput = screen.getByLabelText(/^Mật khẩu mới/i);
    const confirmInput = screen.getByLabelText(/Xác nhận mật khẩu mới/i);
    const changeBtn = screen.getByRole("button", { name: /Đổi mật khẩu/i });

    fireEvent.change(currentInput, { target: { value: "OldPass123" } });
    fireEvent.change(newInput, { target: { value: "NewPass456" } });
    fireEvent.change(confirmInput, { target: { value: "Mismatch999" } });
    fireEvent.click(changeBtn);

    expect(
      await screen.findByText(/Xác nhận mật khẩu mới không khớp/i)
    ).toBeTruthy();
    expect(profileMocks.changePassword).not.toHaveBeenCalled();

    fireEvent.change(confirmInput, { target: { value: "NewPass456" } });
    fireEvent.click(changeBtn);

    await waitFor(() => {
      expect(profileMocks.changePassword).toHaveBeenCalledWith({
        current_password: "OldPass123",
        new_password: "NewPass456",
        confirm_password: "NewPass456",
      });
    });
    expect(
      await screen.findByText(/Mật khẩu đã được thay đổi/i)
    ).toBeTruthy();
  });
});
