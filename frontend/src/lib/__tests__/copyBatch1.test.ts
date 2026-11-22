import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { COPY_VI } from "../../../../shared/copy/vi";

const FRONTEND_SRC = path.resolve(__dirname, "../..");
const VI_RE =
  /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/;

function countHardcodedViLines(relPath: string): string[] {
  const full = path.join(FRONTEND_SRC, relPath);
  const lines = fs.readFileSync(full, "utf8").split("\n");
  const hits: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim();
    if (t.startsWith("//") || t.startsWith("*") || t.startsWith("/*") || t.startsWith("{/*")) {
      continue;
    }
    if (VI_RE.test(lines[i])) {
      hits.push(`${relPath}:${i + 1}: ${t.slice(0, 60)}`);
    }
  }
  return hits;
}

describe("Phase 5 Copy Batch 1", () => {
  it("test_auth_strings_come_from_copy", () => {
    expect(countHardcodedViLines("app/(auth)/login/page.tsx")).toEqual([]);
    expect(countHardcodedViLines("app/(auth)/register/page.tsx")).toEqual([]);
    expect((COPY_VI as Record<string, unknown>).auth).toBeDefined();
  });

  it("test_journal_strings_come_from_copy", () => {
    expect(countHardcodedViLines("app/(protected)/journal/page.tsx")).toEqual([]);
    expect(COPY_VI.journal).toBeDefined();
  });

  it("test_screening_strings_come_from_copy", () => {
    expect(countHardcodedViLines("app/(protected)/screening/page.tsx")).toEqual([]);
    expect((COPY_VI as Record<string, unknown>).screening).toBeDefined();
  });

  it("test_copy_keys_exist", () => {
    expect(typeof COPY_VI.journal.listRefreshed).toBe("string");
    expect((COPY_VI as Record<string, unknown>).auth).toBeDefined();
    expect((COPY_VI as Record<string, unknown>).screening).toBeDefined();
  });
});
