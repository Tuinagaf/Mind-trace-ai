import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_SRC = path.resolve(__dirname, "../..");
const SHARED_DIR = path.resolve(FRONTEND_SRC, "../../shared");

const CORE_FILES = [
  path.join(FRONTEND_SRC, "lib/utils.ts"),
  path.join(FRONTEND_SRC, "lib/apiClient.ts"),
  path.join(FRONTEND_SRC, "features/journal/journalPagination.ts"),
];

function listTsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listTsFiles(full));
    else if (entry.name.endsWith(".ts") && !entry.name.endsWith(".test.ts")) out.push(full);
  }
  return out;
}

describe("Core boundary: shared/ and core lib/", () => {
  it("core files do not reference window, document, localStorage, sessionStorage, next/, react, react-dom, or apiClient in journalPagination", () => {
    const forbidden = /\b(window|document|localStorage|sessionStorage)\b|from\s+["'](?:next\/|react|react-dom)/;
    for (const file of [...listTsFiles(SHARED_DIR), ...CORE_FILES]) {
      const src = fs.readFileSync(file, "utf8");
      expect(src, `Forbidden DOM/framework ref in ${file}`).not.toMatch(forbidden);
    }
    const jp = fs.readFileSync(path.join(FRONTEND_SRC, "features/journal/journalPagination.ts"), "utf8");
    expect(jp).not.toMatch(/\bapiClient\.(get|post|put|patch|delete|getWithMeta)/);
  });

  it("shared/ does not import anything from frontend/", () => {
    for (const file of listTsFiles(SHARED_DIR)) {
      const src = fs.readFileSync(file, "utf8");
      expect(src, `shared/ must not import frontend/: ${file}`).not.toMatch(/frontend\//);
    }
  });
});
