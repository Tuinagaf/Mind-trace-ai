import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");
const globalsPath = path.join(srcRoot, "app/globals.css");

describe("UI sync with upstream keyframes & safety", () => {
  it("includes upstream hero keyframes in globals.css", () => {
    const css = fs.readFileSync(globalsPath, "utf-8");
    expect(css).toContain("@keyframes heroLogoFloat3D");
    expect(css).toContain("@keyframes heroPlatformShadow");
    expect(css).toContain("@keyframes heroOrbitSpin");
    expect(css).toContain("@keyframes heroAmbientPulse");
  });

  it("includes @media (prefers-reduced-motion: reduce) in globals.css", () => {
    const css = fs.readFileSync(globalsPath, "utf-8");
    expect(css).toContain("@media (prefers-reduced-motion: reduce)");
  });
});
