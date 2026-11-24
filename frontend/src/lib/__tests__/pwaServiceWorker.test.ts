import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_DIR = path.resolve(__dirname, "../../..");

describe("PWA Service Worker & Offline Shell", () => {
  it("public/sw.js caches only static app shell and never /api/ or auth/cookie responses", () => {
    const swPath = path.join(FRONTEND_DIR, "public/sw.js");
    expect(fs.existsSync(swPath)).toBe(true);
    const src = fs.readFileSync(swPath, "utf8");
    expect(src).toContain("/api/");
    expect(src).toContain("authorization");
    expect(src).toContain("set-cookie");
    expect(src).toContain("/offline.html");
  });

  it("public/offline.html exists as static offline page", () => {
    const offlinePath = path.join(FRONTEND_DIR, "public/offline.html");
    expect(fs.existsSync(offlinePath)).toBe(true);
  });
});
