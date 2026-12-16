"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
  RefreshCw,
  ShieldCheck,
  Star,
  Timer,
  Video,
  Wallet,
} from "lucide-react";
import { useSpace } from "@/components/layout/SpaceContext";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import { formatDateTimeVi } from "@/lib/appointmentsApi";
import {
  formatMmSs,
  formatMoneyVnd,
  getSessionsOverview,
  getSessionTypeLabelVi,
  openAppointmentDispute,
  PAYMENT_STATUS_LABELS_VI,
  type SessionOverviewItem,
  type SessionsOverviewData,
} from "@/lib/billingApi";
import { cn } from "@/lib/utils";

const STATUS_LABELS: Record<string, string> = {
  requested: "Chờ xác nhận",
  pending: "Chờ xác nhận",
  accepted: "Đã xác nhận",
  confirmed: "Đã xác nhận",
  in_progress: "Đang diễn ra",
  completed: "Đã hoàn tất",
  cancelled: "Đã hủy",
  declined: "Đã từ chối",
  expert_no_show: "Chuyên gia vắng mặt",
  user_no_show: "Khách vắng mặt",
  expired_no_show: "Hết hạn không tham gia",
};

type FilterKey = "all" | "active" | "completed" | "flagged";

export default function SessionsOverviewPage() {
  const { activeSpace } = useSpace();
  const [scope, setScope] = useState<"user" | "professional">(
    activeSpace === "expert" ? "professional" : "user"
  );
  const [data, setData] = useState<SessionsOverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterKey>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);

  // Inline dispute form for early termination / quality issue
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeBusy, setDisputeBusy] = useState(false);
  const [mobileShowDetail, setMobileShowDetail] = useState(false);

  useEffect(() => {
    setScope(activeSpace === "expert" ? "professional" : "user");
  }, [activeSpace]);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await getSessionsOverview(scope, 80);
      setData(res);
      setSelectedId((prev) => {
        if (prev && res.items.some((x) => x.appointment_id === prev)) return prev;
        return res.items[0]?.appointment_id ?? null;
      });
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : "Không thể tải tổng quan phiên tham vấn lúc này."
      );
    } finally {
      setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const filteredItems = useMemo(() => {
    const list = data?.items ?? [];
    if (filter === "active") {
      return list.filter((x) =>
        ["requested", "pending", "accepted", "confirmed", "in_progress"].includes(x.status)
      );
    }
    if (filter === "completed") {
      return list.filter((x) => x.status === "completed");
    }
    if (filter === "flagged") {
      return list.filter(
        (x) =>
          x.ended_early ||
          x.has_open_dispute ||
          x.overtime_seconds > 0 ||
          x.payment_status === "DISPUTED"
      );
    }
    return list;
  }, [data, filter]);

  const selectedItem: SessionOverviewItem | null = useMemo(() => {
    return (
      filteredItems.find((x) => x.appointment_id === selectedId) ??
      data?.items.find((x) => x.appointment_id === selectedId) ??
      filteredItems[0] ??
      null
    );
  }, [data, filteredItems, selectedId]);

  const handleOpenDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedItem || disputeReason.trim().length < 10) return;
    setDisputeBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await openAppointmentDispute(selectedItem.appointment_id, {
        dispute_type: selectedItem.ended_early ? "SESSION_QUALITY" : "ESCROW_SETTLEMENT",
        reason: disputeReason.trim(),
      });
      setDisputeOpen(false);
      setDisputeReason("");
      setNoticeMsg(
        "Đã gửi khiếu nại đến Quản trị viên (Ops Admin). Hệ thống đã ghi nhận hồ sơ để xem xét hoàn tiền hoặc phân chia công bằng."
      );
      await loadOverview();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể gửi khiếu nại lúc này.");
    } finally {
      setDisputeBusy(false);
    }
  };

  const kpis = data?.kpis;
  const isProScope = (data?.scope || scope) === "professional";

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12 min-w-0">
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div className="space-y-1 min-w-0">
          <div className="flex items-center gap-2 text-xs font-bold text-primary uppercase tracking-wider">
            <Timer className="w-4 h-4 shrink-0" />
            <span>Theo dõi lịch sử &amp; Chất lượng tham vấn</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
            Tổng quan &amp; Chi tiết Phiên tham vấn
          </h1>
          <p className="text-sm text-ink-muted">
            Xem đầy đủ số phiên đã tham vấn, thời lượng thực tế, hình thức Online/Offline, dòng tiền Escrow, tóm tắt chuyên gia và đánh giá.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          {data?.has_professional_profile && (
            <div className="inline-flex items-center rounded-xl border border-border bg-surface-muted p-0.5">
              <button
                type="button"
                onClick={() => setScope("user")}
                className={cn(
                  "min-h-[38px] px-3 rounded-lg text-xs font-bold transition-colors",
                  scope === "user"
                    ? "bg-primary text-[var(--primary-foreground)] shadow-xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Phiên của tôi
              </button>
              <button
                type="button"
                onClick={() => setScope("professional")}
                className={cn(
                  "min-h-[38px] px-3 rounded-lg text-xs font-bold transition-colors",
                  scope === "professional"
                    ? "bg-primary text-[var(--primary-foreground)] shadow-xs"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                Chuyên gia
              </button>
            </div>
          )}
          <Button
            type="button"
            variant="secondary"
            disabled={loading}
            onClick={() => void loadOverview()}
            className="min-h-[42px] inline-flex items-center gap-1.5"
          >
            <RefreshCw className="w-4 h-4" />
            <span>Làm mới</span>
          </Button>
        </div>
      </header>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {/* Overview KPI Strip */}
      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>Tổng phiên tham vấn</span>
                <Calendar className="w-4 h-4 text-primary" />
              </div>
              <p className="text-2xl font-extrabold text-ink">{kpis?.total_sessions ?? 0}</p>
              <p className="text-[11px] text-ink-muted">
                {kpis?.completed_sessions ?? 0} hoàn tất • {kpis?.active_sessions ?? 0} đang diễn ra •{" "}
                {kpis?.upcoming_sessions ?? 0} sắp tới
              </p>
            </Card>

            <Card className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>Thời lượng thực tế</span>
                <Clock className="w-4 h-4 text-primary" />
              </div>
              <p className="text-2xl font-extrabold text-ink">
                {kpis?.total_actual_minutes ?? 0} <span className="text-sm font-bold text-ink-muted">phút</span>
              </p>
              <p className="text-[11px] text-ink-muted">
                Gói đặt: {kpis?.total_booked_minutes ?? 0} phút • {kpis?.overtime_sessions ?? 0} phiên có giờ dư
              </p>
            </Card>

            <Card className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>Hình thức tham vấn</span>
                <MapPin className="w-4 h-4 text-primary" />
              </div>
              <p className="text-2xl font-extrabold text-ink">
                {kpis?.online_sessions ?? 0} / {kpis?.offline_sessions ?? 0}
              </p>
              <p className="text-[11px] text-ink-muted">
                {kpis?.online_sessions ?? 0} Online • {kpis?.offline_sessions ?? 0} Offline trực tiếp
              </p>
            </Card>

            <Card className="p-4 space-y-1.5">
              <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
                <span>{isProScope ? "Doanh thu / Ví khả dụng" : "Tổng chi phí hoàn tất"}</span>
                <Wallet className="w-4 h-4 text-primary" />
              </div>
              <p className="text-xl sm:text-2xl font-extrabold text-primary truncate">
                {formatMoneyVnd(
                  isProScope ? kpis?.wallet_available_vnd ?? 0 : kpis?.total_amount_vnd ?? 0
                )}
              </p>
              <p className="text-[11px] text-ink-muted">
                {isProScope
                  ? `Đang tạm giữ Escrow: ${formatMoneyVnd(kpis?.wallet_held_vnd ?? 0)}`
                  : `${kpis?.early_ended_sessions ?? 0} phiên kết thúc sớm`}
              </p>
            </Card>
          </div>

          {/* Filter Tabs */}
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { k: "all", label: `Tất cả (${data?.items.length ?? 0})` },
                {
                  k: "active",
                  label: `Đang diễn ra / Sắp tới (${(kpis?.active_sessions ?? 0) + (kpis?.upcoming_sessions ?? 0)})`,
                },
                { k: "completed", label: `Hoàn tất (${kpis?.completed_sessions ?? 0})` },
                { k: "flagged", label: "Có giờ dư / Kết thúc sớm / Khiếu nại" },
              ] as const
            ).map((tab) => (
              <button
                key={tab.k}
                type="button"
                onClick={() => setFilter(tab.k)}
                className={cn(
                  "min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-bold border transition-colors",
                  filter === tab.k
                    ? "bg-primary text-[var(--primary-foreground)] border-primary"
                    : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {filteredItems.length === 0 ? (
            <Card className="p-8 text-center space-y-4">
              <EmptyState
                title="Chưa có phiên tham vấn nào trong mục này"
                description="Khi bạn đặt lịch hoặc thực hiện buổi tham vấn với chuyên gia, toàn bộ thống kê và chi tiết từng phiên sẽ hiển thị tại đây."
              />
              {!isProScope && (
                <div>
                  <Link
                    href="/experts"
                    className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-[var(--primary-foreground)] hover:opacity-95"
                  >
                    <span>Tìm chuyên gia &amp; Đặt lịch ngay →</span>
                  </Link>
                </div>
              )}
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Left Column: Session List */}
              <div
                className={cn(
                  "lg:col-span-5 space-y-3",
                  mobileShowDetail && selectedItem ? "hidden lg:block" : "block"
                )}
              >
                {filteredItems.map((item) => {
                  const isSelected = selectedItem?.appointment_id === item.appointment_id;
                  const isOffline = item.delivery_mode === "offline";
                  const isFree = item.session_type === "CHAT_FREE";
                  const isCancelled = item.status === "cancelled" || item.status === "declined";
                  const scheduledTs = item.scheduled_at ? Date.parse(item.scheduled_at) : NaN;
                  const isPast =
                    item.status === "completed" ||
                    (!isCancelled &&
                      item.status !== "in_progress" &&
                      !Number.isNaN(scheduledTs) &&
                      scheduledTs < Date.now());
                  const needsReview = !isProScope && item.status === "completed" && !item.my_review;
                  return (
                    <button
                      key={item.appointment_id}
                      type="button"
                      onClick={() => {
                        setSelectedId(item.appointment_id);
                        setDisputeOpen(false);
                        setMobileShowDetail(true);
                      }}
                      className={cn(
                        "w-full text-left rounded-2xl border p-4 transition-all space-y-2.5",
                        isCancelled
                          ? isSelected
                            ? "bg-rose-500/12 border-rose-500 shadow-sm"
                            : "bg-rose-500/6 border-rose-500/45 hover:border-rose-500"
                          : isSelected
                            ? "bg-primary/10 border-primary shadow-sm"
                            : isPast
                              ? "bg-surface border-border opacity-75 hover:opacity-100 hover:border-primary/40"
                              : "bg-surface border-border hover:border-primary/40"
                      )}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p
                            className={cn(
                              "text-sm font-bold truncate",
                              isCancelled ? "text-rose-700 dark:text-rose-300" : "text-ink"
                            )}
                          >
                            {isCancelled ? `Đã hủy • ${item.peer_name}` : item.peer_name}
                          </p>
                          <p className="text-xs text-ink-muted mt-0.5">
                            {item.scheduled_at ? formatDateTimeVi(item.scheduled_at) : "—"}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "text-[11px] font-bold px-2.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap",
                            isCancelled
                              ? "bg-rose-500/15 border-rose-500/45 text-rose-700 dark:text-rose-300"
                              : item.status === "in_progress"
                                ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                                : item.status === "completed"
                                  ? "bg-[var(--sage-soft)] border-primary/30 text-primary"
                                  : "bg-surface-muted border-border text-ink-muted"
                          )}
                        >
                          {STATUS_LABELS[item.status] || item.status}
                        </span>
                      </div>

                      {needsReview && (
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-300 flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500 shrink-0" />
                          <span>Chưa đánh giá — Nhấn để xem chi tiết &amp; đánh giá chuyên gia</span>
                        </p>
                      )}

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-0.5 rounded-full border",
                            isFree
                              ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                              : isOffline
                                ? "bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-300"
                                : "bg-sky-500/12 border-sky-500/35 text-sky-800 dark:text-sky-300"
                          )}
                        >
                          {isOffline ? <MapPin className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                          <span>
                            {isFree
                              ? "Online • 0đ"
                              : isOffline
                                ? "Offline • Trực tiếp"
                                : "Online • Có phí"}
                          </span>
                        </span>

                        <span className="text-[11px] font-semibold text-ink-muted">
                          {item.session_started_at
                            ? `Thực tế ${item.actual_duration_minutes}/${item.duration_minutes_total} phút`
                            : `Gói ${item.duration_minutes_total} phút`}
                        </span>

                        {item.ended_early && (
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                            Kết thúc sớm
                          </span>
                        )}
                        {item.has_open_dispute && (
                          <span className="text-[10.5px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-700 dark:text-rose-300 border border-rose-500/35">
                            Đang khiếu nại
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Right Column: Full Session Detail Card */}
              {selectedItem && (
                <Card
                  className={cn(
                    "lg:col-span-7 p-4 sm:p-6 space-y-5 min-w-0",
                    mobileShowDetail ? "block" : "hidden lg:block"
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setMobileShowDetail(false)}
                    className="lg:hidden inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline mb-1"
                  >
                    <ArrowLeft className="w-4 h-4" />
                    <span>Quay lại danh sách phiên</span>
                  </button>
                  <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                    <div className="space-y-1 min-w-0">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-primary">
                        Chi tiết phiên tham vấn
                      </span>
                      <h2 className="text-lg font-extrabold text-ink break-words">
                        {selectedItem.peer_name}
                      </h2>
                      <p className="text-xs text-ink-muted">
                        {getSessionTypeLabelVi(selectedItem.session_type, selectedItem.format)} •{" "}
                        {selectedItem.price_vnd === 0
                          ? "Miễn phí (0đ)"
                          : formatMoneyVnd(selectedItem.price_vnd)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {selectedItem.payment_status !== "NOT_REQUIRED" && (
                        <span className="text-xs font-bold px-3 py-1 rounded-full bg-primary/10 border border-primary/25 text-primary">
                          {PAYMENT_STATUS_LABELS_VI[selectedItem.payment_status] ||
                            selectedItem.payment_status}
                        </span>
                      )}
                      <span className="text-xs font-bold px-3 py-1 rounded-full bg-surface-muted border border-border text-ink">
                        {STATUS_LABELS[selectedItem.status] || selectedItem.status}
                      </span>
                    </div>
                  </div>

                  {/* Delivery Mode + Location */}
                  <div
                    className={cn(
                      "rounded-2xl border p-4 flex items-start gap-3",
                      selectedItem.delivery_mode === "offline"
                        ? "border-amber-500/35 bg-amber-500/10"
                        : "border-sky-500/35 bg-sky-500/10"
                    )}
                  >
                    {selectedItem.delivery_mode === "offline" ? (
                      <MapPin className="w-5 h-5 text-amber-700 dark:text-amber-300 shrink-0 mt-0.5" />
                    ) : (
                      <Video className="w-5 h-5 text-sky-700 dark:text-sky-300 shrink-0 mt-0.5" />
                    )}
                    <div className="space-y-1 text-xs min-w-0">
                      <p className="font-extrabold text-ink">
                        {selectedItem.delivery_mode === "offline"
                          ? "Tham vấn trực tiếp tại phòng khám (Offline — Tính giờ theo xác nhận 2 phía trực tiếp)"
                          : selectedItem.session_type === "CHAT_FREE"
                            ? "Nhắn tin hỗ trợ trực tuyến (Online 0đ)"
                            : "Tham vấn trực tuyến (Online — Có đồng hồ & giữ giờ tự động)"}
                      </p>
                      {selectedItem.location_text && (
                        <p className="text-ink-muted break-words">
                          <strong>
                            {selectedItem.delivery_mode === "offline"
                              ? "Địa điểm gặp mặt:"
                              : "Phòng / Liên kết:"}
                          </strong>{" "}
                          {selectedItem.location_text}
                        </p>
                      )}
                      {selectedItem.notes && (
                        <p className="text-ink-muted break-words">
                          <strong>Chủ đề trao đổi:</strong> {selectedItem.notes}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Early-end warning banner */}
                  {selectedItem.ended_early && (
                    <Alert variant="warning" className="text-xs">
                      <div className="flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                          Phiên này kết thúc sớm hơn thời lượng đã đặt (
                          <strong>
                            {selectedItem.actual_duration_minutes}/{selectedItem.duration_minutes_total} phút
                          </strong>
                          ). Nếu việc kết thúc sớm không có sự đồng thuận, bạn có thể gửi khiếu nại để Quản trị viên xem xét hoàn tiền hoặc chia tỷ lệ công bằng.
                        </span>
                      </div>
                    </Alert>
                  )}

                  {/* Full Timeline */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-1">
                      <p className="font-semibold text-ink-muted">Khung giờ đã đặt</p>
                      <p className="font-bold text-ink">
                        {selectedItem.scheduled_at ? formatDateTimeVi(selectedItem.scheduled_at) : "—"}
                      </p>
                      <p className="text-ink-muted">
                        Thời lượng gói: {selectedItem.duration_minutes_total} phút
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-1">
                      <p className="font-semibold text-ink-muted">Thực hiện thực tế</p>
                      <p className="font-bold text-ink">
                        {selectedItem.session_started_at
                          ? `Bắt đầu: ${formatDateTimeVi(selectedItem.session_started_at)}`
                          : "Chưa bắt đầu phiên"}
                      </p>
                      <p className="text-ink-muted">
                        {selectedItem.session_ended_at
                          ? `Kết thúc: ${formatDateTimeVi(selectedItem.session_ended_at)} (${selectedItem.actual_duration_minutes} phút)`
                          : selectedItem.overtime_seconds > 0
                            ? `Quá giờ: +${formatMmSs(selectedItem.overtime_seconds)}`
                            : "—"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-1">
                      <p className="font-semibold text-ink-muted">Xác nhận tham gia (Người dùng)</p>
                      <p className="font-bold text-ink flex items-center gap-1.5">
                        {selectedItem.user_checked_in_at ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span>{formatDateTimeVi(selectedItem.user_checked_in_at)}</span>
                          </>
                        ) : (
                          <span>Chưa xác nhận</span>
                        )}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 space-y-1">
                      <p className="font-semibold text-ink-muted">Xác nhận tham gia (Chuyên gia)</p>
                      <p className="font-bold text-ink flex items-center gap-1.5">
                        {selectedItem.expert_checked_in_at ? (
                          <>
                            <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0" />
                            <span>{formatDateTimeVi(selectedItem.expert_checked_in_at)}</span>
                          </>
                        ) : (
                          <span>Chưa xác nhận</span>
                        )}
                      </p>
                    </div>
                  </div>

                  {/* Expert Summary & Follow-up Plan */}
                  {(selectedItem.summary_shareable || selectedItem.follow_up_plan) && (
                    <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-primary">
                        <FileText className="w-4 h-4" />
                        <span>Tóm tắt buổi tham vấn &amp; Kế hoạch theo dõi</span>
                      </div>
                      {selectedItem.summary_shareable && (
                        <p className="text-ink leading-relaxed">{selectedItem.summary_shareable}</p>
                      )}
                      {selectedItem.follow_up_plan && (
                        <p className="text-ink-muted leading-relaxed">
                          <strong className="text-ink">Kế hoạch tiếp theo:</strong>{" "}
                          {selectedItem.follow_up_plan}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Session Review */}
                  {selectedItem.my_review && (
                    <div className="rounded-2xl border border-border bg-surface-muted/40 p-4 space-y-1.5 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-ink">
                        <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                        <span>Đánh giá buổi tham vấn: {selectedItem.my_review.rating}/5 sao</span>
                      </div>
                      {selectedItem.my_review.comment && (
                        <p className="text-ink-muted italic">&ldquo;{selectedItem.my_review.comment}&rdquo;</p>
                      )}
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-border">
                    <Link
                      href={`/consultation-chat?room=${encodeURIComponent(selectedItem.appointment_id)}`}
                      className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-[var(--primary-foreground)] hover:opacity-95 transition-opacity"
                    >
                      <MessageSquare className="w-4 h-4 shrink-0" />
                      <span>Mở phòng chat &amp; Điều khiển phiên →</span>
                    </Link>

                    {selectedItem.session_type !== "CHAT_FREE" && (
                      <Link
                        href={`/appointments/${selectedItem.appointment_id}/checkout`}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-strong bg-surface-muted px-4 py-2 text-xs font-bold text-ink hover:border-primary hover:text-primary transition-colors"
                      >
                        <ShieldCheck className="w-4 h-4 shrink-0" />
                        <span>Sổ cái Escrow &amp; Thanh toán</span>
                      </Link>
                    )}

                    {selectedItem.session_type !== "CHAT_FREE" &&
                      !selectedItem.has_open_dispute &&
                      ["accepted", "in_progress", "completed"].includes(selectedItem.status) && (
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setDisputeOpen((v) => !v)}
                          className="min-h-[44px] border border-strong text-xs"
                        >
                          <AlertTriangle className="w-4 h-4 mr-1.5" />
                          <span>Khiếu nại / Tranh chấp</span>
                        </Button>
                      )}
                  </div>

                  {/* Inline Dispute Form */}
                  {disputeOpen && (
                    <form
                      onSubmit={handleOpenDispute}
                      className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-3"
                    >
                      <p className="text-xs font-bold text-ink">
                        Gửi khiếu nại phiên tham vấn lên Quản trị viên (Ops Admin)
                      </p>
                      <textarea
                        rows={3}
                        required
                        minLength={10}
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder="Mô tả chi tiết lý do (ví dụ: chuyên gia ngắt phiên sớm khi chưa hết giờ, sai địa điểm offline...) — tối thiểu 10 ký tự..."
                        className="w-full rounded-xl border border-border bg-surface p-3 text-xs text-ink"
                      />
                      <div className="flex justify-end gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          onClick={() => setDisputeOpen(false)}
                          className="min-h-[38px]"
                        >
                          Hủy
                        </Button>
                        <Button
                          type="submit"
                          variant="primary"
                          disabled={disputeBusy || disputeReason.trim().length < 10}
                          className="min-h-[38px]"
                        >
                          {disputeBusy ? "Đang gửi..." : "Gửi khiếu nại"}
                        </Button>
                      </div>
                    </form>
                  )}
                </Card>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
