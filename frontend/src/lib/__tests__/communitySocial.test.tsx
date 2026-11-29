// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

describe("Community Social Feed, Detail & Nested Comments", () => {
  it("uses apiRequest/apiClient without direct fetch() or hardcoded hex colors", () => {
    const files = [
      "app/(protected)/community/page.tsx",
      "app/(protected)/community/[postId]/page.tsx",
      "components/community/CommentTree.tsx",
      "components/community/communityUtils.ts",
    ];
    for (const rel of files) {
      const fullPath = path.join(srcRoot, rel);
      expect(fs.existsSync(fullPath), `Missing file ${rel}`).toBe(true);
      const src = fs.readFileSync(fullPath, "utf-8");
      expect(src).not.toContain("fetch(");
      expect(src).not.toMatch(/(?:bg|text|border)-\[#/);
      expect(src).not.toContain("localStorage");
    }
  });

  it("requires topic selection, has top Create Post CTA, and never exposes reactor user lists", () => {
    const feedSrc = fs.readFileSync(
      path.join(srcRoot, "app/(protected)/community/page.tsx"),
      "utf-8"
    );
    expect(feedSrc).toContain("topic_code");
    expect(feedSrc).toContain("sort=popular");
    expect(feedSrc).toContain("/api/v1/community/saved");
    expect(feedSrc).toContain("/reactions");
    expect(feedSrc).toContain("/save");
    expect(feedSrc).not.toMatch(/reactors|reacted_users|reactor_list/);
  });

  it("validates image size <= 2 MB and allowed types client-side", async () => {
    const utils = await import("../../components/community/communityUtils");
    expect(typeof utils.validateCommunityImageFile).toBe("function");

    const okFile = new File([new Uint8Array(1024)], "photo.png", { type: "image/png" });
    expect(utils.validateCommunityImageFile(okFile)).toBeNull();

    const bigFile = new File([new Uint8Array(2 * 1024 * 1024 + 10)], "big.png", {
      type: "image/png",
    });
    expect(utils.validateCommunityImageFile(bigFile)).not.toBeNull();

    const badType = new File(["hello"], "doc.txt", { type: "text/plain" });
    expect(utils.validateCommunityImageFile(badType)).not.toBeNull();
  });

  it("hides Reply button when comment depth equals 2 and shows it for depth 0 and 1", async () => {
    const { CommentTree } = await import("../../components/community/CommentTree");
    const onReply = vi.fn();
    render(
      <CommentTree
        comments={[
          {
            id: "c0",
            parent_id: null,
            depth: 0,
            author_label: "Người ẩn danh #A1B2",
            content: "Bình luận gốc cấp 0",
            created_at: "2026-11-29T08:00:00Z",
          },
          {
            id: "c1",
            parent_id: "c0",
            depth: 1,
            author_label: "Người ẩn danh #C3D4",
            content: "Trả lời cấp 1",
            created_at: "2026-11-29T08:01:00Z",
          },
          {
            id: "c2",
            parent_id: "c1",
            depth: 2,
            author_label: "Người ẩn danh #E5F6",
            content: "Trả lời cấp 2 tối đa",
            created_at: "2026-11-29T08:02:00Z",
          },
        ]}
        onReply={onReply}
      />
    );

    expect(screen.getByText("Bình luận gốc cấp 0")).toBeTruthy();
    expect(screen.getByText("Trả lời cấp 1")).toBeTruthy();
    expect(screen.getByText("Trả lời cấp 2 tối đa")).toBeTruthy();

    // Chỉ có 2 nút Trả lời (cho depth 0 và depth 1); depth 2 bị ẩn nút Trả lời
    const replyButtons = screen.getAllByRole("button", { name: /Trả lời/i });
    expect(replyButtons).toHaveLength(2);
  });
});
