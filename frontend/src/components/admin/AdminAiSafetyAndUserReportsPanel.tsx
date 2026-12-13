"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Eye,
  EyeOff,
  Flag,
  Image as ImageIcon,
  Lock,
  MessageSquare,
  Power,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserX,
  X,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { apiClient, apiRequest } from "@/lib/apiClient";
import { cn, formatDateVi } from "@/lib/utils";

interface AiSafetyConfig {
  enabled: boolean;
  updated_at: string | null;
  flagged_open_count: number;
  total_scanned_count: number;
  has_gemini_key: boolean;
}

interface AiSafetyAlertItem {
  post_id: string;
  title: string;
  content_preview: string;
  topic_code: string | null;
  author_label: string;
  is_hidden: boolean;
  ai_safety_status: string;
  ai_safety_score: number;
  ai_safety_reason: string;
  ai_scanned_at: string | null;
  created_at: string | null;
}

interface AdminUserReportItem {
  id: string;
  reporter_id: string;
  reporter_name: string;
  reported_user_id: string;
  reported_user_name: string;
  reported_user_is_active: boolean;
  reason: string;
  details: string | null;
  has_evidence_image: boolean;
  evidence_image_url: string | null;
  grant_chat_access: boolean;
  status: string;
  admin_action: string | null;
  admin_note: string | null;
  created_at: string | null;
}

interface InspectedChatMessage {
  id: string;
  sender_id: string;
  sender_name?: string;
  is_reported_user: boolean;
  message_type: string;
  content: string;
  created_at: string | null;
}

