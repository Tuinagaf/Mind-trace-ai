import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import tailwindConfig from "../../../tailwind.config";

const globalsCssPath = path.resolve(__dirname, "../../app/globals.css");
const globalsCss = fs.readFileSync(globalsCssPath, "utf-8");

const colors = (tailwindConfig.theme?.extend?.colors ?? {}) as Record<string, unknown>;

function resolveColorValue(key: string): string | undefined {
  const val = colors[key];
  if (typeof val === "string") return val;
  if (val && typeof val === "object" && "DEFAULT" in val) {
    const def = (val as Record<string, unknown>).DEFAULT;
    if (typeof def === "string") return def;
  }
  return undefined;
}

const REQUIRED_SEMANTIC_KEYS = [
  "ink",
  "ink-muted",
  "surface",
  "surface-muted",
  "surface-raised",
  "canvas",
  "border",
  "primary",
  "accent",
  "text-on-accent",
  "background",
  "foreground",
] as const;

describe("Tailwind semantic color tokens", () => {
  it("maps every semantic color class used in frontend/src in theme.extend.colors", () => {
    for (const key of REQUIRED_SEMANTIC_KEYS) {
      const value = resolveColorValue(key);
      expect(value, `Missing color mapping for "${key}" in tailwind.config.ts`).toBeDefined();
    }
  });

  it("maps every required semantic color to a CSS var(--...) defined in globals.css", () => {
    for (const key of REQUIRED_SEMANTIC_KEYS) {
      const value = resolveColorValue(key);
      expect(value, `Color "${key}" should be a CSS variable var(--...)`).toMatch(
        /^var\(--[a-z0-9-]+\)$/
      );
      const varName = value!.slice(4, -1);
      expect(globalsCss, `CSS variable ${varName} not found in globals.css`).toContain(
        `${varName}:`
      );
    }
  });
});
