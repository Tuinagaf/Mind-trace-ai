// @vitest-environment jsdom
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { getOriginalTarotImageUrl } from "../tarotImages";
import { TarotCardArtwork, TarotCardBackArtwork } from "@/components/tarot/TarotCardArtwork";
import { DailyTarotExperience } from "@/components/tarot/DailyTarotExperience";
import { apiClient } from "@/lib/apiClient";

vi.mock("@/lib/apiClient", () => ({
  apiClient: {
    get: vi.fn(),
    post: vi.fn(),
  },
  ApiError: class ApiError extends Error {},
}));

describe("Tarot RWS artwork, brand logo card back, and 2-row fanned deck", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(apiClient.get).mockResolvedValue({
      is_authenticated: true,
      is_vip: false,
      daily_limit: 3,
      draws_used: 0,
      remaining_draws: 3,
      date_vn: "2026-12-17",
      last_card: null,
      disclaimer: "Chỉ mang tính giải trí và chiêm nghiệm cá nhân.",
    });
  });

  afterEach(() => {
    cleanup();
  });

  it("maps Major and Minor Arcana codes to original Rider-Waite-Smith URLs", () => {
    const base = "https://cdn.jsdelivr.net/gh/seven102161/elaine-tarot-cards@main/cards";
    expect(getOriginalTarotImageUrl({ code: "major_00_the_fool" })).toBe(
      `${base}/ar00.jpg`
    );
    expect(getOriginalTarotImageUrl({ code: "major_21_the_world" })).toBe(
      `${base}/ar21.jpg`
    );
    expect(getOriginalTarotImageUrl({ code: "minor_cups_01_ace" })).toBe(
      `${base}/cuac.jpg`
    );
    expect(getOriginalTarotImageUrl({ code: "minor_wands_13_queen" })).toBe(
      `${base}/waqu.jpg`
    );
    expect(getOriginalTarotImageUrl({ code: "minor_swords_10_ten" })).toBe(
      `${base}/sw10.jpg`
    );
    expect(getOriginalTarotImageUrl({ code: "minor_pentacles_14_king" })).toBe(
      `${base}/peki.jpg`
    );
  });

  it("renders Mind Trace AI logo on the card back and RWS image on the card front", () => {
    const { container } = render(
      <div>
        <TarotCardBackArtwork compact />
        <TarotCardArtwork
          card={{
            code: "major_19_the_sun",
            name_en: "The Sun",
            name_vi: "Mặt Trời (The Sun)",
            short_name_vi: "Mặt Trời",
          }}
        />
      </div>
    );

    const logoImg = container.querySelector('img[src="/branding/logo-tarot-192.png"]');
    expect(logoImg).toBeTruthy();

    const rwsImg = container.querySelector(
      'img[src="https://cdn.jsdelivr.net/gh/seven102161/elaine-tarot-cards@main/cards/ar19.jpg"]'
    );
    expect(rwsImg).toBeTruthy();
  });

  it("renders 2-row fanned deck with 32 selectable cards and triggers shuffle animation", () => {
    render(<DailyTarotExperience variant="page" />);

    const fanDeck = screen.getByTestId("tarot-fanned-deck");
    const buttons = fanDeck.querySelectorAll("button");
    expect(buttons.length).toBe(32);
    expect(
      screen.getByText(/Bộ bài được chọn lọc theo hướng trung lập, tích cực/i)
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Xào bài/i }));
    expect(screen.getByTestId("tarot-shuffle-animation")).toBeTruthy();
    expect(screen.getByText(/Đang xào bộ bài/i)).toBeTruthy();
  });
});
