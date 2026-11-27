import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const srcRoot = path.resolve(__dirname, "../..");

describe("Frontend null-safety & session_hint guard", () => {
  it("uses optional chaining and EmptyState fallback for imageUrl in tarot/page.tsx", () => {
    const content = fs.readFileSync(path.join(srcRoot, "app/(protected)/tarot/page.tsx"), "utf-8");
    expect(content).toContain("item.card?.imageUrl");
    expect(content).toContain("EmptyState");
  });

  it("uses optional chaining and EmptyState fallback for imageUrl in SelfExplorationCard.tsx", () => {
    const content = fs.readFileSync(path.join(srcRoot, "components/dashboard/SelfExplorationCard.tsx"), "utf-8");
    expect(content).toContain("dailyCard?.imageUrl");
    expect(content).toContain("EmptyState");
  });

  it("checks session_hint cookie before calling /auth/refresh on mount in AuthContext.tsx", () => {
    const content = fs.readFileSync(path.join(srcRoot, "features/auth/AuthContext.tsx"), "utf-8");
    expect(content).toContain("session_hint");
  });

  it("does not access item.card.nameVi without optional chaining in tarot/page.tsx", () => {
    const content = fs.readFileSync(path.join(srcRoot, "app/(protected)/tarot/page.tsx"), "utf-8");
    expect(content).not.toContain("item.card.nameVi");
    expect(content).not.toContain("item.card.element");
    expect(content).not.toContain("item.card.keywords");
    expect(content).not.toContain("item.card.meaningUpright");
    expect(content).not.toContain("item.card.reflectionPrompt");
  });

  it("does not access dailyCard.nameVi without optional chaining in SelfExplorationCard.tsx", () => {
    const content = fs.readFileSync(path.join(srcRoot, "components/dashboard/SelfExplorationCard.tsx"), "utf-8");
    expect(content).not.toContain("dailyCard.nameVi");
    expect(content).not.toContain("dailyCard.reflectionPrompt");
  });
});
