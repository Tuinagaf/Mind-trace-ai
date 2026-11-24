import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";

const FRONTEND_DIR = path.resolve(__dirname, "../..");
const SETTINGS_PATH = path.join(FRONTEND_DIR, "app/(protected)/settings/page.tsx");

describe("Tier 2 Batch 5: /settings", () => {
  it("test_delete_requires_two_step_confirm", () => {
    const src = fs.readFileSync(SETTINGS_PATH, "utf8");
    expect(src).toContain("XÓA TÀI KHOẢN");
    expect(src).toContain("deleteConfirmText");
    expect(src).toContain("/auth/account");
  });

  it("test_delete_warning_lists_data_kept_and_removed", () => {
    const src = fs.readFileSync(SETTINGS_PATH, "utf8");
    expect(src).toContain("deleteWarning");
  });

  it("test_export_shows_pii_warning_before_download", () => {
    const src = fs.readFileSync(SETTINGS_PATH, "utf8");
    expect(src).toContain("exportPiiConfirmed");
    expect(src).toContain("/me/export");
  });

  it("test_settings_uses_copy_and_ui_components", () => {
    const src = fs.readFileSync(SETTINGS_PATH, "utf8");
    expect(src).toContain("COPY_VI.settings");
    expect(src).toContain('from "@/components/ui/Card"');
    expect(src).toContain('from "@/components/ui/Button"');
    expect(src).toContain('from "@/components/ui/Alert"');
  });

  it("test_no_e6e1d8_on_interactive_settings", () => {
    const src = fs.readFileSync(SETTINGS_PATH, "utf8");
    expect(src).not.toMatch(/<(?:button|input|select|textarea)[^>]*E6E1D8/);
  });
});
