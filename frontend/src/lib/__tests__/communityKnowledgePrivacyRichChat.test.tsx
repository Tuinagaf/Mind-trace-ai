// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { ChatRichMessageContent } from "@/components/chat/ChatRichMessageContent";

const SRC_ROOT = path.resolve(__dirname, "../..");

describe("Community Knowledge, Privacy Profile, AI Safety Toggle & Rich Chat", () => {
  afterEach(() => {
    cleanup();
  });

  it("enforces zero direct fetch(, localStorage, or hardcoded hex colors in new files", () => {
    const files = [
      "components/admin/AdminCommunityKnowledgeApprovalCard.tsx",
      "components/admin/AdminAiSafetyAndUserReportsPanel.tsx",
      "components/chat/ChatRichMessageContent.tsx",
      "components/chat/ChatSharePickerModal.tsx",
      "components/social/ReportUserModal.tsx",
      "components/profile/ProfilePrivacySettingsSection.tsx",
      "app/(protected)/users/[id]/page.tsx",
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

  it("renders rich shared exercise card and shared knowledge post card with links", () => {
    render(
      <div>
        <ChatRichMessageContent
          content="Thử bài tập này"
          messageType="share_exercise"
          attachment={{
            title: "Thở chậm 4-4-6",
            category: "Thư giãn tức thì",
            duration_minutes: 5,
            url: "/wellness-plan",
          }}
        />
        <ChatRichMessageContent
          content="Đọc bài này nhé"
          messageType="share_post"
          attachment={{
            post_id: "post-123",
            topic_code: "knowledge",
            title: "Vệ sinh giấc ngủ khoa học",
            url: "/community/post-123",
          }}
        />
      </div>
    );

    expect(screen.getByText("Thở chậm 4-4-6")).toBeTruthy();
    expect(screen.getByText("Vệ sinh giấc ngủ khoa học")).toBeTruthy();
    expect(screen.getByText("Mở bài tập")).toBeTruthy();
    expect(screen.getByText("Đọc bài viết")).toBeTruthy();
  });
});
