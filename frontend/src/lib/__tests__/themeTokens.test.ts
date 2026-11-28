import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const globalsPath = path.resolve(__dirname, "../../app/globals.css");

function relativeLuminance(hex: string): number {
  const clean = hex.replace("#", "");
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLin = (c: number) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * toLin(r) + 0.7152 * toLin(g) + 0.0722 * toLin(b);
}

function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

describe("Theme tokens & WCAG AA contrast", () => {
  it("defines :root light tokens --bg #F7F4EC and --primary #326F65 in globals.css", () => {
    const css = fs.readFileSync(globalsPath, "utf-8");
    expect(css).toContain(":root");
    expect(css).toMatch(/--bg:\s*#F7F4EC/i);
    expect(css).toMatch(/--primary:\s*#326F65/i);
  });

  it("defines dark mode block with --bg #1E2421 and --primary #8FC3B3 in globals.css", () => {
    const css = fs.readFileSync(globalsPath, "utf-8");
    expect(css).toMatch(/(html\[data-theme="dark"\]|\.dark)/);
    expect(css).toMatch(/--bg:\s*#1E2421/i);
    expect(css).toMatch(/--primary:\s*#8FC3B3/i);
  });

  it("meets WCAG AA (>= 4.5:1) contrast for light and dark pairs", () => {
    expect(contrastRatio("#232925", "#F7F4EC")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#646D67", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#326F65")).toBeGreaterThanOrEqual(4.5);

    expect(contrastRatio("#E8E4DA", "#1E2421")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#B9C2B8", "#283029")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#1E2421", "#8FC3B3")).toBeGreaterThanOrEqual(4.5);
  });
});
