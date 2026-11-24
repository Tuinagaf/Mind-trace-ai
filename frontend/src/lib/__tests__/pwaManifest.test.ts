import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

const FRONTEND_SRC = path.resolve(__dirname, "../..");

describe("PWA Manifest & Layout Meta", () => {
  it("app/manifest.ts exists and defines standalone PWA manifest with token colors", () => {
    const manifestPath = path.join(FRONTEND_SRC, "app/manifest.ts");
    expect(fs.existsSync(manifestPath)).toBe(true);
    const src = fs.readFileSync(manifestPath, "utf8");
    expect(src).toContain('start_url: "/"');
    expect(src).toContain('display: "standalone"');
    expect(src).toContain("PALETTE");
    expect(src).toContain("192x192");
    expect(src).toContain("512x512");
  });

  it("app/layout.tsx defines viewportFit cover and apple-mobile-web-app-capable", () => {
    const layoutSrc = fs.readFileSync(path.join(FRONTEND_SRC, "app/layout.tsx"), "utf8");
    expect(layoutSrc).toContain('viewportFit: "cover"');
    expect(layoutSrc).toContain("appleWebApp");
    expect(layoutSrc).toContain("apple-touch-icon");
  });
});
