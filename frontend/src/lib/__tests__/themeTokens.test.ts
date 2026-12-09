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

  it("defines dark mode block with Calm Wellness Deep Slate --bg #111B27 and --primary #75B8AC in globals.css", () => {
    const css = fs.readFileSync(globalsPath, "utf-8");
    expect(css).toMatch(/(html\[data-theme="dark"\]|\.dark)/);
    expect(css).toMatch(/--bg:\s*#111B27/i);
    expect(css).toMatch(/--primary:\s*#75B8AC/i);
  });

  it("meets WCAG AA (>= 4.5:1) contrast for light and dark pairs", () => {
    expect(contrastRatio("#2F3532", "#F7F4EC")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#52645D", "#FFFFFF")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#FFFFFF", "#326F65")).toBeGreaterThanOrEqual(4.5);

    expect(contrastRatio("#EDF5F2", "#111B27")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#B5C8C5", "#1A2933")).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#111B27", "#75B8AC")).toBeGreaterThanOrEqual(4.5);
  });
});
