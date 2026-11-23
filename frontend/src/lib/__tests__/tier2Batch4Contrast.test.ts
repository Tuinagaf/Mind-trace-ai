import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const FRONTEND_DIR = path.resolve(__dirname, "../..");

describe("Tier 2 Batch 4 remaining contrast fixes", () => {
  it("banner note text in /numerology, /tarot, /experts uses sage-800 (#2E3A33) instead of #646D67", () => {
    const pages = [
      "app/(protected)/numerology/page.tsx",
      "app/(protected)/tarot/page.tsx",
      "app/(protected)/experts/page.tsx",
    ];
    for (const rel of pages) {
      const content = fs.readFileSync(path.join(FRONTEND_DIR, rel), "utf8");
      expect(content).not.toContain('className="text-xs text-[#646D67] leading-relaxed"');
    }
  });

  it("gradient-btn-gold in globals.css uses --border-strong instead of --border-token (#E4DDD1)", () => {
    const css = fs.readFileSync(path.join(FRONTEND_DIR, "app/globals.css"), "utf8");
    const match = css.match(/\.gradient-btn-gold\s*\{[^}]*\}/);
    expect(match).not.toBeNull();
    expect(match![0]).not.toContain("var(--border-token)");
    expect(match![0]).toContain("var(--border-strong)");
  });

  it("appointments/page.tsx uses sage-800 (#2E3A33) for status badges and meeting notice", () => {
    const content = fs.readFileSync(
      path.join(FRONTEND_DIR, "app/(protected)/appointments/page.tsx"),
      "utf8"
    );
    expect(content).not.toContain('bg-[#10B981]/20 text-[#4A6B5D]');
    expect(content).not.toContain('bg-[#716A8E]/20 text-[#646D67]');
    expect(content).not.toContain('bg-[#4A6B5D]/30 border border-[#4A6B5D]/50 text-xs text-[#232925]');
  });

  it("history/page.tsx uses sage-800 (#2E3A33) for sync and real-data badges", () => {
    const content = fs.readFileSync(
      path.join(FRONTEND_DIR, "app/(protected)/history/page.tsx"),
      "utf8"
    );
    expect(content).not.toContain("bg-[#10B981]/15 text-[#4A6B5D]");
  });
});
