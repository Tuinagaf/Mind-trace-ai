// @vitest-environment jsdom
import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mockPush = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

const mockGlobalSearch = vi.fn();
vi.mock("@/lib/searchApi", () => ({
  globalSearch: (...args: unknown[]) => mockGlobalSearch(...args),
}));

import { GlobalSearchBar } from "@/components/layout/GlobalSearchBar";

describe("GlobalSearchBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("opens detached Liquid Glass spotlight, queries backend search, and navigates on select", async () => {
    mockGlobalSearch.mockResolvedValue({
      query: "giac ngu",
      total: 2,
      is_suggestions: false,
      groups: {
        features: [],
        experts: [
          {
            id: "pro-1",
            type: "experts",
            title: "ThS. Lê Thanh Hà",
            subtitle: "Chuyên sâu CBT & vệ sinh giấc ngủ",
            badge: "500,000đ/giờ",
            web_route: "/experts/pro-1",
          },
        ],
        exercises: [
          {
            id: "ex-1",
            type: "exercises",
            title: "Hít thở 4-7-8 trước khi ngủ",
            subtitle: "Thư giãn hệ thần kinh",
            badge: "Hít thở • 5 phút",
            web_route: "/wellness-plan?exercise=ex-1",
          },
        ],
        knowledge: [],
        community: [],
        journals: [],
      },
      items: [],
    });

    render(<GlobalSearchBar />);
    // Click compact idle trigger button to expand Liquid Glass spotlight
    const trigger = screen.getByLabelText("Mở tìm kiếm toàn hệ thống Mind Trace");
    fireEvent.click(trigger);

    const input = await screen.findByLabelText("Tìm kiếm toàn hệ thống Mind Trace");
    fireEvent.change(input, { target: { value: "giac ngu" } });

    await waitFor(() => {
      expect(mockGlobalSearch).toHaveBeenCalledWith("giac ngu", {
        types: undefined,
        limit: 4,
      });
    });

    const expertBtn = await screen.findByText("ThS. Lê Thanh Hà");
    fireEvent.click(expertBtn);
    expect(mockPush).toHaveBeenCalledWith("/experts/pro-1");
  });
});
