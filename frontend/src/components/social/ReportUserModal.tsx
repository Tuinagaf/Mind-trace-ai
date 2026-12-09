"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Flag, Image as ImageIcon, ShieldCheck, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError, apiRequest } from "@/lib/apiClient";
import { cn } from "@/lib/utils";

const REPORT_REASONS = [
  "Quấy rối hoặc đe dọa trong tin nhắn",
  "Ngôn từ thù ghét, xúc phạm nặng nề",
  "Lừa đảo tài chính / Spam quảng cáo",
  "Nội dung kích động gây hại / vi phạm cộng đồng",
  "Giả mạo chuyên gia hoặc danh tính",
];

interface ReportUserModalProps {
  open: boolean;
  targetUserId: string;
  targetDisplayName: string;
  canGrantChatAccess?: boolean;
  onClose: () => void;
}

export function ReportUserModal({
  open,
  targetUserId,
  targetDisplayName,
  canGrantChatAccess = true,
  onClose,
}: ReportUserModalProps) {
  const [reason, setReason] = useState(REPORT_REASONS[0]);
  const [details, setDetails] = useState("");
  const [grantChatAccess, setGrantChatAccess] = useState(canGrantChatAccess);
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!evidenceFile) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(evidenceFile);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [evidenceFile]);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!evidenceFile && !grantChatAccess) {
      setError("Vui lòng tải ảnh minh chứng hoặc cấp quyền cho Quản trị viên xem đoạn chat để xử lý.");
      return;
    }
    setSubmitting(true);
    try {
      const fd = new FormData();
      fd.append("reason", reason);
      fd.append("details", details.trim());
      fd.append("grant_chat_access", grantChatAccess ? "true" : "false");
      if (evidenceFile) {
        fd.append("evidence_image", evidenceFile);
      }
      await apiRequest(`/api/v1/social/users/${encodeURIComponent(targetUserId)}/report`, {
        method: "POST",
        body: fd,
      });
      setSuccess(true);
      setTimeout(() => {
        setSuccess(false);
        setDetails("");
        setEvidenceFile(null);
        onClose();
      }, 1500);
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : "Không thể gửi báo cáo người dùng lúc này."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <Card
        className="w-full max-w-lg max-h-[88vh] overflow-y-auto p-6 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
          <div>
            <h3 className="text-base font-bold text-ink flex items-center gap-2">
              <Flag className="w-4 h-4 text-rose-500" />
              <span>Báo cáo tài khoản: {targetDisplayName}</span>
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              Cung cấp minh chứng hình ảnh hoặc cấp quyền để Quản trị viên kiểm tra đúng đoạn chat giữa hai bạn.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-surface-muted text-ink-muted"
            aria-label="Đóng hộp báo cáo"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {success ? (
          <div className="p-4 rounded-2xl bg-[var(--sage-soft)] text-primary text-xs font-semibold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>Đã gửi báo cáo kèm minh chứng tới Quản trị viên để xử lý.</span>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error && <Alert variant="warning">{error}</Alert>}

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink block">Lý do báo cáo</label>
              <div className="space-y-1.5">
                {REPORT_REASONS.map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setReason(r)}
                    className={cn(
                      "w-full text-left px-3.5 py-2 rounded-xl border text-xs font-medium transition-colors",
                      reason === r
                        ? "bg-[var(--sage-soft)] border-primary text-ink font-semibold"
                        : "bg-[var(--surface-secondary)] border-border text-ink-muted hover:text-ink"
                    )}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-ink block">Mô tả chi tiết hành vi (tùy chọn)</label>
              <textarea
                rows={3}
                maxLength={1000}
                value={details}
                onChange={(e) => setDetails(e.target.value)}
                placeholder="Mô tả rõ thời điểm, nội dung tin nhắn hoặc hành động vi phạm..."
                className="w-full rounded-xl border border-border bg-[var(--surface-secondary)] p-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
              />
            </div>

            {/* Evidence Image Upload */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-ink block">
                Minh chứng 1: Ảnh chụp màn hình (PNG/JPG/WEBP ≤ 5 MB)
              </label>
              {previewUrl ? (
                <div className="relative rounded-xl overflow-hidden border border-border">
                  <img src={previewUrl} alt="Ảnh minh chứng" className="w-full max-h-48 object-cover" />
                  <button
                    type="button"
                    onClick={() => setEvidenceFile(null)}
                    className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <label className="flex items-center justify-center gap-2 p-3.5 rounded-xl border border-dashed border-border hover:border-primary cursor-pointer text-xs text-ink-muted hover:text-primary bg-[var(--surface-secondary)]/60">
                  <ImageIcon className="w-4 h-4" />
                  <span>Chọn ảnh chụp minh chứng từ máy</span>
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={(e) => setEvidenceFile(e.target.files?.[0] || null)}
                    className="hidden"
                  />
                </label>
              )}
            </div>

            {/* Grant Chat Access Checkbox */}
            {canGrantChatAccess && (
              <label className="flex items-start gap-2.5 p-3.5 rounded-xl border border-primary/30 bg-[var(--sage-soft)]/55 cursor-pointer">
                <input
                  type="checkbox"
                  checked={grantChatAccess}
                  onChange={(e) => setGrantChatAccess(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-[var(--primary)]"
                />
                <div className="text-xs space-y-0.5">
                  <p className="font-bold text-ink flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                    <span>Minh chứng 2: Cấp quyền cho Admin xem đúng đoạn chat này</span>
                  </p>
                  <p className="text-ink-muted leading-relaxed">
                    Chỉ Quản trị viên xử lý báo cáo này mới được giải mã cuộc trò chuyện giữa hai bạn và mọi lần truy cập đều được ghi nhận trong Nhật ký Audit.
                  </p>
                </div>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <Button type="button" variant="secondary" onClick={onClose} className="border border-strong text-xs">
                Hủy
              </Button>
              <Button type="submit" variant="primary" disabled={submitting} className="text-xs">
                <Flag className="w-3.5 h-3.5" />
                <span>{submitting ? "Đang gửi báo cáo..." : "Gửi báo cáo cho Admin"}</span>
              </Button>
            </div>
          </form>
        )}
      </Card>
    </div>
  );
}
