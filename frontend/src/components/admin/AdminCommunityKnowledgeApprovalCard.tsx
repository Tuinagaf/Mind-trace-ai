"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BookOpen, CheckCircle2, Clock, RefreshCw, ShieldCheck, XCircle } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { apiRequest } from "@/lib/apiClient";
import { cn, formatDateVi } from "@/lib/utils";

interface KnowledgeCommunityPostItem {
  id: string;
  title: string;
  content: string;
  author_id: string;
  author_name: string;
  author_role_badge: string;
  professional_title: string | null;
  approval_status: string;
  approval_note: string | null;
  is_hidden: boolean;
  created_at: string | null;
  approved_at: string | null;
}

export function AdminCommunityKnowledgeApprovalCard() {
  const [statusFilter, setStatusFilter] = useState<"pending_approval" | "approved" | "rejected" | "all">(
    "pending_approval"
  );
  const [items, setItems] = useState<KnowledgeCommunityPostItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<KnowledgeCommunityPostItem[]>(
        `/api/v1/admin/community/knowledge-posts?status=${statusFilter}&limit=50`
      );
      setItems(Array.isArray(res) ? res : []);
    } catch {
      setError("Không thể tải danh sách bài viết Kiến thức Cộng đồng.");
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => {
    void loadItems();
  }, [loadItems]);

  const handleReview = async (postId: string, decision: "approve" | "reject") => {
    setBusyId(postId);
    setFeedback(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/admin/community/knowledge-posts/${postId}/review`, {
        method: "POST",
        body: { decision, note: (notes[postId] || "").trim() || undefined },
      });
      setFeedback(
        decision === "approve"
          ? "Đã phê duyệt bài viết Kiến thức. Bài viết sẽ hiển thị công khai kèm tên Chuyên gia/Tác giả."
          : "Đã từ chối bài viết Kiến thức và gửi phản hồi cho tác giả."
      );
      await loadItems();
    } catch {
      setError("Không thể xử lý duyệt bài lúc này.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <Card className="p-6 space-y-4 border-primary/25">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <BookOpen className="w-4 h-4 text-primary" />
            <span>Duyệt bài viết #Kiến thức trên Cộng đồng</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Bài viết chủ đề Kiến thức từ Chuyên gia/Thành viên cần được phê duyệt trước khi hiển thị công khai và gắn vào hồ sơ Chuyên gia.
          </p>
        </div>
        <div className="flex items-center gap-1.5 flex-wrap">
          {(
            [
              ["pending_approval", "Chờ duyệt"],
              ["approved", "Đã duyệt"],
              ["rejected", "Từ chối"],
              ["all", "Tất cả"],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors",
                statusFilter === val
                  ? "bg-primary text-[var(--primary-foreground)] border-primary"
                  : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:text-ink"
              )}
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => void loadItems()}
            className="p-2 rounded-full border border-border text-ink-muted hover:text-ink"
            aria-label="Làm mới danh sách bài Kiến thức"
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {feedback && <Alert variant="info">{feedback}</Alert>}
      {error && <Alert variant="warning">{error}</Alert>}

      {loading ? (
        <p className="text-xs text-ink-muted py-4">Đang tải danh sách bài viết Kiến thức...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-border bg-[var(--surface-secondary)]/60 p-5 text-center text-xs text-ink-muted">
          Không có bài viết #Kiến thức nào ở trạng thái này.
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => {
            const roleLabel =
              item.author_role_badge === "ADMIN"
                ? "Quản trị viên"
                : item.author_role_badge === "PROFESSIONAL"
                ? `Chuyên gia • ${item.professional_title || item.author_name}`
                : "Thành viên";
            return (
              <div
                key={item.id}
                className="rounded-2xl border border-border bg-[var(--surface-secondary)]/50 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-[11px] font-bold">
                        <ShieldCheck className="w-3 h-3" />
                        <span>{roleLabel}</span>
                      </span>
                      <span className="text-xs font-semibold text-ink">{item.author_name}</span>
                      {item.created_at && (
                        <span className="text-[11px] text-ink-muted">
                          • {formatDateVi(item.created_at)}
                        </span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                  </div>

                  <span
                    className={cn(
                      "px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1",
                      item.approval_status === "approved"
                        ? "bg-[var(--sage-soft)] text-primary"
                        : item.approval_status === "rejected"
                        ? "bg-rose-500/15 text-rose-600"
                        : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                    )}
                  >
                    {item.approval_status === "approved" ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : item.approval_status === "rejected" ? (
                      <XCircle className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    <span>
                      {item.approval_status === "approved"
                        ? "Đã duyệt"
                        : item.approval_status === "rejected"
                        ? "Đã từ chối"
                        : "Chờ duyệt"}
                    </span>
                  </span>
                </div>

                <p className="text-xs text-ink/90 whitespace-pre-line leading-relaxed bg-[var(--card)] border border-border/70 rounded-xl p-3">
                  {item.content}
                </p>

                {item.approval_status === "pending_approval" && (
                  <div className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={notes[item.id] || ""}
                      onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                      placeholder="Ghi chú thẩm định (tùy chọn, hoặc lý do nếu từ chối)..."
                      className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
                    />
                    <div className="flex items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busyId === item.id}
                        onClick={() => void handleReview(item.id, "approve")}
                        className="text-xs px-4 py-2"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Duyệt đăng</span>
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyId === item.id}
                        onClick={() => void handleReview(item.id, "reject")}
                        className="text-xs px-4 py-2 border border-strong"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Từ chối</span>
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
