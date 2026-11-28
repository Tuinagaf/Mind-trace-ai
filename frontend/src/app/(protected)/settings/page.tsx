"use client";

import React, { useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Lock, Download, Trash2, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Input } from "@/components/ui/Input";
import { apiClient } from "@/lib/apiClient";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function SettingsPage() {
  const router = useRouter();
  const [dataConsent, setDataConsent] = useState(true);
  const [analyticsConsent, setAnalyticsConsent] = useState(true);
  const [anonymizeCommunity, setAnonymizeCommunity] = useState(true);

  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [exportPiiConfirmed, setExportPiiConfirmed] = useState(false);
  const [exportNotice, setExportNotice] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const s = COPY_VI.settings;

  const handleExportData = async () => {
    if (!exportPiiConfirmed) return;
    try {
      const data = await apiClient.get<Record<string, unknown>>("/me/export");
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "mindtrace-export.json";
      a.click();
      URL.revokeObjectURL(url);
      setExportNotice(true);
      setShowExportConfirm(false);
      setTimeout(() => setExportNotice(false), 3000);
    } catch {
      setErrorMsg("Không thể xuất dữ liệu lúc này.");
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText !== s.deleteConfirmPhrase) return;
    setIsDeleting(true);
    setErrorMsg(null);
    try {
      await apiClient.delete("/auth/account", {
        body: JSON.stringify({ confirm: "XÓA TÀI KHOẢN" }),
      });
      if (typeof window !== "undefined") {
        localStorage.clear();
        sessionStorage.clear();
      }
      router.push("/login");
    } catch {
      setErrorMsg("Không thể xóa tài khoản lúc này.");
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div className="border-b border-[var(--border-strong)] pb-4">
        <h1 className="text-2xl font-extrabold text-ink">{s.title}</h1>
        <p className="text-xs text-ink-muted mt-1">{s.subtitle}</p>
      </div>

      {/* Privacy & Consent Section */}
      <Card className="p-6 space-y-5">
        <h3 className="text-sm font-bold text-ink flex items-center gap-2">
          <Shield className="w-4 h-4 text-primary" />
          {s.consentTitle}
        </h3>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-muted border border-[var(--border-strong)]">
            <div>
              <p className="text-xs font-semibold text-ink">{s.dataConsentLabel}</p>
              <p className="text-[11px] text-ink-muted">{s.dataConsentDesc}</p>
            </div>
            <input
              type="checkbox"
              checked={dataConsent}
              onChange={(e) => setDataConsent(e.target.checked)}
              className="accent-primary w-4 h-4"
            />
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-muted border border-[var(--border-strong)]">
            <div>
              <p className="text-xs font-semibold text-ink">{s.anonymizeLabel}</p>
              <p className="text-[11px] text-ink-muted">{s.anonymizeDesc}</p>
            </div>
            <input
              type="checkbox"
              checked={anonymizeCommunity}
              onChange={(e) => setAnonymizeCommunity(e.target.checked)}
              className="accent-primary w-4 h-4"
            />
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-surface-muted border border-[var(--border-strong)]">
            <div>
              <p className="text-xs font-semibold text-ink">{s.analyticsLabel}</p>
              <p className="text-[11px] text-ink-muted">{s.analyticsDesc}</p>
            </div>
            <input
              type="checkbox"
              checked={analyticsConsent}
              onChange={(e) => setAnalyticsConsent(e.target.checked)}
              className="accent-primary w-4 h-4"
            />
          </div>
        </div>
      </Card>

      {/* Data Export & Deletion Controls */}
      <Card className="p-6 space-y-4">
        <h3 className="text-sm font-bold text-ink flex items-center gap-2">
          <Lock className="w-4 h-4 text-accent" />
          {s.dataControlTitle}
        </h3>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-muted border border-[var(--border-strong)]">
          <div>
            <p className="text-xs font-semibold text-ink">{s.exportTitle}</p>
            <p className="text-[11px] text-ink-muted">{s.exportDesc}</p>
          </div>
          <Button
            variant="secondary"
            onClick={() => setShowExportConfirm((v) => !v)}
            className="min-h-[44px] flex items-center gap-2 flex-shrink-0 border-[var(--border-strong)]"
          >
            <Download className="w-3.5 h-3.5" />
            <span>{s.exportButton}</span>
          </Button>
        </div>

        {showExportConfirm && (
          <Alert variant="warning" className="space-y-3">
            <p className="text-xs text-ink">{s.exportPiiWarning}</p>
            <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
              <input
                type="checkbox"
                checked={exportPiiConfirmed}
                onChange={(e) => setExportPiiConfirmed(e.target.checked)}
                className="accent-primary w-4 h-4"
              />
              <span>{s.exportPiiCheckbox}</span>
            </label>
            <div className="flex items-center gap-2">
              <Button
                variant="primary"
                disabled={!exportPiiConfirmed}
                onClick={handleExportData}
                className="border-[var(--border-strong)]"
              >
                {s.exportButton}
              </Button>
              <Button variant="ghost" onClick={() => setShowExportConfirm(false)}>
                {s.cancelButton}
              </Button>
            </div>
          </Alert>
        )}

        {exportNotice && (
          <Alert variant="info" className="flex items-center gap-2 text-xs">
            <CheckCircle2 className="w-4 h-4" />
            <span>{s.exportNotice}</span>
          </Alert>
        )}

        {/* Delete Account */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-surface-muted border border-accent">
          <div>
            <p className="text-xs font-semibold text-accent">{s.deleteTitle}</p>
            <p className="text-[11px] text-ink-muted">{s.deleteDesc}</p>
          </div>
          <Button
            variant="danger"
            onClick={() => setShowDeleteConfirm(true)}
            className="min-h-[44px] bg-accent text-white flex items-center gap-2 flex-shrink-0 border-[var(--border-strong)]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{s.deleteButton}</span>
          </Button>
        </div>

        {showDeleteConfirm && (
          <Alert variant="crisis" className="space-y-3">
            <p className="text-xs text-ink">{s.deleteWarning}</p>
            <p className="text-xs font-semibold text-ink">{s.deleteConfirmLabel}</p>
            <Input
              value={deleteConfirmText}
              onChange={(e) => setDeleteConfirmText(e.target.value)}
              placeholder={s.deleteConfirmPhrase}
              className="border-[var(--border-strong)]"
            />
            <div className="flex items-center gap-2">
              <Button
                variant="danger"
                disabled={deleteConfirmText !== s.deleteConfirmPhrase || isDeleting}
                onClick={handleDeleteAccount}
                className="bg-accent text-white border-[var(--border-strong)]"
              >
                {s.deleteConfirmButton}
              </Button>
              <Button variant="ghost" onClick={() => setShowDeleteConfirm(false)}>
                {s.cancelButton}
              </Button>
            </div>
          </Alert>
        )}

        {errorMsg && <Alert variant="crisis">{errorMsg}</Alert>}
      </Card>
    </div>
  );
}
