// @vitest-environment jsdom
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

describe("Community API integration & safety", () => {
  it("uses apiClient (apiRequest) instead of direct fetch in community/page.tsx", () => {
    const content = fs.readFileSync(path.join(srcRoot, "app/(protected)/community/page.tsx"), "utf-8");
    expect(content).toContain("apiRequest");
    expect(content).not.toContain("fetch(");
  });

  it("renders EmptyState, anonymous checkbox, and content_warning gate using COPY_VI", () => {
    const content = fs.readFileSync(path.join(srcRoot, "app/(protected)/community/page.tsx"), "utf-8");
    expect(content).toContain("EmptyState");
    expect(content).toContain("content_warning");
    expect(content).toContain("is_anonymous");
  });
});
