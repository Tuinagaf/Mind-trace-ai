// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Alert } from "../Alert";

describe("UI Alert", () => {
  it("renders info, warning, and crisis variants with 2px terra-600 border for crisis", () => {
    const info = renderToStaticMarkup(<Alert variant="info">Thông tin</Alert>);
    const warn = renderToStaticMarkup(<Alert variant="warning">Cảnh báo</Alert>);
    const crisis = renderToStaticMarkup(<Alert variant="crisis">Khẩn cấp</Alert>);
    expect(info).toContain("role=\"status\"");
    expect(warn).toContain("border-[var(--terra-600)]");
    expect(crisis).toContain("role=\"alert\"");
    expect(crisis).toContain("border-2");
    expect(crisis).toContain("border-[var(--terra-600)]");
  });
});
