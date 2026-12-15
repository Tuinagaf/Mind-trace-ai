"use client";

import React, { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Shield, Lock, Download, Trash2, CheckCircle2 } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { Input } from "@/components/ui/Input";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import { apiClient, ApiError } from "@/lib/apiClient";
import { COPY_VI } from "../../../../../shared/copy/vi";

interface ConsentSettingItem {
  key: string;
  granted: boolean;
  granted_at: string | null;
  revoked_at: string | null;
  version: string;
}

interface ConsentsApiResponse {
  items?: ConsentSettingItem[];
}

const DEFAULT_CONSENT_KEYS = [
  "personal_mood_view",
  "ai_deep_questions",
  "ai_proactive_checkin",
  "anonymous_analytics",
  "community_profile_public",
] as const;

export default function SettingsPage() {
  const router = useRouter();
  const s = COPY_VI.settings;

  const [consentItems, setConsentItems] = useState<ConsentSettingItem[]>([]);
  const [loadingConsents, setLoadingConsents] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
  const [consentError, setConsentError] = useState<string | null>(null);

  const [showExportConfirm, setShowExportConfirm] = useState(false);
  const [exportPiiConfirmed, setExportPiiConfirmed] = useState(false);
  const [exportNotice, setExportNotice] = useState(false);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadConsents = useCallback(async () => {
    setLoadingConsents(true);
    setConsentError(null);
    try {
      const data = await apiClient.get<ConsentsApiResponse>("/me/consents");
      if (Array.isArray(data?.items) && data.items.length > 0) {
        setConsentItems(data.items);
      } else {
        setConsentItems(
          DEFAULT_CONSENT_KEYS.map((key) => ({
            key,
            granted: false,
            granted_at: null,
            revoked_at: null,
            version: "2026-11-29",
          }))
        );
      }
    } catch (err) {
      setConsentError(err instanceof ApiError ? err.message : s.consentLoadError);
      setConsentItems(
        DEFAULT_CONSENT_KEYS.map((key) => ({
          key,
          granted: false,
          granted_at: null,
          revoked_at: null,
          version: "2026-11-29",
        }))
      );
    } finally {
      setLoadingConsents(false);
    }
  }, [s.consentLoadError]);

  useEffect(() => {
    void loadConsents();
  }, [loadConsents]);

  const handleToggleConsent = async (key: string, nextGranted: boolean) => {
    if (savingKey) return;
    setSavingKey(key);
    setConsentError(null);
    try {
      const updated = await apiClient.put<ConsentSettingItem>(
        `/me/consents/${encodeURIComponent(key)}`,
        { granted: nextGranted }
      );
      setConsentItems((prev) =>
        prev.map((item) => (item.key === key ? { ...item, ...updated } : item))
      );
    } catch (err) {
      setConsentError(err instanceof ApiError ? err.message : s.consentSaveError);
    } finally {
      setSavingKey(null);
    }
  };

  const getItemCopy = (key: string) => {
    const map: Record<string, { title: string; benefit: string; offConsequence: string }> = {
      personal_mood_view: {
        title: s.consentPersonalMoodTitle,
        benefit: s.consentPersonalMoodBenefit,
        offConsequence: s.consentPersonalMoodOff,
      },
      ai_deep_questions: {
        title: s.consentAiDeepTitle,
        benefit: s.consentAiDeepBenefit,
        offConsequence: s.consentAiDeepOff,
      },
      ai_proactive_checkin: {
        title: "Cho phép AI chủ động hỏi thăm như người bạn",
        benefit:
          "AI gửi lời hỏi thăm nhẹ nhàng theo xu hướng tâm trạng trong khung giờ 08:00–21:00 (tối đa 1 lần/24h) khi bạn lâu chưa ghé hoặc vừa qua giai đoạn căng thẳng.",
        offConsequence:
          "Tắt mục này sẽ dừng hoàn toàn mọi thông báo hỏi thăm chủ động từ AI; bạn vẫn trò chuyện bình thường bất cứ lúc nào.",
      },
      anonymous_analytics: {
        title: s.consentAnalyticsTitle,
        benefit: s.consentAnalyticsBenefit,
        offConsequence: s.consentAnalyticsOff,
      },
      community_profile_public: {
        title: s.consentCommunityPublicTitle,
        benefit: s.consentCommunityPublicBenefit,
        offConsequence: s.consentCommunityPublicOff,
      },
    };
    if (map[key]) {
      return map[key];
    }
    if (key.startsWith("share_with_expert_")) {
      const proId = key.slice("share_with_expert_".length);
      return {
        title: `${s.consentExpertPrefix} (#${proId.slice(0, 6)})`,
        benefit: s.consentExpertBenefit,
        offConsequence: s.consentExpertOff,
      };
    }
    return {
      title: key,
      benefit: s.dataConsentDesc,
      offConsequence: s.consentOffConsequencePrefix,
    };
  };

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

      {/* Granular Privacy & Consent v2 Section */}
      <Card className="p-6 space-y-4">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-ink flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary" />
            {s.consentTitle}
          </h3>
          <p className="text-xs text-ink-muted">{s.consentV2Intro}</p>
        </div>

        {consentError && <Alert variant="warning">{consentError}</Alert>}

        {loadingConsents ? (
          <LoadingSkeleton lines={4} />
        ) : (
          <div className="space-y-3">
            {consentItems.map((item) => {
              const info = getItemCopy(item.key);
              const isBusy = savingKey === item.key;
              return (
                <div
                  key={item.key}
                  className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 p-4 rounded-xl bg-surface-muted border border-[var(--border-strong)]"
                >
                  <div className="space-y-1.5 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-bold text-ink">{info.title}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                          item.granted
                            ? "border-primary text-primary bg-surface"
                            : "border-border text-ink-muted bg-canvas"
                        }`}
                      >
                        {item.granted ? s.consentStatusOn : s.consentStatusOff}
                      </span>
                    </div>
                    <p className="text-[11px] text-ink leading-relaxed">
                      <span className="font-semibold">{s.consentBenefitPrefix}</span> {info.benefit}
                    </p>
                    <p className="text-[11px] text-ink-muted leading-relaxed">
                      <span className="font-semibold">{s.consentOffConsequencePrefix}</span>{" "}
                      {info.offConsequence}
                    </p>
                  </div>

                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.granted}
                    aria-label={info.title}
                    data-testid={`consent-switch-${item.key}`}
                    disabled={isBusy}
                    onClick={() => void handleToggleConsent(item.key, !item.granted)}
                    className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors motion-reduce:transition-none focus:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
                      item.granted
                        ? "bg-primary border-primary"
                        : "bg-canvas border-border"
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 transform rounded-full bg-surface border border-border transition-transform motion-reduce:transition-none ${
                        item.granted ? "translate-x-6" : "translate-x-1"
                      }`}
                    />
                  </button>
                </div>
              );
            })}
          </div>
        )}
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
