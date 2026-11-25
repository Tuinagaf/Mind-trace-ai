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
        <h1 className="text-2xl font-extrabold text-[#232925]">{s.title}</h1>
        <p className="text-xs text-[#646D67] mt-1">{s.subtitle}</p>
      </div>

      {/* Privacy & Consent Section */}
      <Card className="p-6 space-y-5">
        <h3 className="text-sm font-bold text-[#232925] flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#4A6B5D]" />
          {s.consentTitle}
        </h3>

        <div className="space-y-4">
          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F5] border border-[var(--border-strong)]">
            <div>
              <p className="text-xs font-semibold text-[#232925]">{s.dataConsentLabel}</p>
              <p className="text-[11px] text-[#646D67]">{s.dataConsentDesc}</p>
            </div>
            <input
              type="checkbox"
              checked={dataConsent}
              onChange={(e) => setDataConsent(e.target.checked)}
              className="accent-[#4A6B5D] w-4 h-4"
            />
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F5] border border-[var(--border-strong)]">
            <div>
              <p className="text-xs font-semibold text-[#232925]">{s.anonymizeLabel}</p>
              <p className="text-[11px] text-[#646D67]">{s.anonymizeDesc}</p>
            </div>
            <input
              type="checkbox"
              checked={anonymizeCommunity}
              onChange={(e) => setAnonymizeCommunity(e.target.checked)}
              className="accent-[#4A6B5D] w-4 h-4"
            />
          </div>

          <div className="flex items-center justify-between p-3.5 rounded-xl bg-[#FAF8F5] border border-[var(--border-strong)]">
            <div>
              <p className="text-xs font-semibold text-[#232925]">{s.analyticsLabel}</p>
              <p className="text-[11px] text-[#646D67]">{s.analyticsDesc}</p>
            </div>
            <input
              type="checkbox"
              checked={analyticsConsent}
              onChange={(e) => setAnalyticsConsent(e.target.checked)}
              className="accent-[#4A6B5D] w-4 h-4"
            />
          </div>
        </div>
      </Card>

      {/* Data Export & Deletion Controls */}
      <Card className="p-6 space-y-4">
        <h3 className="text-sm font-bold text-[#232925] flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#9A5D3F]" />
          {s.dataControlTitle}
        </h3>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-[#FAF8F5] border border-[var(--border-strong)]">
          <div>
            <p className="text-xs font-semibold text-[#232925]">{s.exportTitle}</p>
            <p className="text-[11px] text-[#646D67]">{s.exportDesc}</p>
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
            <p className="text-xs text-[#232925]">{s.exportPiiWarning}</p>
            <label className="flex items-center gap-2 text-xs text-[#232925] cursor-pointer">
              <input
                type="checkbox"
                checked={exportPiiConfirmed}
                onChange={(e) => setExportPiiConfirmed(e.target.checked)}
                className="accent-[#4A6B5D] w-4 h-4"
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
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-3.5 rounded-xl bg-[#F3EFE9] border border-[#9A5D3F]">
          <div>
            <p className="text-xs font-semibold text-[#9A5D3F]">{s.deleteTitle}</p>
            <p className="text-[11px] text-[#646D67]">{s.deleteDesc}</p>
          </div>
          <Button
            variant="danger"
            onClick={() => setShowDeleteConfirm(true)}
            className="min-h-[44px] bg-[#9A5D3F] text-white flex items-center gap-2 flex-shrink-0 border-[var(--border-strong)]"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{s.deleteButton}</span>
          </Button>
        </div>

        {showDeleteConfirm && (
          <Alert variant="crisis" className="space-y-3">
            <p className="text-xs text-[#232925]">{s.deleteWarning}</p>
            <p className="text-xs font-semibold text-[#232925]">{s.deleteConfirmLabel}</p>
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
                className="bg-[#9A5D3F] text-white border-[var(--border-strong)]"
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
