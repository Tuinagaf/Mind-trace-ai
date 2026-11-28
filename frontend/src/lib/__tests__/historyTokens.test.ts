import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const historyPath = path.resolve(__dirname, "../../app/(protected)/history/page.tsx");

describe("History page: semantic tokens", () => {
  it("history/page.tsx has no hardcoded hex colors (bg-[#, text-[#, border-[#)", () => {
    const content = fs.readFileSync(historyPath, "utf-8");
    expect(content).not.toMatch(/(?:bg|text|border)-\[#/);
  });
});
