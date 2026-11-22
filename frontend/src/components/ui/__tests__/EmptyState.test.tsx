// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyState, LoadingSkeleton } from "../EmptyState";

describe("UI EmptyState & LoadingSkeleton", () => {
  it("renders empty state and accessible aria-busy skeleton without spinner", () => {
    const empty = renderToStaticMarkup(<EmptyState title="Chưa có dữ liệu" description="Hãy thử lại sau." />);
    const skel = renderToStaticMarkup(<LoadingSkeleton lines={3} />);
    expect(empty).toContain("Chưa có dữ liệu");
    expect(skel).toContain("aria-busy=\"true\"");
    expect(skel).not.toContain("animate-spin");
  });
});
