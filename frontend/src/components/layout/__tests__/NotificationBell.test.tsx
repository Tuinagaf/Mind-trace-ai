// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { NotificationBell } from "../NotificationBell";
import { COPY_VI } from "../../../../../shared/copy/vi";

vi.mock("@/lib/apiClient", () => ({
  apiFetch: vi.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      success: true,
      data: { items: [], total: 0, unread_count: 0, limit: 20, offset: 0 },
    }),
  }),
}));

describe("NotificationBell", () => {
  it("renders bell button using COPY_VI and opens empty state on click", async () => {
    render(<NotificationBell />);
    const btn = screen.getByRole("button", { name: COPY_VI.notifications.bellLabel });
    expect(btn).toBeTruthy();
    fireEvent.click(btn);
    expect(await screen.findByText(COPY_VI.notifications.emptyTitle)).toBeTruthy();
  });
});
