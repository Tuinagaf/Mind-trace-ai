// @vitest-environment jsdom
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Button } from "../Button";

describe("UI Button", () => {
  it("renders primary, secondary, danger, ghost variants and disabled/loading states", () => {
    const p = renderToStaticMarkup(<Button variant="primary">Lưu</Button>);
    const s = renderToStaticMarkup(<Button variant="secondary">Hủy</Button>);
    const d = renderToStaticMarkup(<Button variant="danger">Xóa</Button>);
    const g = renderToStaticMarkup(<Button variant="ghost">Đóng</Button>);
    const dis = renderToStaticMarkup(<Button disabled loading>Đang lưu</Button>);
    const icon = renderToStaticMarkup(<Button iconOnly aria-label="Đóng hộp thoại">×</Button>);

    expect(p).toContain("bg-[var(--sage-600)]");
    expect(s).toContain("border-[var(--border-strong)]");
    expect(d).toContain("bg-[var(--terra-600)]");
    expect(g).toContain("text-[var(--sage-800)]");
    expect(dis).toContain("disabled");
    expect(dis).toContain("aria-busy=\"true\"");
    expect(icon).toContain("aria-label=\"Đóng hộp thoại\"");
  });
});
