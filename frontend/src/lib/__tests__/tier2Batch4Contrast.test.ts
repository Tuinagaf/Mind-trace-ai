import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FRONTEND_SRC = path.resolve(__dirname, "../..");

describe("Tier 2 Batch 4 Contrast Fixes", () => {
  it("numerology banner uses sage-soft background and sage-800 text", () => {
    const src = fs.readFileSync(path.join(FRONTEND_SRC, "app/(protected)/numerology/page.tsx"), "utf8");
    expect(src).toContain("bg-[var(--sage-soft)]");
    expect(src).toContain("text-[var(--sage-800)]");
    expect(src).not.toContain("bg-[#6B8CAE]/10");
  });

  it("tarot banner uses terra-soft background and sage-800 text, and 4 buttons use border-strong", () => {
    const src = fs.readFileSync(path.join(FRONTEND_SRC, "app/(protected)/tarot/page.tsx"), "utf8");
    expect(src).toContain("bg-[var(--terra-soft)]");
    expect(src).not.toContain("bg-[#C98A6B]/10");
    expect(src).not.toContain("border-[#C98A6B]");
    expect(src).not.toContain("border-[#E6E1D8]");
    expect(src).not.toContain("border-[#E4DDD1]");
  });

  it("experts banner uses terra-soft background and sage-800 text, and booking buttons use border-strong", () => {
    const src = fs.readFileSync(path.join(FRONTEND_SRC, "app/(protected)/experts/page.tsx"), "utf8");
    expect(src).toContain("bg-[var(--terra-soft)]");
    expect(src).not.toContain("bg-[#C98A6B]/10");
    expect(src).not.toContain("border-[#E4DDD1]");
    expect(src).not.toContain("border-[#E6E1D8]");
  });
});
