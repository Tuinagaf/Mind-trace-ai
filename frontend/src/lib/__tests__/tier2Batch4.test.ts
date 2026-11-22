import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COPY_VI } from "../../../../shared/copy/vi";
import { measureCopyDebt } from "../../../scripts/measure-copy-debt.mjs";

const FRONTEND_SRC = path.resolve(__dirname, "../..");
const BATCH4_FILES = [
  "app/(protected)/numerology/page.tsx",
  "app/(protected)/tarot/page.tsx",
  "app/(protected)/appointments/page.tsx",
  "app/(protected)/history/page.tsx",
  "app/(protected)/experts/page.tsx",
  "app/(protected)/community/page.tsx",
];

describe("Tier 2 Batch 4 Migration", () => {
  it("test_no_hardcoded_vietnamese_in_batch4", () => {
    const { byFile } = measureCopyDebt(FRONTEND_SRC);
    const hits = byFile.filter((item: { file: string }) => BATCH4_FILES.includes(item.file));
    expect(hits).toEqual([]);
  });

  it("test_uses_copy_batch4", () => {
    for (const group of ["numerology", "tarot", "appointments", "history", "experts", "community"] as const) {
      expect((COPY_VI as Record<string, unknown>)[group]).toBeDefined();
    }
    for (const f of BATCH4_FILES) {
      const content = fs.readFileSync(path.join(FRONTEND_SRC, f), "utf8");
      expect(content, `${f} should import COPY_VI`).toContain("COPY_VI");
    }
  });

  it("test_uses_ui_components_batch4", () => {
    for (const f of BATCH4_FILES) {
      const content = fs.readFileSync(path.join(FRONTEND_SRC, f), "utf8");
      expect(content, `${f} should use Card from @/components/ui/Card`).toContain("@/components/ui/Card");
    }
  });

  it("test_no_e6e1d8_on_interactive_batch4", () => {
    const hits: string[] = [];
    for (const f of BATCH4_FILES) {
      const lines = fs.readFileSync(path.join(FRONTEND_SRC, f), "utf8").split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes("border-[#E6E1D8]")) {
          const ctx = lines.slice(Math.max(0, i - 6), i + 1).join(" ");
          if (/<(input|textarea|select|button)\b/i.test(ctx)) {
            hits.push(`${f}:${i + 1}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
