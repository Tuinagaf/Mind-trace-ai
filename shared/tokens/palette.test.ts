import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";
import { PALETTE } from "./palette";

/**
 * Công thức tái lập:
 * 1. WCAG 2.1 Relative Luminance: L = 0.2126*R + 0.7152*G + 0.0722*B (sRGB linearize <= 0.03928 ? c/12.92 : ((c+0.055)/1.055)^2.4)
 *    Contrast Ratio = (max(L1, L2) + 0.05) / (min(L1, L2) + 0.05)
 * 2. Machado et al. (2009) severity 1.0 matrices (linear RGB) + sRGB -> XYZ (D65) -> CIELAB -> ΔE CIE76.
 */

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16) / 255,
    parseInt(clean.slice(2, 4), 16) / 255,
    parseInt(clean.slice(4, 6), 16) / 255,
  ];
}

function srgbToLinear(c: number): number {
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function linearToSrgb(c: number): number {
  const clamped = Math.max(0, Math.min(1, c));
  return clamped <= 0.0031308
    ? 12.92 * clamped
    : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(hex1: string, hex2: string): number {
  const l1 = relativeLuminance(hex1);
  const l2 = relativeLuminance(hex2);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

const MACHADO_2009_1_0 = {
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
} as const;

function simulateCvd(hex: string, type: keyof typeof MACHADO_2009_1_0): [number, number, number] {
  const [r, g, b] = hexToRgb(hex).map(srgbToLinear);
  const m = MACHADO_2009_1_0[type];
  return [
    linearToSrgb(m[0][0] * r + m[0][1] * g + m[0][2] * b),
    linearToSrgb(m[1][0] * r + m[1][1] * g + m[1][2] * b),
    linearToSrgb(m[2][0] * r + m[2][1] * g + m[2][2] * b),
  ];
}

function rgbToLab(rgb: [number, number, number]): [number, number, number] {
  const [r, g, b] = rgb.map(srgbToLinear);
  const x = (r * 0.4124564 + g * 0.3575761 + b * 0.1804375) / 0.95047;
  const y = (r * 0.2126729 + g * 0.7151522 + b * 0.072175) / 1.0;
  const z = (r * 0.0193339 + g * 0.119192 + b * 0.9503041) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const fx = f(x), fy = f(y), fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

function deltaE76(lab1: [number, number, number], lab2: [number, number, number]): number {
  return Math.sqrt(
    Math.pow(lab1[0] - lab2[0], 2) +
      Math.pow(lab1[1] - lab2[1], 2) +
      Math.pow(lab1[2] - lab2[2], 2)
  );
}

describe("PALETTE WCAG AA & Machado 2009 CVD checks", () => {
  it("primary text (sage-800) >= 4.5:1 on surface, canvas, surface-muted", () => {
    expect(contrastRatio(PALETTE["sage-800"], PALETTE.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE["sage-800"], PALETTE.canvas)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE["sage-800"], PALETTE["surface-muted"])).toBeGreaterThanOrEqual(4.5);
  });

  it("muted text (text-muted) >= 4.5:1 on surface and canvas", () => {
    expect(contrastRatio(PALETTE["text-muted"], PALETTE.surface)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE["text-muted"], PALETTE.canvas)).toBeGreaterThanOrEqual(4.5);
  });

  it("button text (text-on-accent on sage-600) and accent text (terra-600 on surface) >= 4.5:1", () => {
    expect(contrastRatio(PALETTE["text-on-accent"], PALETTE["sage-600"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE["terra-600"], PALETTE.surface)).toBeGreaterThanOrEqual(4.5);
  });

  it("interactive borders (border-strong and sage-600 on surface) >= 3:1", () => {
    expect(contrastRatio(PALETTE["border-strong"], PALETTE.surface)).toBeGreaterThanOrEqual(3.0);
    expect(contrastRatio(PALETTE["sage-600"], PALETTE.surface)).toBeGreaterThanOrEqual(3.0);
  });

  it("all chart colors on surface >= 3:1", () => {
    for (const c of PALETTE.chart) {
      expect(contrastRatio(c, PALETTE.surface)).toBeGreaterThanOrEqual(3.0);
    }
  });

  it("Machado 2009 severity 1.0 CVD simulation: all chart pairs >= DeltaE 10", () => {
    for (const type of ["protanopia", "deuteranopia", "tritanopia"] as const) {
      const labs = PALETTE.chart.map((c) => rgbToLab(simulateCvd(c, type)));
      for (let i = 0; i < labs.length; i++) {
        for (let j = i + 1; j < labs.length; j++) {
          const de = deltaE76(labs[i], labs[j]);
          expect(de, `${type} pair (${PALETTE.chart[i]}, ${PALETTE.chart[j]})`).toBeGreaterThanOrEqual(10);
        }
      }
    }
  });

  it("Machado 2009 severity 1.0 CVD simulation: primary text-bg pairs >= DeltaE 10", () => {
    const pairs: Array<[string, string, string]> = [
      ["sage-800 on surface", PALETTE["sage-800"], PALETTE.surface],
      ["text-muted on surface", PALETTE["text-muted"], PALETTE.surface],
      ["text-on-accent on sage-600", PALETTE["text-on-accent"], PALETTE["sage-600"]],
      ["terra-600 on surface", PALETTE["terra-600"], PALETTE.surface],
      ["terra-600 on terra-soft", PALETTE["terra-600"], PALETTE["terra-soft"]],
    ];
    for (const [label, fg, bg] of pairs) {
      const row: Record<string, string> = { pair: label };
      for (const type of ["protanopia", "deuteranopia", "tritanopia"] as const) {
        const de = deltaE76(rgbToLab(simulateCvd(fg, type)), rgbToLab(simulateCvd(bg, type)));
        row[type] = de.toFixed(2);
        expect(de, `${type} ${label}`).toBeGreaterThanOrEqual(10);
      }
      console.log("CVD_PAIR:", JSON.stringify(row));
    }
  });

  it("v2 backgrounds: canvas luminance in [0.77, 0.80] and exact approved hexes", () => {
    const lum = relativeLuminance(PALETTE.canvas);
    expect(lum).toBeGreaterThanOrEqual(0.77);
    expect(lum).toBeLessThanOrEqual(0.80);
    expect(PALETTE.surface).toBe("#F7F4EE");
    expect(PALETTE["surface-muted"]).toBe("#E1DACD");
    expect((PALETTE as Record<string, unknown>).sidebar).toBe("#DDE4DD");
  });

  it("v2 text-muted >= 4.5:1 on surface-muted and border-strong >= 3.0:1 on surface-muted & sidebar", () => {
    expect(contrastRatio(PALETTE["text-muted"], PALETTE["surface-muted"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(PALETTE["border-strong"], PALETTE["surface-muted"])).toBeGreaterThanOrEqual(3.0);
    const sidebar = (PALETTE as Record<string, string>).sidebar ?? "#DDE4DD";
    expect(contrastRatio(PALETTE["border-strong"], sidebar)).toBeGreaterThanOrEqual(3.0);
  });

  it("v2 font: Quicksand with system-ui, sans-serif fallback, weights 500/600/700, line-height >= 1.5", () => {
    const layoutPath = path.resolve(__dirname, "../../frontend/src/app/layout.tsx");
    const globalsPath = path.resolve(__dirname, "../../frontend/src/app/globals.css");
    const layout = fs.readFileSync(layoutPath, "utf8");
    const globals = fs.readFileSync(globalsPath, "utf8");
    expect(layout).toContain("Quicksand");
    expect(layout).toContain("500");
    expect(layout).toContain("600");
    expect(layout).toContain("700");
    expect(globals).toMatch(/font-family:[^;]*Quicksand[^;]*system-ui[^;]*sans-serif/);
    expect(globals).toMatch(/line-height:\s*1\.[56]/);
  });
});
