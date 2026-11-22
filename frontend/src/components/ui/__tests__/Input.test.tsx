// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Input, Textarea } from "../Input";

describe("UI Input & Textarea", () => {
  it("renders default, error, and disabled states with token classes", () => {
    const i = renderToStaticMarkup(<Input label="Email" error="Email không hợp lệ" />);
    const t = renderToStaticMarkup(<Textarea label="Ghi chú" disabled />);
    expect(i).toContain("border-[var(--terra-600)]");
    expect(i).toContain("Email không hợp lệ");
    expect(i).toContain("aria-invalid=\"true\"");
    expect(t).toContain("disabled");
    expect(t).toContain("bg-[var(--surface)]");
  });
});
