import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("Local Quicksand font configuration", () => {
  const frontendRoot = path.resolve(__dirname, "../../..");

  it("has all three Quicksand woff2 files in public/fonts", () => {
    for (const file of [
      "Quicksand-Medium.woff2",
      "Quicksand-SemiBold.woff2",
      "Quicksand-Bold.woff2",
    ]) {
      expect(fs.existsSync(path.join(frontendRoot, "public/fonts", file))).toBe(true);
    }
  });

  it("uses next/font/local instead of next/font/google in layout.tsx", () => {
    const layoutText = fs.readFileSync(
      path.join(frontendRoot, "src/app/layout.tsx"),
      "utf-8"
    );
    expect(layoutText).not.toContain("next/font/google");
    expect(layoutText).toContain("next/font/local");
    expect(layoutText).toContain("Quicksand-Medium.woff2");
    expect(layoutText).toContain("Quicksand-SemiBold.woff2");
    expect(layoutText).toContain("Quicksand-Bold.woff2");
    expect(layoutText).toContain("--font-heading");
    expect(layoutText).toContain("500");
    expect(layoutText).toContain("600");
    expect(layoutText).toContain("700");
  });
});
