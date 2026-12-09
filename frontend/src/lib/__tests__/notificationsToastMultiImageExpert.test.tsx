// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { CommunityImageGallery } from "@/components/community/CommunityImageGallery";
import { getPostImageUrls } from "@/components/community/communityUtils";

const SRC_ROOT = path.resolve(__dirname, "../..");

describe("Notifications Toast, Multi-Image Community & LinkedIn Expert Profile", () => {
  afterEach(() => {
    cleanup();
  });

  it("enforces zero direct fetch(, localStorage, or hardcoded hex colors in new components/pages", () => {
    const files = [
      "components/layout/RealtimeNotificationToast.tsx",
      "components/community/CommunityImageGallery.tsx",
      "app/(protected)/experts/[id]/page.tsx",
    ];
    for (const rel of files) {
      const full = path.join(SRC_ROOT, rel);
      expect(fs.existsSync(full), `Missing ${rel}`).toBe(true);
      const src = fs.readFileSync(full, "utf8");
      expect(src).not.toMatch(/\bfetch\s*\(/);
      expect(src).not.toContain("localStorage");
      expect(src).not.toMatch(/(?:bg|text|border)-\[#/);
    }
  });

  it("resolves multi-image URLs and falls back cleanly to single image_url", () => {
    const multi = getPostImageUrls({
      id: "post-1",
      image_url: "/api/v1/community/posts/post-1/image?index=0",
      image_urls: [
        "/api/v1/community/posts/post-1/image?index=0",
        "/api/v1/community/posts/post-1/image?index=1",
      ],
    });
    expect(multi).toHaveLength(2);
    expect(multi[0]).toContain("index=0");
    expect(multi[1]).toContain("index=1");

    const single = getPostImageUrls({
      id: "post-2",
      image_url: "/api/v1/community/posts/post-2/image",
    });
    expect(single).toHaveLength(1);
    expect(single[0]).toContain("/api/v1/community/posts/post-2/image");
  });

  it("renders +N overflow badge for 5+ images and opens/navigates lightbox", () => {
    const urls = [0, 1, 2, 3, 4].map((i) => `/img-${i}.jpg`);
    render(<CommunityImageGallery images={urls} altPrefix="Bài chia sẻ" />);

    expect(screen.getByText("+1")).toBeTruthy();

    // Click first tile -> opens lightbox showing 1 / 5
    const firstTile = screen.getByRole("button", { name: /Xem ảnh phóng to 1/i });
    fireEvent.click(firstTile);
    expect(screen.getByRole("dialog")).toBeTruthy();
    expect(screen.getByText("1 / 5")).toBeTruthy();

    // Navigate next -> 2 / 5
    const nextBtn = screen.getByRole("button", { name: /Ảnh tiếp theo/i });
    fireEvent.click(nextBtn);
    expect(screen.getByText("2 / 5")).toBeTruthy();

    // Close lightbox
    const closeBtn = screen.getByRole("button", { name: /Đóng trình xem ảnh/i });
    fireEvent.click(closeBtn);
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
