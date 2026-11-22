import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FRONTEND_SRC = path.resolve(__dirname, "../..");

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name === "__tests__" || e.name === "node_modules") continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx)$/.test(e.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("Interactive border contrast (>= 3:1)", () => {
  it("test_no_e6e1d8_on_interactive_in_src", () => {
    const hits: string[] = [];
    for (const file of walk(FRONTEND_SRC)) {
      const lines = fs.readFileSync(file, "utf8").split("\n");
      for (let i = 0; i < lines.length; i++) {
        if (lines[i].includes("border-[#E6E1D8]")) {
          const ctx = lines.slice(Math.max(0, i - 6), i + 1).join(" ");
          if (/<(input|textarea|select|button)\b/i.test(ctx)) {
            hits.push(`${path.relative(FRONTEND_SRC, file)}:${i + 1}`);
          }
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
