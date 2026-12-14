"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, Clock, FileDiff, XCircle } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { ApiError } from "@/lib/apiClient";
import {
  listAdminProProfileChanges,
  reviewAdminProProfileChange,
  type AdminProProfileChangeItem,
  type ProProfileFieldsSnapshot,
} from "@/lib/adminApi";
import { formatDateVi } from "@/lib/utils";

const FIELD_LABELS: Record<keyof ProProfileFieldsSnapshot, string> = {
  title: "Chức danh",
  hourly_rate: "Phí tham vấn / giờ",
  experience_years: "Số năm kinh nghiệm",
  education: "Học vấn & Bằng cấp",
  workplace: "Nơi công tác",
  languages: "Ngôn ngữ tham vấn",
  approach: "Phương pháp tiếp cận",
  target_clients: "Đối tượng đồng hành",
  specializations: "Thẻ chuyên môn",
  specialization_text: "Mô tả chuyên sâu",
  bio: "Tiểu sử tóm tắt",
  introduction: "Giới thiệu chi tiết",
  degree_name: "Tên bằng cấp chuyên ngành (Nội bộ Admin)",
  degree_institution: "Cơ sở đào tạo cấp bằng (Nội bộ Admin)",
  degree_year: "Năm tốt nghiệp / cấp bằng",
  degree_number: "Số hiệu văn bằng (Nội bộ Admin)",
  degree_evidence_url: "Ảnh chụp bằng cấp (Nội bộ Admin)",
};

function formatFieldVal(val: unknown): string {
  if (val === null || val === undefined || val === "") return "— (Chưa điền)";
  if (Array.isArray(val)) return val.length > 0 ? val.join(", ") : "— (Trống)";
  return String(val);
}

