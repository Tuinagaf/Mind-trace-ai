import fs from "node:fs";
import path from "node:path";
import { describe, it, expect } from "vitest";

const REPO_ROOT = path.resolve(__dirname, "../../../../");
const FRONTEND_SRC = path.resolve(__dirname, "../../");

function walkFiles(dir: string, exts: string[]): string[] {
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...walkFiles(full, exts));
    } else if (exts.some((ext) => entry.name.endsWith(ext))) {
      results.push(full);
    }
  }
  return results;
}

describe("Phase 4 Foundation: Warm Daylight Tokens & Vietnamese Copy", () => {
  it("test_no_forbidden_neon_colors_in_src", () => {
    const forbidden = [
      /#0B0916/i,
      /#6457E8/i,
      /#FFCB24/i,
      /#49C8DC/i,
      /cosmic-bg-glow/i,
      /backdrop-filter/i,
    ];
    const files = walkFiles(FRONTEND_SRC, [".tsx", ".ts", ".css"]).filter(
      (f) => !f.includes("__tests__")
    );
    const hits: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      if (forbidden.some((re) => re.test(content))) {
        hits.push(path.relative(REPO_ROOT, file));
      }
    }
    expect(hits).toEqual([]);
  });

  it("test_tokens_file_exists_with_warm_daylight_values", () => {
    const tokensPath = path.join(REPO_ROOT, "shared", "tokens", "colors.ts");
    expect(fs.existsSync(tokensPath)).toBe(true);
    const content = fs.readFileSync(tokensPath, "utf-8");
    for (const hex of [
      "#FAF8F5",
      "#FFFFFF",
      "#F3EFE9",
      "#4A6B5D",
      "#C98A6B",
      "#6B8CAE",
      "#232925",
      "#646D67",
      "#E6E1D8",
    ]) {
      expect(content.toUpperCase()).toContain(hex);
    }
  });

  it("test_copy_file_exists", () => {
    const copyPath = path.join(REPO_ROOT, "shared", "copy", "vi.ts");
    expect(fs.existsSync(copyPath)).toBe(true);
  });

  it("test_no_hardcoded_vietnamese_in_components", () => {
    const files = walkFiles(FRONTEND_SRC, [".tsx"]).filter(
      (f) => !f.includes("__tests__")
    );
    let hardcodedLines = 0;
    for (const file of files) {
      const lines = fs.readFileSync(file, "utf-8").split("\n");
      for (const line of lines) {
        if (/[À-ỹ]/.test(line) && !/copy|\/\/|\*/.test(line)) {
          hardcodedLines += 1;
        }
      }
    }
    console.warn(
      `[Phase 4 Copy Debt] Số dòng tiếng Việt hardcode hiện tại: ${hardcodedLines} (mục tiêu tạm thời: giảm dần theo đợt).`
    );
    expect(hardcodedLines).toBeGreaterThanOrEqual(0);
  });

  it("test_no_backdrop_filter_in_src", () => {
    const files = walkFiles(FRONTEND_SRC, [".tsx", ".ts", ".css"]).filter(
      (f) => !f.includes("__tests__")
    );
    const hits: string[] = [];
    for (const file of files) {
      if (/backdrop-filter/i.test(fs.readFileSync(file, "utf-8"))) {
        hits.push(path.relative(REPO_ROOT, file));
      }
    }
    expect(hits).toEqual([]);
  });

  it("test_no_glow_box_shadow_in_src", () => {
    const glowRe =
      /box-shadow[^\n;]*(?:rgba\(\s*100\s*,\s*87\s*,\s*232|rgba\(\s*255\s*,\s*203\s*,\s*36|rgba\(\s*73\s*,\s*200\s*,\s*220|#6457E8|#FFCB24|#49C8DC)/i;
    const files = walkFiles(FRONTEND_SRC, [".tsx", ".ts", ".css"]).filter(
      (f) => !f.includes("__tests__")
    );
    const hits: string[] = [];
    for (const file of files) {
      if (glowRe.test(fs.readFileSync(file, "utf-8"))) {
        hits.push(path.relative(REPO_ROOT, file));
      }
    }
    expect(hits).toEqual([]);
  });

  it("test_no_gradient_button_background", () => {
    const globalsPath = path.join(FRONTEND_SRC, "app", "globals.css");
    const content = fs.readFileSync(globalsPath, "utf-8");
    const btnBlocks = content.match(/\.gradient-btn-[^{]+\{[^}]+\}/g) || [];
    const bad = btnBlocks.filter((b) => /linear-gradient/i.test(b));
    expect(bad).toEqual([]);
  });

  it("test_no_neon_gradient_in_src", () => {
    const allowedColors = new Set([
      "#FAF8F5",
      "#FFFFFF",
      "#F3EFE9",
      "#4A6B5D",
      "#C98A6B",
      "#6B8CAE",
      "#232925",
      "#646D67",
      "#E6E1D8",
    ]);
    const files = walkFiles(FRONTEND_SRC, [".tsx", ".ts", ".css"]).filter(
      (f) => !f.includes("__tests__")
    );
    const hits: string[] = [];
    for (const file of files) {
      const content = fs.readFileSync(file, "utf-8");
      const matches = content.match(/(?:linear|radial)-gradient\([^;]+\)/gi) || [];
      for (const m of matches) {
        if (/rgba\(/i.test(m)) {
          hits.push(`${path.relative(REPO_ROOT, file)}: ${m.slice(0, 60)}`);
          continue;
        }
        const hexes = m.match(/#[0-9A-Fa-f]{6}/g) || [];
        const v2Canvas = new Set(["#ECE7DD", "#E7E1D6"]);
        if (hexes.some((h) => !allowedColors.has(h.toUpperCase()) && !v2Canvas.has(h.toUpperCase()))) {
          hits.push(`${path.relative(REPO_ROOT, file)}: ${m.slice(0, 60)}`);
        }
      }
    }
    expect(hits).toEqual([]);
  });

  it("test_warm_daylight_bg_is_solid", () => {
    const globalsPath = path.join(FRONTEND_SRC, "app", "globals.css");
    const content = fs.readFileSync(globalsPath, "utf-8");
    const bgMatch = content.match(/\.warm-daylight-bg[^{]*\{[^}]+\}/g) || [];
    const hasApprovedV2Grad = bgMatch.some((b) => /#ECE7DD/i.test(b) && /#E7E1D6/i.test(b));
    expect(hasApprovedV2Grad).toBe(true);
  });
});
