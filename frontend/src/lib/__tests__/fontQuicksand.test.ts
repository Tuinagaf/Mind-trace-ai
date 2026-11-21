import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const FRONTEND_SRC = path.resolve(__dirname, "../..");
const LAYOUT_PATH = path.join(FRONTEND_SRC, "app", "layout.tsx");
const GLOBALS_PATH = path.join(FRONTEND_SRC, "app", "globals.css");
const TAILWIND_PATH = path.resolve(FRONTEND_SRC, "../tailwind.config.ts");

function walkTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "__tests__" || entry.name === "node_modules") continue;
      out.push(...walkTsFiles(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

describe("Font Quicksand migration", () => {
  it("declares Quicksand with weights 500, 600, 700 and --font-sans / --font-heading in layout.tsx", () => {
    const layout = fs.readFileSync(LAYOUT_PATH, "utf8");
    expect(layout).toContain("Quicksand");
    expect(layout).not.toContain("Nunito");
    expect(layout).toContain("500");
    expect(layout).toContain("600");
    expect(layout).toContain("700");
    expect(layout).toContain("--font-sans");
    expect(layout).toContain("--font-heading");
  });

  it("maps sans and heading to Quicksand with system-ui, sans-serif fallback in tailwind.config.ts & globals.css", () => {
    const tw = fs.readFileSync(TAILWIND_PATH, "utf8");
    const globals = fs.readFileSync(GLOBALS_PATH, "utf8");
    expect(tw).toContain("Quicksand");
    expect(tw).toContain("system-ui");
    expect(tw).toContain("sans-serif");
    expect(tw).not.toContain("Nunito");
    expect(globals).toContain("Quicksand");
    expect(globals).not.toContain("Nunito");
    expect(globals).toContain("system-ui");
    expect(globals).toContain("sans-serif");
  });

  it("has no Nunito references remaining in frontend/src", () => {
    const hits: string[] = [];
    for (const file of walkTsFiles(FRONTEND_SRC)) {
      const content = fs.readFileSync(file, "utf8");
      if (/Nunito/i.test(content)) {
        hits.push(path.relative(FRONTEND_SRC, file));
      }
    }
    expect(hits).toEqual([]);
  });
});