export function AdminProProfileChangesSection() {
  const [statusFilter, setStatusFilter] = useState<"pending" | "approved" | "rejected" | "all">(
    "pending"
  );
  const [items, setItems] = useState<AdminProProfileChangeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [notesById, setNotesById] = useState<Record<string, string>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  const loadList = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await listAdminProProfileChanges(statusFilter);
      setItems(data);
    } catch (err) {
      setItems([]);
      setErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Không thể tải danh sách yêu cầu cập nhật hồ sơ chuyên gia."
      );
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const handleDecision = async (reqId: string, decision: "approved" | "rejected") => {
    const note = (notesById[reqId] || "").trim();
    if (decision === "rejected" && !note) {
      setErrorMsg("Vui lòng nhập lý do từ chối để chuyên gia biết cần điều chỉnh thông tin gì.");
      return;
    }
    setSubmittingId(reqId);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await reviewAdminProProfileChange(reqId, {
        decision,
        note: note || undefined,
      });
      setNoticeMsg(
        decision === "approved"
          ? "Đã phê duyệt và cập nhật hồ sơ công khai cho chuyên gia."
          : "Đã từ chối yêu cầu chỉnh sửa và gửi phản hồi cho chuyên gia."
      );
      await loadList();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Không thể xử lý yêu cầu chỉnh sửa hồ sơ."
      );
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1 min-w-0">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <FileDiff className="w-4 h-4 text-primary shrink-0" />
            <span>Duyệt chỉnh sửa Hồ sơ Chuyên gia</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Kiểm tra đối chiếu thông tin cũ và mới trước khi cho phép hiển thị công khai trên trang chuyên gia.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { key: "pending", label: "Chờ duyệt" },
              { key: "approved", label: "Đã duyệt" },
              { key: "rejected", label: "Đã từ chối" },
              { key: "all", label: "Tất cả" },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                statusFilter === tab.key
                  ? "bg-primary text-[var(--primary-foreground)] border-primary"
                  : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : items.length === 0 ? (
        <EmptyState
          title="Chưa có yêu cầu chỉnh sửa nào"
          description="Khi chuyên gia cập nhật thông tin trên trang hồ sơ cá nhân, yêu cầu sẽ hiển thị tại đây để Quản trị viên phê duyệt."
        />
      ) : (
        <div className="space-y-4">
          {items.map((req) => {
            const fieldsToCompare = (
              req.changed_fields.length > 0
                ? req.changed_fields
                : Object.keys(req.proposed_data || {})
            ) as Array<keyof ProProfileFieldsSnapshot>;

            return (
              <div
                key={req.id}
                className="p-4 sm:p-5 rounded-2xl bg-[var(--surface-secondary)]/70 border border-border space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-ink break-words">
                        {req.expert_name}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold inline-flex items-center gap-1 ${
                          req.status === "pending"
                            ? "bg-amber-500/15 text-amber-600 dark:text-amber-300"
                            : req.status === "approved"
                            ? "bg-[var(--sage-soft)] text-primary"
                            : "bg-red-500/15 text-red-600 dark:text-red-300"
                        }`}
                      >
                        {req.status === "pending" && <Clock className="w-3 h-3" />}
                        {req.status === "approved" && <CheckCircle2 className="w-3 h-3" />}
                        {req.status === "rejected" && <XCircle className="w-3 h-3" />}
                        <span>
                          {req.status === "pending"
                            ? "Chờ duyệt"
                            : req.status === "approved"
                            ? "Đã duyệt"
                            : "Đã từ chối"}
                        </span>
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      Gửi lúc: {req.updated_at ? formatDateVi(req.updated_at) : "—"} •{" "}
                      {req.changed_fields.length} trường thay đổi
                    </p>
                  </div>
                </div>

                {/* Field-by-field Diff */}
                <div className="space-y-2.5">
                  {fieldsToCompare.map((fieldKey) => {
                    const label = FIELD_LABELS[fieldKey] || fieldKey;
                    const oldVal = req.previous_data?.[fieldKey];
                    const newVal = req.proposed_data?.[fieldKey];
                    const isRich = fieldKey === "introduction";

                    return (
                      <div
                        key={fieldKey}
                        className="grid grid-cols-1 md:grid-cols-2 gap-2.5 p-3 rounded-xl bg-[var(--card)] border border-border/80"
                      >
                        <div className="space-y-1 min-w-0">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                            {label} — Hiện tại (Cũ)
                          </p>
                          {isRich && typeof oldVal === "string" && oldVal.trim() ? (
                            <FormattedArticleBody content={oldVal} compact />
                          ) : (
                            <p className="text-xs text-ink-muted break-words whitespace-pre-line">
                              {formatFieldVal(oldVal)}
                            </p>
                          )}
                        </div>
                        <div className="space-y-1 min-w-0 md:border-l md:border-border/70 md:pl-3">
                          <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                            {label} — Đề xuất mới
                          </p>
                          {isRich && typeof newVal === "string" && newVal.trim() ? (
                            <FormattedArticleBody content={newVal} compact />
                          ) : (
                            <p className="text-xs font-medium text-ink break-words whitespace-pre-line">
                              {formatFieldVal(newVal)}
                            </p>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {req.admin_note && req.status !== "pending" && (
                  <p className="text-xs text-ink-muted">
                    <strong>Ghi chú quản trị viên:</strong> {req.admin_note}
                  </p>
                )}

                {req.status === "pending" && (
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 pt-2 border-t border-border">
                    <input
                      type="text"
                      value={notesById[req.id] || ""}
                      onChange={(e) =>
                        setNotesById((prev) => ({ ...prev, [req.id]: e.target.value }))
                      }
                      placeholder="Ghi chú duyệt hoặc lý do từ chối (bắt buộc khi từ chối)..."
                      className="flex-1 min-h-[42px] bg-[var(--card)] border border-border rounded-xl px-3 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={submittingId === req.id}
                        onClick={() => void handleDecision(req.id, "approved")}
                        className="min-h-[42px] flex-1 sm:flex-none"
                      >
                        Phê duyệt & Áp dụng
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={submittingId === req.id}
                        onClick={() => void handleDecision(req.id, "rejected")}
                        className="min-h-[42px] flex-1 sm:flex-none"
                      >
                        Từ chối
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
