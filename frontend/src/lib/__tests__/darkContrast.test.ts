import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const globalsCss = fs.readFileSync(
  path.resolve(__dirname, "../../app/globals.css"),
  "utf-8"
);

function parseVars(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of Array.from(block.matchAll(/(--[a-z0-9-]+)\s*:\s*(#[0-9A-Fa-f]{6})/g))) {
    out[m[1]] = m[2].toUpperCase();
  }
  return out;
}

function luminance(hex: string): number {
  const clean = hex.replace("#", "");
  const rgb = [0, 2, 4].map((i) => parseInt(clean.slice(i, i + 2), 16) / 255);
  const lin = rgb.map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
  return 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
}

function contrastRatio(hex1: string, hex2: string): number {
  const [l1, l2] = [luminance(hex1), luminance(hex2)].sort((a, b) => b - a);
  return (l1 + 0.05) / (l2 + 0.05);
}

const rootMatch = globalsCss.match(/:root\s*\{([^}]+)\}/);
const darkMatch = globalsCss.match(/html\[data-theme="dark"\][^{]*\{([^}]+)\}/);
const darkVars: Record<string, string> = {
  ...(rootMatch ? parseVars(rootMatch[1]) : {}),
  ...(darkMatch ? parseVars(darkMatch[1]) : {}),
};

describe("Dark theme WCAG contrast thresholds", () => {
  const textPairs: Array<[string, string, string]> = [
    ["text-ink / bg-surface", "--text-primary", "--surface"],
    ["text-ink / bg-surface-muted", "--text-primary", "--surface-muted"],
    ["text-ink-muted / bg-surface", "--text-muted", "--surface"],
    ["text-primary / bg-surface", "--primary", "--surface"],
    ["text-accent / bg-surface-muted", "--accent-gold", "--surface-muted"],
  ];

  for (const [label, fg, bg] of textPairs) {
    it(`${label} meets WCAG AA (>= 4.5:1)`, () => {
      const ratio = contrastRatio(darkVars[fg], darkVars[bg]);
      expect(ratio, `${label} (${darkVars[fg]} on ${darkVars[bg]}) = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    });
  }

  const borderPairs: Array<[string, string, string]> = [
    ["border / bg-surface", "--border", "--surface"],
    ["border-strong / bg-surface", "--border-strong", "--surface"],
  ];

  for (const [label, fg, bg] of borderPairs) {
    it(`${label} meets WCAG UI component contrast (>= 3.0:1)`, () => {
      const ratio = contrastRatio(darkVars[fg], darkVars[bg]);
      expect(ratio, `${label} (${darkVars[fg]} on ${darkVars[bg]}) = ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(3.0);
    });
  }
});
