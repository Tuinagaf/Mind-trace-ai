import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");
const layoutSrc = fs.readFileSync(path.join(srcRoot, "app/layout.tsx"), "utf-8");
const switcherSrc = fs.readFileSync(path.join(srcRoot, "components/ui/ThemeSwitcher.tsx"), "utf-8");

describe("SSR theme attribute from mt_theme cookie", () => {
  it("layout.tsx imports cookies from next/headers and sets data-theme={theme} on <html>", () => {
    expect(layoutSrc).toContain('from "next/headers"');
    expect(layoutSrc).toContain("cookies()");
    expect(layoutSrc).toContain("mt_theme");
    expect(layoutSrc).toMatch(/<html[^>]*data-theme=\{theme\}/);
    expect(layoutSrc).toContain("suppressHydrationWarning");
  });

  it("ThemeSwitcher.tsx initializes state from cookie without waiting for useEffect and writes cookie on toggle", () => {
    expect(switcherSrc).toMatch(/useState<"light" \| "dark">\(/);
    expect(switcherSrc).not.toContain('useState<"light" | "dark">("light")');
    expect(switcherSrc).toContain("mt_theme=");
  });
});
