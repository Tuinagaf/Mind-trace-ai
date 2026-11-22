// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Chip } from "../Chip";

describe("UI Chip", () => {
  it("renders sage-soft and terra-soft variants with sage-800 text", () => {
    const s = renderToStaticMarkup(<Chip tone="sage">Thư thái</Chip>);
    const t = renderToStaticMarkup(<Chip tone="terra">Căng thẳng</Chip>);
    expect(s).toContain("bg-[var(--sage-soft)]");
    expect(t).toContain("bg-[var(--terra-soft)]");
    expect(s).toContain("text-[var(--sage-800)]");
  });
});
