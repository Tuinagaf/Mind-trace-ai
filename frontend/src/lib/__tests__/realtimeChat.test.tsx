// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, waitFor } from "@testing-library/react";
import React from "react";
import { apiClient } from "@/lib/apiClient";
import { useRealtimeChat } from "@/hooks/useRealtimeChat";

describe("useRealtimeChat SSE hook", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("delivers social_message and consultation_message events live without page reload", async () => {
    const onSocial = vi.fn();
    const onConsult = vi.fn();

    vi.spyOn(apiClient, "openEventStream").mockImplementation(async (_path, handlers) => {
      handlers.onOpen?.();
      handlers.onEvent("connected", { status: "connected", user_id: "u1" });
      handlers.onEvent("social_message", {
        id: "sm-1",
        sender_id: "u2",
        receiver_id: "u1",
        content: "Chào bạn realtime!",
        created_at: "2026-12-09T10:00:00Z",
      });
      handlers.onEvent("consultation_message", {
        id: "cm-1",
        room_id: "apt-1",
        appointment_id: "apt-1",
        sender_role: "professional",
        sender_display_name: "ThS. Lê Thanh Hà",
        content: "Chuyên gia đã sẵn sàng trao đổi.",
        created_at: "2026-12-09T10:01:00Z",
      });
      // Stay open until aborted
      await new Promise<void>((resolve) => {
        handlers.signal.addEventListener("abort", () => resolve());
      });
    });

    function Harness() {
      const { isConnected } = useRealtimeChat({
        enabled: true,
        onSocialMessage: onSocial,
        onConsultationMessage: onConsult,
      });
      return <div data-testid="rt-status">{isConnected ? "live" : "offline"}</div>;
    }

    const { getByTestId, unmount } = render(<Harness />);
    await waitFor(() => {
      expect(getByTestId("rt-status").textContent).toBe("live");
    });

    expect(onSocial).toHaveBeenCalledTimes(1);
    expect(onSocial).toHaveBeenCalledWith(
      expect.objectContaining({ id: "sm-1", content: "Chào bạn realtime!" })
    );
    expect(onConsult).toHaveBeenCalledTimes(1);
    expect(onConsult).toHaveBeenCalledWith(
      expect.objectContaining({ id: "cm-1", room_id: "apt-1" })
    );

    unmount();
  });
});
