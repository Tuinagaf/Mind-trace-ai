// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Card } from "../Card";

describe("UI Card", () => {
  it("renders surface card with rounded-[20px] and token border", () => {
    const html = renderToStaticMarkup(<Card>Nội dung thẻ</Card>);
    expect(html).toContain("rounded-[20px]");
    expect(html).toContain("bg-[var(--surface)]");
    expect(html).toContain("border-[var(--border-token)]");
    expect(html).toContain("Nội dung thẻ");
  });
});
