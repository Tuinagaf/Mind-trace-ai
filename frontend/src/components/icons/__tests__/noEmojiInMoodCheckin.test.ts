import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

describe("EmotionalCheckinCard no-emoji check", () => {
  it("contains no emoji characters in EmotionalCheckinCard.tsx", () => {
    const filePath = path.resolve(
      __dirname,
      "../../dashboard/EmotionalCheckinCard.tsx"
    );
    const content = fs.readFileSync(filePath, "utf8");
    const emojiRegex = new RegExp("[\\u{1F300}-\\u{1FAFF}\\u{2600}-\\u{27BF}]", "u");
    expect(emojiRegex.test(content)).toBe(false);
  });
});
