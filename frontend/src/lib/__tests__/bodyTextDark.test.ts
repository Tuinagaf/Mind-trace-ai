import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const globalsCss = fs.readFileSync(
  path.resolve(__dirname, "../../app/globals.css"),
  "utf-8"
);

describe("Body default text & canvas in dark mode", () => {
  it("body rule uses color: var(--text-primary) instead of var(--sage-800)", () => {
    const bodyMatch = globalsCss.match(/\bbody\s*\{([^}]+)\}/);
    expect(bodyMatch, "body rule not found in globals.css").not.toBeNull();
    const bodyBlock = bodyMatch![1];
    expect(bodyBlock).toContain("color: var(--text-primary)");
    expect(bodyBlock).not.toContain("color: var(--sage-800)");
  });

  it("body uses background-color: var(--canvas) and --canvas is defined in dark theme", () => {
    const bodyMatch = globalsCss.match(/\bbody\s*\{([^}]+)\}/);
    expect(bodyMatch).not.toBeNull();
    expect(bodyMatch![1]).toContain("background-color: var(--canvas)");

    const darkMatch = globalsCss.match(/html\[data-theme="dark"\][^{]*\{([^}]+)\}/);
    expect(darkMatch).not.toBeNull();
    expect(darkMatch![1]).toMatch(/--canvas\s*:\s*#[0-9A-Fa-f]{6}/);
  });
});
