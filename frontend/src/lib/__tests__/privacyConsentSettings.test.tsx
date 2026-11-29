// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, cleanup } from "@testing-library/react";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

import SettingsPage from "@/app/(protected)/settings/page";

const SETTINGS_FILE = path.resolve(__dirname, "../../app/(protected)/settings/page.tsx");

function makeOk(data: unknown) {
  return {
    status: 200,
    headers: new Headers(),
    json: async () => ({ success: true, data }),
  };
}

describe("Privacy Consent v2 Settings Page", () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it("does not call fetch( directly and has zero hardcoded hex color classes", () => {
    const src = fs.readFileSync(SETTINGS_FILE, "utf8");
    expect(src).not.toMatch(/\bfetch\s*\(/);
    expect(src).not.toMatch(/(bg|text|border)-\[#/);
  });

  it("renders granular consent items with benefits, consequences when off, individual switches (default OFF), and no enable-all button", async () => {
    const items = [
      { key: "personal_mood_view", granted: false, granted_at: null, revoked_at: null, version: "2026-11-29" },
      { key: "ai_deep_questions", granted: false, granted_at: null, revoked_at: null, version: "2026-11-29" },
      { key: "anonymous_analytics", granted: false, granted_at: null, revoked_at: null, version: "2026-11-29" },
      { key: "community_profile_public", granted: false, granted_at: null, revoked_at: null, version: "2026-11-29" },
    ];

    const fetchMock = vi.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      const method = (init?.method || "GET").toUpperCase();
      if (url.endsWith("/me/consents") && method === "GET") {
        return makeOk({
          service: { accepted: true, policy_version: "2026-11-01", updated_at: "2026-11-29T00:00:00Z" },
          analytics: { accepted: false, policy_version: "2026-11-01", updated_at: "2026-11-29T00:00:00Z" },
          ai_sharing: { accepted: false, policy_version: "2026-11-01", updated_at: "2026-11-29T00:00:00Z" },
          items,
        });
      }
      if (url.endsWith("/me/consents/ai_deep_questions") && method === "PUT") {
        const parsed = JSON.parse(String(init?.body || "{}"));
        return makeOk({
          key: "ai_deep_questions",
          granted: Boolean(parsed.granted),
          granted_at: parsed.granted ? "2026-11-29T10:00:00Z" : null,
          revoked_at: parsed.granted ? null : "2026-11-29T10:01:00Z",
          version: "2026-11-29",
        });
      }
      return makeOk({});
    });
    vi.stubGlobal("fetch", fetchMock);

    render(<SettingsPage />);

    await waitFor(() => {
      expect(screen.getAllByRole("switch").length).toBeGreaterThanOrEqual(4);
    });

    // Không có nút "bật tất cả"
    expect(screen.queryByRole("button", { name: /bật tất cả/i })).toBeNull();

    // Mỗi mục đều có mô tả lợi ích & hậu quả khi tắt
    expect(screen.getAllByText(/Lợi ích:/i).length).toBeGreaterThanOrEqual(4);
    expect(screen.getAllByText(/Khi tắt:/i).length).toBeGreaterThanOrEqual(4);

    // Mặc định tắt cho mọi mục chia sẻ/AI/analytics
    const deepSwitch = screen.getByTestId("consent-switch-ai_deep_questions");
    expect(deepSwitch.getAttribute("aria-checked")).toBe("false");

    // Bật rồi tắt qua PUT /api/v1/me/consents/ai_deep_questions
    fireEvent.click(deepSwitch);
    await waitFor(() => {
      expect(deepSwitch.getAttribute("aria-checked")).toBe("true");
    });

    fireEvent.click(deepSwitch);
    await waitFor(() => {
      expect(deepSwitch.getAttribute("aria-checked")).toBe("false");
    });

    const putCalls = fetchMock.mock.calls.filter(
      ([u, o]) =>
        String(u).endsWith("/api/v1/me/consents/ai_deep_questions") &&
        (o?.method || "GET").toUpperCase() === "PUT"
    );
    expect(putCalls).toHaveLength(2);
    expect(JSON.parse(String(putCalls[0][1].body))).toEqual({ granted: true });
    expect(JSON.parse(String(putCalls[1][1].body))).toEqual({ granted: false });
  });
});