export function AdminAiSafetyAndUserReportsPanel() {
  // AI Safety state
  const [aiConfig, setAiConfig] = useState<AiSafetyConfig | null>(null);
  const [aiAlerts, setAiAlerts] = useState<AiSafetyAlertItem[]>([]);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiMessage, setAiMessage] = useState<string | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);

  // User Reports (Messenger-style) state
  const [reportFilter, setReportFilter] = useState<"pending" | "resolved" | "all">("pending");
  const [userReports, setUserReports] = useState<AdminUserReportItem[]>([]);
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [reportBusyId, setReportBusyId] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);
  const [reportError, setReportError] = useState<string | null>(null);

  // Evidence / Chat Inspection Modals
  const [previewEvidenceUrl, setPreviewEvidenceUrl] = useState<string | null>(null);
  const [loadingEvidenceId, setLoadingEvidenceId] = useState<string | null>(null);
  const [inspectedChat, setInspectedChat] = useState<{
    report: AdminUserReportItem;
    messages: InspectedChatMessage[];
  } | null>(null);
  const [chatLoadingId, setChatLoadingId] = useState<string | null>(null);

  const handleOpenEvidenceImage = async (rep: AdminUserReportItem) => {
    if (!rep.evidence_image_url) return;
    setLoadingEvidenceId(rep.id);
    setReportError(null);
    try {
      const blobUrl = await apiClient.fetchBlobUrl(rep.evidence_image_url);
      setPreviewEvidenceUrl((prev) => {
        if (prev && prev.startsWith("blob:")) URL.revokeObjectURL(prev);
        return blobUrl;
      });
    } catch {
      setReportError("Không thể tải ảnh minh chứng báo cáo.");
    } finally {
      setLoadingEvidenceId(null);
    }
  };

  const handleCloseEvidenceImage = () => {
    setPreviewEvidenceUrl((prev) => {
      if (prev && prev.startsWith("blob:")) URL.revokeObjectURL(prev);
      return null;
    });
  };

  const loadAiSafety = useCallback(async () => {
    try {
      const [cfg, alerts] = await Promise.all([
        apiRequest<AiSafetyConfig>("/api/v1/admin/ai-safety/config"),
        apiRequest<AiSafetyAlertItem[]>("/api/v1/admin/ai-safety/alerts"),
      ]);
      setAiConfig(cfg);
      setAiAlerts(Array.isArray(alerts) ? alerts : []);
    } catch {
      setAiError("Không thể tải cấu hình AI quét nội dung độc hại.");
    }
  }, []);

  const loadUserReports = useCallback(async () => {
    try {
      const rows = await apiRequest<AdminUserReportItem[]>(
        `/api/v1/admin/user-reports?status=${reportFilter}&limit=50`
      );
      setUserReports(Array.isArray(rows) ? rows : []);
    } catch {
      setReportError("Không thể tải danh sách báo cáo người dùng.");
    }
  }, [reportFilter]);

  useEffect(() => {
    void loadAiSafety();
  }, [loadAiSafety]);

  useEffect(() => {
    void loadUserReports();
  }, [loadUserReports]);

  const handleToggleAiScanner = async () => {
    if (!aiConfig) return;
    setAiBusy(true);
    setAiMessage(null);
    setAiError(null);
    try {
      const next = await apiRequest<AiSafetyConfig>("/api/v1/admin/ai-safety/config", {
        method: "PATCH",
        body: { enabled: !aiConfig.enabled },
      });
      setAiConfig(next);
      setAiMessage(
        next.enabled
          ? "Đã BẬT AI tự động quét bài viết độc hại. Các bài đăng mới sẽ được quét và cảnh báo tức thì."
          : "Đã TẮT AI tự động quét bài viết để tiết kiệm quota Gemini AI."
      );
    } catch {
      setAiError("Không thể cập nhật trạng thái công tắc AI quét nội dung.");
    } finally {
      setAiBusy(false);
    }
  };

  const handleScanRecent = async () => {
    setAiBusy(true);
    setAiMessage(null);
    setAiError(null);
    try {
      const res = await apiRequest<{ scanned_count: number; flagged_count: number }>(
        "/api/v1/admin/ai-safety/scan-recent?limit=10",
        { method: "POST" }
      );
      setAiMessage(
        `Đã quét ${res.scanned_count} bài viết gần nhất — phát hiện ${res.flagged_count} bài có dấu hiệu cần cảnh báo.`
      );
      await loadAiSafety();
    } catch {
      setAiError("Không thể chạy quét thủ công lúc này.");
    } finally {
      setAiBusy(false);
    }
  };

  const handleAlertAction = async (postId: string, action: "hide" | "dismiss") => {
    setAiBusy(true);
    setAiMessage(null);
    try {
      await apiRequest(`/api/v1/admin/ai-safety/alerts/${postId}/action`, {
        method: "POST",
        body: { action },
      });
      setAiMessage(
        action === "hide"
          ? "Đã ẩn bài viết độc hại khỏi Cộng đồng."
          : "Đã đánh dấu bài viết là an toàn và gỡ cảnh báo."
      );
      await loadAiSafety();
    } catch {
      setAiError("Không thể xử lý cảnh báo AI này.");
    } finally {
      setAiBusy(false);
    }
  };

  const handleInspectChat = async (report: AdminUserReportItem) => {
    setChatLoadingId(report.id);
    setReportError(null);
    try {
      const res = await apiRequest<{ report_id: string; audited: boolean; messages: InspectedChatMessage[] }>(
        `/api/v1/admin/user-reports/${report.id}/chat-messages`
      );
      setInspectedChat({ report, messages: res.messages || [] });
    } catch {
      setReportError("Không thể mở đoạn chat được cấp quyền này.");
    } finally {
      setChatLoadingId(null);
    }
  };

  const handleResolveUserReport = async (
    reportId: string,
    action: "warn" | "deactivate" | "dismiss"
  ) => {
    setReportBusyId(reportId);
    setReportMsg(null);
    setReportError(null);
    try {
      await apiRequest(`/api/v1/admin/user-reports/${reportId}/resolve`, {
        method: "POST",
        body: { action, note: (reportNotes[reportId] || "").trim() || undefined },
      });
      setReportMsg(
        action === "deactivate"
          ? "Đã xử lý báo cáo và tạm khóa tài khoản vi phạm."
          : action === "warn"
          ? "Đã ghi nhận cảnh cáo và thông báo kết quả cho người báo cáo."
          : "Đã đóng báo cáo người dùng."
      );
      await loadUserReports();
    } catch {
      setReportError("Không thể xử lý báo cáo người dùng lúc này.");
    } finally {
      setReportBusyId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* SECTION 1: AI TOXICITY SCANNER WITH QUOTA-SAVING TOGGLE */}
      <Card className="p-6 space-y-5 border-amber-500/30">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-border pb-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-300 text-[11px] font-bold">
              <Bot className="w-3.5 h-3.5" />
              <span>AI Kiểm duyệt An toàn Cộng đồng</span>
            </div>
            <h2 className="text-lg font-extrabold text-ink flex items-center gap-2">
              <ShieldAlert className="w-5 h-5 text-amber-600 dark:text-amber-400" />
              <span>Tự động quét bài viết độc hại bằng AI</span>
            </h2>
            <p className="text-xs text-ink-muted max-w-2xl leading-relaxed">
              Bật để AI tự động quét mọi bài viết cộng đồng mới và phát cảnh báo đỏ ngay khi phát hiện nội dung tự hại, công kích, thù ghét hoặc thông tin y khoa nguy hiểm.{" "}
              <strong>Tắt công tắc khi không cần thiết để tiết kiệm quota Gemini AI.</strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              disabled={aiBusy || !aiConfig}
              onClick={() => void handleToggleAiScanner()}
              aria-pressed={Boolean(aiConfig?.enabled)}
              data-testid="ai-safety-toggle-btn"
              className={cn(
                "min-h-[44px] px-5 py-2.5 rounded-full text-xs font-bold inline-flex items-center gap-2 border transition-all disabled:opacity-60",
                aiConfig?.enabled
                  ? "bg-primary text-[var(--primary-foreground)] border-primary shadow-sm"
                  : "bg-[var(--surface-secondary)] text-ink border-strong hover:border-primary"
              )}
            >
              <Power className="w-4 h-4" />
              <span>
                {aiConfig?.enabled ? "AI Quét tự động: ĐANG BẬT" : "AI Quét tự động: ĐANG TẮT"}
              </span>
            </button>

            <Button
              type="button"
              variant="secondary"
              disabled={aiBusy}
              onClick={() => void handleScanRecent()}
              className="min-h-[44px] border border-strong text-xs"
            >
              <RefreshCw className={cn("w-3.5 h-3.5", aiBusy && "animate-spin")} />
              <span>Quét nhanh 10 bài gần nhất</span>
            </Button>
          </div>
        </div>

        {/* Status Summary Strip */}
        {aiConfig && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="rounded-2xl border border-border bg-[var(--surface-secondary)]/60 p-3.5">
              <p className="text-[11px] font-semibold text-ink-muted">Trạng thái tiết kiệm Quota</p>
              <p className="text-sm font-extrabold text-ink mt-0.5">
                {aiConfig.enabled ? "Đang quét tự động bài mới" : "Đang tắt (0 lượt gọi AI)"}
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-[var(--surface-secondary)]/60 p-3.5">
              <p className="text-[11px] font-semibold text-ink-muted">Cảnh báo độc hại đang mở</p>
              <p className="text-sm font-extrabold text-rose-600 mt-0.5">
                {aiConfig.flagged_open_count} bài viết cần xem xét
              </p>
            </div>
            <div className="rounded-2xl border border-border bg-[var(--surface-secondary)]/60 p-3.5">
              <p className="text-[11px] font-semibold text-ink-muted">Tổng bài viết đã quét</p>
              <p className="text-sm font-extrabold text-primary mt-0.5">
                {aiConfig.total_scanned_count} bài
              </p>
            </div>
          </div>
        )}

        {aiMessage && <Alert variant="info">{aiMessage}</Alert>}
        {aiError && <Alert variant="warning">{aiError}</Alert>}

        {/* AI Flagged Posts List */}
        {aiAlerts.length === 0 ? (
          <div className="rounded-2xl border border-border bg-[var(--surface-secondary)]/50 p-4 text-xs text-ink-muted flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
            <span>Hiện không có bài viết cộng đồng nào bị AI cảnh báo độc hại.</span>
          </div>
        ) : (
          <div className="space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-600 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4" />
              <span>Danh sách cảnh báo từ AI ({aiAlerts.length})</span>
            </h3>
            {aiAlerts.map((alertItem) => (
              <div
                key={alertItem.post_id}
                className="rounded-2xl border border-rose-500/35 bg-rose-500/5 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="px-2.5 py-0.5 rounded-full bg-rose-600 text-white text-[11px] font-bold">
                        Rủi ro {alertItem.ai_safety_score}/100
                      </span>
                      <span className="text-xs font-semibold text-ink">{alertItem.author_label}</span>
                      {alertItem.created_at && (
                        <span className="text-[11px] text-ink-muted">
                          • {formatDateVi(alertItem.created_at)}
                        </span>
                      )}
                    </div>
                    <h4 className="text-sm font-bold text-ink">{alertItem.title}</h4>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      disabled={aiBusy}
                      onClick={() => void handleAlertAction(alertItem.post_id, "hide")}
                      className="text-xs px-3.5 py-1.5"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      <span>Ẩn bài viết</span>
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={aiBusy}
                      onClick={() => void handleAlertAction(alertItem.post_id, "dismiss")}
                      className="text-xs px-3.5 py-1.5 border border-strong"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Đánh dấu an toàn</span>
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-rose-700 dark:text-rose-300 font-semibold">
                  Lý do AI cảnh báo: {alertItem.ai_safety_reason}
                </p>
                <p className="text-xs text-ink/85 bg-[var(--card)] border border-border rounded-xl p-3">
                  {alertItem.content_preview}
                </p>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* SECTION 2: MESSENGER-STYLE USER REPORTS */}
      <Card className="p-6 space-y-4 border-primary/25">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Flag className="w-4 h-4 text-rose-500" />
              <span>Báo cáo người dùng kiểu Messenger (Minh chứng & Quyền xem chat)</span>
            </h2>
            <p className="text-xs text-ink-muted">
              Xử lý tố cáo hành vi quấy rối/vi phạm giữa người dùng kèm ảnh chụp minh chứng hoặc đoạn chat đã được người báo cáo cấp quyền truy cập (có ghi Audit Log).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ["pending", "Chờ xử lý"],
                ["resolved", "Đã xử lý"],
                ["all", "Tất cả"],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setReportFilter(val)}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors",
                  reportFilter === val
                    ? "bg-primary text-[var(--primary-foreground)] border-primary"
                    : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:text-ink"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {reportMsg && <Alert variant="info">{reportMsg}</Alert>}
        {reportError && <Alert variant="warning">{reportError}</Alert>}

        {userReports.length === 0 ? (
          <div className="rounded-2xl border border-border bg-[var(--surface-secondary)]/50 p-5 text-center text-xs text-ink-muted">
            Chưa có báo cáo người dùng nào trong mục này.
          </div>
        ) : (
          <div className="space-y-4">
            {userReports.map((rep) => (
              <div
                key={rep.id}
                className="rounded-2xl border border-border bg-[var(--surface-secondary)]/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1 text-xs">
                    <p className="font-bold text-ink text-sm">
                      {rep.reporter_name}{" "}
                      <span className="font-normal text-ink-muted">báo cáo</span>{" "}
                      <span className="text-rose-600">{rep.reported_user_name}</span>
                    </p>
                    <p className="text-ink-muted">
                      Lý do: <strong className="text-ink">{rep.reason}</strong>
                      {rep.created_at ? ` • ${formatDateVi(rep.created_at)}` : ""}
                    </p>
                    {rep.details && (
                      <p className="text-ink/90 bg-[var(--card)] border border-border rounded-xl p-2.5 mt-1">
                        {rep.details}
                      </p>
                    )}
                  </div>

                  <span
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-bold",
                      rep.status === "pending"
                        ? "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                        : "bg-[var(--sage-soft)] text-primary"
                    )}
                  >
                    {rep.status === "pending" ? "Chờ xử lý" : `Đã xử lý (${rep.admin_action || rep.status})`}
                  </span>
                </div>

                {/* Evidence & Chat Inspection Buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {rep.has_evidence_image && rep.evidence_image_url && (
                    <button
                      type="button"
                      disabled={loadingEvidenceId === rep.id}
                      onClick={() => void handleOpenEvidenceImage(rep)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border bg-[var(--card)] hover:border-primary text-xs font-semibold text-ink transition-colors disabled:opacity-60"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-primary" />
                      <span>
                        {loadingEvidenceId === rep.id ? "Đang tải ảnh..." : "Xem ảnh minh chứng"}
                      </span>
                    </button>
                  )}

                  {rep.grant_chat_access ? (
                    <button
                      type="button"
                      disabled={chatLoadingId === rep.id}
                      onClick={() => void handleInspectChat(rep)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-primary/40 bg-[var(--sage-soft)] text-primary text-xs font-bold hover:opacity-90 transition-opacity"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>
                        {chatLoadingId === rep.id
                          ? "Đang giải mã đoạn chat..."
                          : "Xem đoạn chat đã được cấp quyền (Audit)"}
                      </span>
                    </button>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted px-2.5 py-1 rounded-lg bg-[var(--card)] border border-border">
                      <Lock className="w-3 h-3" />
                      <span>Không cấp quyền đọc chat</span>
                    </span>
                  )}
                </div>

                {rep.status === "pending" && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-border/70">
                    <input
                      type="text"
                      value={reportNotes[rep.id] || ""}
                      onChange={(e) =>
                        setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                      }
                      placeholder="Ghi chú xử lý của Quản trị viên..."
                      className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
                    />
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={reportBusyId === rep.id}
                        onClick={() => void handleResolveUserReport(rep.id, "warn")}
                        className="text-xs px-3 py-2 border border-strong"
                      >
                        <Eye className="w-3.5 h-3.5" />
                        <span>Cảnh cáo</span>
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        disabled={reportBusyId === rep.id}
                        onClick={() => void handleResolveUserReport(rep.id, "deactivate")}
                        className="text-xs px-3 py-2"
                      >
                        <UserX className="w-3.5 h-3.5" />
                        <span>Khóa tài khoản</span>
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={reportBusyId === rep.id}
                        onClick={() => void handleResolveUserReport(rep.id, "dismiss")}
                        className="text-xs px-3 py-2 border border-border"
                      >
                        <span>Đóng</span>
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* Evidence Image Lightbox Modal */}
      {previewEvidenceUrl && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={handleCloseEvidenceImage}
        >
          <div className="relative max-w-3xl w-full space-y-2" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleCloseEvidenceImage}
                className="w-9 h-9 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"
                aria-label="Đóng ảnh minh chứng"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <img
              src={previewEvidenceUrl}
              alt="Ảnh minh chứng báo cáo"
              className="w-full max-h-[78vh] object-contain rounded-2xl border border-white/20 bg-black"
            />
          </div>
        </div>
      )}

      {/* Granted Chat Inspection Modal */}
      {inspectedChat && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setInspectedChat(null)}
        >
          <Card
            className="w-full max-w-2xl max-h-[82vh] flex flex-col p-6 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 className="text-base font-bold text-ink">
                  Đoạn chat được cấp quyền kiểm duyệt
                </h3>
                <p className="text-xs text-ink-muted">
                  Giữa <strong>{inspectedChat.report.reporter_name}</strong> và{" "}
                  <strong className="text-rose-600">{inspectedChat.report.reported_user_name}</strong> • Đã ghi nhận Audit Log.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setInspectedChat(null)}
                className="p-1.5 rounded-full hover:bg-surface-muted text-ink-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
              {inspectedChat.messages.length === 0 ? (
                <p className="text-xs text-ink-muted text-center py-6">
                  Chưa có tin nhắn nào giữa hai tài khoản này.
                </p>
              ) : (
                inspectedChat.messages.map((m) => (
                  <div
                    key={m.id}
                    className={cn(
                      "rounded-2xl p-3 text-xs space-y-1 border",
                      m.is_reported_user
                        ? "bg-rose-500/10 border-rose-500/30 ml-6"
                        : "bg-[var(--surface-secondary)] border-border mr-6"
                    )}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                      <span className="font-bold text-ink">
                        {m.is_reported_user
                          ? `${m.sender_name || inspectedChat.report.reported_user_name} (Bị báo cáo)`
                          : `${m.sender_name || inspectedChat.report.reporter_name} (Người báo cáo)`}
                      </span>
                      <span>{m.created_at ? formatDateVi(m.created_at) : ""}</span>
                    </div>
                    <p className="text-ink whitespace-pre-wrap leading-relaxed">{m.content}</p>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      )}
    </div>
  );
}
