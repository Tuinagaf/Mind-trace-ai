"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  MessageSquare,
  PlayCircle,
  QrCode,
  ShieldCheck,
  StopCircle,
  Timer,
  Video,
  Wallet,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import { formatDateTimeVi } from "@/lib/appointmentsApi";
import {
  decideAppointmentOvertime,
  endAppointmentSession,
  formatMmSs,
  formatMoneyVnd,
  getAppointmentEscrow,
  getAppointmentSession,
  getFormatMetaVi,
  getMyBillingStatus,
  getSessionTypeLabelVi,
  openAppointmentDispute,
  PAYMENT_STATUS_LABELS_VI,
  payAppointmentEscrow,
  payOvertimeInvoice,
  sendSessionHeartbeat,
  startAppointmentSession,
  type AppointmentEscrowDetail,
  type SessionTimerSnapshot,
  type UserBillingStatus,
} from "@/lib/billingApi";

type PayMethod = "DEMO_WALLET" | "VIETQR_DEMO" | "CARD_DEMO";

export default function AppointmentCheckoutEscrowPage() {
  const params = useParams<{ id: string }>();
  const rawId = typeof params?.id === "string" ? params.id : "";
  const isDebtMode = rawId === "debt";

  const [detail, setDetail] = useState<AppointmentEscrowDetail | null>(null);
  const [sessionSnap, setSessionSnap] = useState<SessionTimerSnapshot | null>(null);
  const [billing, setBilling] = useState<UserBillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<PayMethod>("VIETQR_DEMO");
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [timeUpPopupOpen, setTimeUpPopupOpen] = useState(false);
  const [timeUpDismissed, setTimeUpDismissed] = useState(false);
  const [customOvertimeVnd, setCustomOvertimeVnd] = useState<string>("");

  // Dispute form state
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeType, setDisputeType] = useState("CHECKIN_NO_SHOW");
  const [disputeReason, setDisputeReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [bStatus, escDetail, sessDetail] = await Promise.all([
        getMyBillingStatus().catch(() => null),
        !isDebtMode && rawId ? getAppointmentEscrow(rawId) : Promise.resolve(null),
        !isDebtMode && rawId ? getAppointmentSession(rawId).catch(() => null) : Promise.resolve(null),
      ]);
      setBilling(bStatus);
      setDetail(escDetail);
      setSessionSnap(sessDetail);
      if (sessDetail?.overtime_quote?.suggested_amount_vnd) {
        setCustomOvertimeVnd(String(sessDetail.overtime_quote.suggested_amount_vnd));
      }
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError && err.message
          ? err.message
          : "Không thể tải thông tin thanh toán & trạng thái giữ tiền."
      );
    } finally {
      setLoading(false);
    }
  }, [isDebtMode, rawId]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // 1s UI ticker for smooth countdown / overtime count-up
  useEffect(() => {
    if (!sessionSnap || !sessionSnap.is_started || sessionSnap.is_ended) return;
    const id = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [sessionSnap]);

  // 20s server-authoritative heartbeat checkpoint while ONLINE session is live (skip for Offline in-person meetings)
  useEffect(() => {
    if (
      !sessionSnap ||
      !sessionSnap.is_started ||
      sessionSnap.is_ended ||
      sessionSnap.delivery_mode === "offline" ||
      !rawId ||
      isDebtMode
    ) {
      return;
    }
    const id = setInterval(() => {
      void sendSessionHeartbeat(rawId)
        .then((next) => setSessionSnap(next))
        .catch(() => {});
    }, 20000);
    return () => clearInterval(id);
  }, [sessionSnap?.is_started, sessionSnap?.is_ended, sessionSnap?.delivery_mode, rawId, isDebtMode]);

  const liveClock = (() => {
    if (!sessionSnap) return null;
    const snapTs = sessionSnap.server_now_utc
      ? new Date(sessionSnap.server_now_utc).getTime()
      : nowTickMs;
    const deltaSec =
      sessionSnap.is_started && !sessionSnap.is_ended
        ? Math.max(0, Math.floor((nowTickMs - snapTs) / 1000))
        : 0;
    const elapsed = sessionSnap.elapsed_seconds + deltaSec;
    const remaining = Math.max(0, sessionSnap.duration_seconds - elapsed);
    const overtime = Math.max(
      sessionSnap.overtime_seconds,
      Math.max(0, elapsed - sessionSnap.duration_seconds)
    );
    const isTimeUp = sessionSnap.is_started && remaining === 0;
    return { elapsed, remaining, overtime, isTimeUp };
  })();

  useEffect(() => {
    if (liveClock?.isTimeUp && !sessionSnap?.is_ended && !timeUpDismissed) {
      setTimeUpPopupOpen(true);
    }
  }, [liveClock?.isTimeUp, sessionSnap?.is_ended, timeUpDismissed]);

  async function handleStartSession() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const next = await startAppointmentSession(detail.appointment_id);
      setSessionSnap(next);
      setNoticeMsg(
        next.both_joined
          ? "Cả hai bên đã xác nhận bắt đầu! Đồng hồ phiên tham vấn đang chạy và Escrow đã được giải ngân an toàn."
          : "Đã xác nhận bạn sẵn sàng bắt đầu! Đồng hồ sẽ chỉ bắt đầu tính giờ khi bên còn lại cũng bấm 'Bắt đầu lịch tham vấn'."
      );
      const esc = await getAppointmentEscrow(detail.appointment_id).catch(() => null);
      if (esc) setDetail(esc);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể bắt đầu phiên tham vấn.");
    } finally {
      setBusy(false);
    }
  }

  async function handleEndSession() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const next = await endAppointmentSession(detail.appointment_id);
      setSessionSnap(next);
      if (next.overtime_quote?.suggested_amount_vnd) {
        setCustomOvertimeVnd(String(next.overtime_quote.suggested_amount_vnd));
      }
      setNoticeMsg("Đã kết thúc phiên tham vấn và chốt thời lượng thực tế.");
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể kết thúc phiên lúc này.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDecideOvertime(action: "CHARGE" | "WAIVE") {
    if (!detail || !sessionSnap) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const parsedAmt = Number(customOvertimeVnd.replace(/[^\d]/g, ""));
      const next = await decideAppointmentOvertime(detail.appointment_id, {
        action,
        ...(action === "CHARGE" && parsedAmt > 0 ? { final_amount_vnd: parsedAmt } : {}),
      });
      setSessionSnap(next);
      setNoticeMsg(
        action === "CHARGE"
          ? "Đã tạo hóa đơn phí quá giờ (UNPAID_OVERTIME) và gửi thông báo thanh toán cho người dùng."
          : "Đã ghi nhận không tính phí phát sinh (COMPLETED_NO_OVERTIME)."
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể chốt phí quá giờ.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePayEscrow() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await payAppointmentEscrow(detail.appointment_id, payMethod);
      setDetail(updated);
      setNoticeMsg(
        "Thanh toán thành công! Khoản tiền đang được tạm giữ an toàn (HELD_IN_ESCROW). Bạn đã có thể mở phòng chat 1-1 và bấm 'Xác nhận tham gia & Bắt đầu phiên' khi đến giờ hẹn."
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Thanh toán thất bại, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePayOvertime(invoiceId: string) {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await payOvertimeInvoice(invoiceId, payMethod);
      setNoticeMsg("Đã tất toán khoản phí quá giờ! Quyền đặt lịch hẹn mới của bạn đã được mở khóa.");
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể thanh toán công nợ lúc này.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmitDispute(e: React.FormEvent) {
    e.preventDefault();
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await openAppointmentDispute(detail.appointment_id, {
        dispute_type: disputeType,
        reason: disputeReason.trim(),
      });
      setDisputeOpen(false);
      setDisputeReason("");
      setNoticeMsg(
        "Đã gửi khiếu nại đến Quản trị viên (Ops Admin). Khoản tiền Escrow (nếu đang giữ) đã được tạm đóng băng để đảm bảo công bằng."
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể gửi khiếu nại.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="mx-auto max-w-4xl space-y-6 pb-12">
        <LoadingSkeleton lines={8} />
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <Link
            href="/appointments"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
          >
            <ArrowLeft className="w-3.5 h-3.5" /> Quay lại danh sách lịch hẹn
          </Link>
          <h1 className="text-2xl font-bold text-ink">
            {isDebtMode
              ? "Thanh toán Công nợ Quá giờ & Lịch sử Ví"
              : "Thanh toán, Trạng thái Escrow & Xác nhận Tham gia"}
          </h1>
          <p className="text-sm text-ink-muted">
            Cơ chế giữ tiền an toàn: tiền chỉ được giải ngân cho chuyên gia khi cả hai bên cùng xác nhận đã tham gia phiên.
          </p>
        </div>
        {detail && detail.viewer_role !== "admin" && (
          <Link
            href={`/consultation-chat?room=${encodeURIComponent(detail.appointment_id)}`}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-primary/35 bg-primary/10 px-4 py-2 text-xs font-bold text-primary hover:bg-primary hover:text-white transition-colors shrink-0"
          >
            <MessageSquare className="w-4 h-4 shrink-0" />
            <span>Mở phòng chat 1-1 →</span>
          </Link>
        )}
      </header>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {/* Overdue Overtime Invoices Section (Shown in debt mode or whenever user has unpaid debt) */}
      {billing && billing.unpaid_invoices.length > 0 && (
        <Card className="p-6 space-y-4 border-primary/40 bg-primary/5">
          <div className="flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-primary shrink-0 mt-0.5" />
            <div className="space-y-1">
              <h2 className="text-base font-bold text-ink">
                Công nợ quá giờ cần tất toán ({formatMoneyVnd(billing.total_overdue_vnd)})
              </h2>
              <p className="text-xs text-ink-muted">
                Tài khoản tạm khóa đặt lịch mới cho đến khi tất toán khoản phí phát sinh từ phiên tham vấn trước.
              </p>
            </div>
          </div>

          <div className="space-y-3">
            {billing.unpaid_invoices.map((inv) => (
              <div
                key={inv.id}
                className="rounded-2xl border border-border bg-surface p-4 flex flex-wrap items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <p className="text-sm font-bold text-ink">
                    Phí phát sinh quá giờ • {inv.billable_minutes} phút tính phí
                  </p>
                  <p className="text-xs text-ink-muted">
                    Mã lịch: {inv.appointment_id.slice(0, 8)}… • Số tiền:{" "}
                    <strong className="text-primary">{formatMoneyVnd(inv.final_amount_vnd)}</strong>
                  </p>
                </div>
                <Button
                  type="button"
                  variant="primary"
                  disabled={busy}
                  onClick={() => void handlePayOvertime(inv.id)}
                  className="min-h-[42px]"
                >
                  Thanh toán ngay ({formatMoneyVnd(inv.final_amount_vnd)})
                </Button>
              </div>
            ))}
          </div>
        </Card>
      )}

      {isDebtMode && (!billing || billing.unpaid_invoices.length === 0) && (
        <EmptyState
          title="Không có khoản công nợ quá giờ nào"
          description="Tài khoản của bạn hoàn toàn sạch công nợ và có thể đặt lịch với chuyên gia bình thường."
        />
      )}

      {/* Specific Appointment Checkout & Escrow Card */}
      {detail && (() => {
        const fmtMeta = getFormatMetaVi(detail.format);
        return (
        <>
          <Card className="p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1.5 text-xs font-extrabold px-3 py-1 rounded-full border ${
                      detail.session_type === "CHAT_FREE"
                        ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300"
                        : fmtMeta.isOffline
                          ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                          : "bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-300"
                    }`}
                  >
                    {fmtMeta.isOffline && detail.session_type !== "CHAT_FREE" ? (
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Video className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{getSessionTypeLabelVi(detail.session_type, detail.format)}</span>
                  </span>
                </div>
                <h2 className="text-lg font-bold text-ink">{detail.professional_title}</h2>
                <p className="text-sm text-ink-muted flex items-center gap-1.5">
                  <Clock className="w-4 h-4" />
                  {detail.scheduled_at ? formatDateTimeVi(detail.scheduled_at) : "Chưa có giờ"} •{" "}
                  {detail.duration_minutes_total} phút
                </p>
              </div>

              <div className="text-left sm:text-right space-y-1">
                <p className="text-xs font-semibold text-ink-muted">Tổng chi phí</p>
                <p className="text-2xl font-extrabold text-primary">
                  {detail.price_vnd === 0 ? "Miễn phí (0đ)" : formatMoneyVnd(detail.price_vnd)}
                </p>
                <span className="inline-block text-xs font-bold px-3 py-1 rounded-full bg-surface-muted border border-border text-ink">
                  {PAYMENT_STATUS_LABELS_VI[detail.payment_status] || detail.payment_status}
                </span>
              </div>
            </div>

            {/* Prominent Online vs Offline Format Notice Banner */}
            <div
              className={`rounded-2xl border p-4 flex items-start gap-3 ${
                fmtMeta.isOffline
                  ? "border-amber-500/35 bg-amber-500/10"
                  : "border-sky-500/35 bg-sky-500/10"
              }`}
            >
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                  fmtMeta.isOffline
                    ? "bg-amber-500/20 text-amber-800 dark:text-amber-300"
                    : "bg-sky-500/20 text-sky-800 dark:text-sky-300"
                }`}
              >
                {fmtMeta.isOffline ? (
                  <MapPin className="w-4 h-4" />
                ) : (
                  <Video className="w-4 h-4" />
                )}
              </div>
              <div className="space-y-1 min-w-0">
                <p
                  className={`text-sm font-extrabold ${
                    fmtMeta.isOffline
                      ? "text-amber-900 dark:text-amber-200"
                      : "text-sky-900 dark:text-sky-200"
                  }`}
                >
                  Hình thức: {fmtMeta.fullLabel}
                </p>
                <p className="text-xs text-ink/85 leading-relaxed">{fmtMeta.hint}</p>
                {detail.location_text && (
                  <p className="text-xs font-semibold text-ink pt-0.5 break-words">
                    {fmtMeta.isOffline ? "Địa điểm gặp mặt: " : "Phòng / Liên kết trực tuyến: "}
                    <span>{detail.location_text}</span>
                  </p>
                )}
              </div>
            </div>

            {/* Fast-path for Free Chat (0đ) — no Escrow or check-in needed */}
            {detail.session_type === "CHAT_FREE" ? (
              <div className="space-y-4 rounded-2xl border border-emerald-500/30 bg-emerald-500/8 p-5">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-ink">
                    Lịch nhắn tin hỗ trợ miễn phí (0đ)
                  </h3>
                  <p className="text-xs text-ink-muted leading-relaxed">
                    Phiên nhắn tin miễn phí không đi qua bước thanh toán hay tạm giữ Escrow. Bạn có thể vào thẳng phòng chat 1-1 để trao đổi cùng{" "}
                    {detail.viewer_role === "professional" ? "khách hàng" : "chuyên gia"} ngay bây giờ.
                  </p>
                </div>
                <Link
                  href={`/consultation-chat?room=${encodeURIComponent(detail.appointment_id)}`}
                  className="min-h-[46px] w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-2.5 text-sm font-bold text-white hover:opacity-95 transition-opacity"
                >
                  <MessageSquare className="w-4 h-4 shrink-0" />
                  <span>Vào phòng nhắn tin 1-1 ngay →</span>
                </Link>
              </div>
            ) : (
              <>
                {/* Step 1: Payment Checkout Box if PENDING_PAYMENT */}
                {detail.payment_status === "PENDING_PAYMENT" && detail.viewer_role === "user" && (
                  <div className="space-y-4 rounded-2xl border border-primary/30 bg-primary/5 p-5">
                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-ink">
                        Bước 1: Thanh toán tạm giữ an toàn (Demo Escrow Checkout)
                      </h3>
                      <p className="text-xs text-ink-muted">
                        Khoản tiền sẽ nằm ở trạng thái <strong>HELD_IN_ESCROW</strong> (tạm giữ an toàn) cho đến khi cả hai cùng xác nhận bắt đầu phiên.
                        {detail.payment_expires_at && (
                          <> Giữ khung giờ đến: {formatDateTimeVi(detail.payment_expires_at)}.</>
                        )}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {(
                        [
                          { k: "VIETQR_DEMO", label: "VietQR (Demo)", icon: QrCode },
                          { k: "DEMO_WALLET", label: "Ví Mind Trace (Demo)", icon: Wallet },
                          { k: "CARD_DEMO", label: "Thẻ nội địa / Visa (Demo)", icon: CreditCard },
                        ] as const
                      ).map((m) => {
                        const Icon = m.icon;
                        const active = payMethod === m.k;
                        return (
                          <button
                            key={m.k}
                            type="button"
                            onClick={() => setPayMethod(m.k)}
                            className={`p-3.5 rounded-xl border text-left flex items-center gap-2.5 text-xs font-bold transition-colors ${
                              active
                                ? "border-primary bg-primary text-[var(--primary-foreground)] shadow-sm"
                                : "border-border bg-surface text-ink hover:border-primary/50"
                            }`}
                          >
                            <Icon className="w-4 h-4 shrink-0" />
                            <span>{m.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void handlePayEscrow()}
                      className="w-full min-h-[46px]"
                    >
                      {busy
                        ? "Đang xử lý tạm giữ Escrow..."
                        : `Xác nhận thanh toán ${formatMoneyVnd(detail.price_vnd)} vào Ví tạm giữ`}
                    </Button>
                  </div>
                )}

                {/* Step 2 (Unified): 2-Way Confirmation + Live Session Timer & Overtime */}
                <div className="space-y-4 rounded-2xl border border-primary/30 bg-surface p-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Timer className="w-5 h-5 text-primary shrink-0" />
                      <div>
                        <h3 className="text-sm font-bold text-ink">
                          Bước 2: Xác nhận tham gia &amp; Đồng hồ Phiên tham vấn
                        </h3>
                        <p className="text-xs text-ink-muted">
                          Bấm 1 nút duy nhất để xác nhận tham gia, giải ngân Escrow an toàn và khởi chạy đồng hồ khi cả hai cùng sẵn sàng.
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {detail.both_checked_in && (
                        <span className="inline-flex items-center gap-1 text-xs font-bold px-3 py-1 rounded-full bg-primary/15 text-primary">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Đã xác nhận 2 phía
                        </span>
                      )}
                      <span className="text-xs font-bold px-3 py-1 rounded-full border border-border bg-surface-muted text-ink">
                        {sessionSnap?.connection_state === "ACTIVE"
                          ? sessionSnap.delivery_mode === "offline"
                            ? "Đang gặp trực tiếp (Offline)"
                            : "Đang diễn ra (Online)"
                          : sessionSnap?.connection_state === "WAITING_PEER"
                          ? "Đang chờ bên còn lại"
                          : sessionSnap?.connection_state === "RECONNECTING"
                          ? "Tạm mất kết nối (giữ giờ)"
                          : sessionSnap?.connection_state === "ENDED"
                          ? "Đã kết thúc"
                          : "Chưa bắt đầu"}
                      </span>
                    </div>
                  </div>

                  {/* 2-Party Status Cards */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
                      <p className="text-xs font-semibold text-ink-muted">Người dùng</p>
                      <p className="text-sm font-bold text-ink mt-1">
                        {detail.user_checked_in_at || sessionSnap?.user_joined_session_at
                          ? `✓ Đã xác nhận (${formatDateTimeVi(
                              (detail.user_checked_in_at || sessionSnap?.user_joined_session_at) as string
                            )})`
                          : "Chưa bấm xác nhận"}
                      </p>
                    </div>
                    <div className="rounded-xl border border-border bg-surface-muted/40 p-3.5">
                      <p className="text-xs font-semibold text-ink-muted">Chuyên gia</p>
                      <p className="text-sm font-bold text-ink mt-1">
                        {detail.expert_checked_in_at || sessionSnap?.expert_joined_session_at
                          ? `✓ Đã xác nhận (${formatDateTimeVi(
                              (detail.expert_checked_in_at || sessionSnap?.expert_joined_session_at) as string
                            )})`
                          : "Chưa bấm xác nhận"}
                      </p>
                    </div>
                  </div>

                  {detail.no_show_outcome && (
                    <Alert variant="warning">
                      Kết quả xử lý vắng mặt tự động: <strong>{detail.no_show_outcome}</strong>.
                    </Alert>
                  )}

                  {/* Big Timer Readout */}
                  {sessionSnap && liveClock && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 text-center">
                        <p className="text-xs font-semibold text-ink-muted">Thời lượng gói đặt</p>
                        <p className="text-xl font-extrabold text-ink mt-1">
                          {sessionSnap.duration_minutes} phút
                        </p>
                      </div>
                      <div
                        className={`rounded-xl border p-3.5 text-center ${
                          liveClock.isTimeUp
                            ? "border-amber-500/40 bg-amber-500/10"
                            : "border-primary/30 bg-primary/5"
                        }`}
                      >
                        <p className="text-xs font-semibold text-ink-muted">
                          {liveClock.isTimeUp ? "Thời gian phát sinh (Quá giờ)" : "Thời gian còn lại"}
                        </p>
                        <p
                          className={`text-2xl font-extrabold tabular-nums mt-1 ${
                            liveClock.isTimeUp ? "text-amber-700 dark:text-amber-300" : "text-primary"
                          }`}
                        >
                          {liveClock.isTimeUp
                            ? `+${formatMmSs(liveClock.overtime)}`
                            : formatMmSs(liveClock.remaining)}
                        </p>
                      </div>
                      <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 text-center">
                        <p className="text-xs font-semibold text-ink-muted">Trạng thái quá giờ</p>
                        <p className="text-xs font-bold text-ink mt-2">
                          {sessionSnap.overtime_status === "PENDING_EXPERT_DECISION"
                            ? "Chờ chuyên gia chốt phí"
                            : sessionSnap.overtime_status === "BILLED_UNPAID"
                            ? "Có hóa đơn chưa thanh toán"
                            : sessionSnap.overtime_status === "BILLED_PAID"
                            ? "Đã tất toán phí quá giờ"
                            : sessionSnap.overtime_status === "COMPLETED_NO_OVERTIME"
                            ? "Hoàn tất (Không thu phí dư)"
                            : "Trong giờ tiêu chuẩn"}
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Unified Action Buttons */}
                  {detail.viewer_role !== "admin" && (
                    <div className="flex flex-wrap items-center gap-3">
                      {detail.payment_status === "PENDING_PAYMENT" ? (
                        <p className="text-xs font-medium text-ink-muted">
                          {detail.viewer_role === "user"
                            ? "Hãy hoàn tất Bước 1 (Thanh toán tạm giữ Escrow) ở trên để mở nút bắt đầu phiên."
                            : "Đang chờ khách hàng hoàn tất thanh toán tạm giữ Escrow."}
                        </p>
                      ) : (
                        <>
                          {sessionSnap && !sessionSnap.is_ended && !sessionSnap.both_joined && (
                            <Button
                              type="button"
                              variant="primary"
                              disabled={
                                busy ||
                                sessionSnap.can_start_now === false ||
                                (sessionSnap.viewer_role === "user" &&
                                  Boolean(sessionSnap.user_joined_session_at)) ||
                                (sessionSnap.viewer_role === "professional" &&
                                  Boolean(sessionSnap.expert_joined_session_at))
                              }
                              onClick={() => void handleStartSession()}
                              className="min-h-[44px]"
                            >
                              <PlayCircle className="w-4 h-4 mr-1.5" />
                              {(sessionSnap.viewer_role === "user" &&
                                sessionSnap.user_joined_session_at) ||
                              (sessionSnap.viewer_role === "professional" &&
                                sessionSnap.expert_joined_session_at)
                                ? "Đã xác nhận — Đang chờ bên còn lại"
                                : sessionSnap.can_start_now === false
                                ? sessionSnap.start_window_opens_at
                                  ? `Chưa đến giờ (Mở lúc ${formatDateTimeVi(sessionSnap.start_window_opens_at)})`
                                  : "Chưa đến giờ mở phiên"
                                : "Xác nhận tham gia & Bắt đầu phiên"}
                            </Button>
                          )}

                          {sessionSnap && !sessionSnap.is_ended && sessionSnap.is_started && (
                            <Button
                              type="button"
                              variant="primary"
                              disabled={busy}
                              onClick={() => void handleEndSession()}
                              className="min-h-[44px]"
                            >
                              <StopCircle className="w-4 h-4 mr-1.5" />
                              Kết thúc phiên &amp; Chốt thời gian
                            </Button>
                          )}

                          <Link
                            href={`/consultation-chat?room=${encodeURIComponent(detail.appointment_id)}`}
                            className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-strong bg-surface-muted px-4 py-2 text-xs font-bold text-ink hover:border-primary hover:text-primary transition-colors"
                          >
                            <MessageSquare className="w-4 h-4 shrink-0" />
                            <span>Mở phòng chat 1-1</span>
                          </Link>

                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => setDisputeOpen((v) => !v)}
                            className="min-h-[44px]"
                          >
                            Gửi khiếu nại / Tranh chấp
                          </Button>
                        </>
                      )}
                    </div>
                  )}

                  {/* Expert Overtime Billing Decision Panel */}
                  {sessionSnap &&
                    sessionSnap.viewer_role === "professional" &&
                    sessionSnap.is_ended &&
                    sessionSnap.overtime_status === "PENDING_EXPERT_DECISION" && (
                      <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-3">
                        <div className="space-y-1">
                          <h4 className="text-sm font-bold text-ink">
                            Chốt phí thời gian phát sinh ({formatMmSs(sessionSnap.overtime_seconds)})
                          </h4>
                          <p className="text-xs text-ink-muted leading-relaxed">
                            Công thức minh bạch: miễn phí{" "}
                            <strong>{sessionSnap.overtime_quote.grace_minutes} phút ân hạn</strong> đầu tiên, sau đó làm tròn lên mỗi{" "}
                            <strong>block {sessionSnap.overtime_quote.block_minutes} phút</strong> →{" "}
                            <strong>{sessionSnap.overtime_quote.billable_minutes} phút tính phí</strong>. Mức gợi ý tối đa:{" "}
                            <strong className="text-primary">
                              {formatMoneyVnd(sessionSnap.overtime_quote.suggested_amount_vnd)}
                            </strong>
                            .
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-3">
                          <label className="flex-1 min-w-[200px] space-y-1">
                            <span className="text-xs font-semibold text-ink">
                              Số tiền thực thu (VNĐ, tối đa {formatMoneyVnd(sessionSnap.overtime_quote.suggested_amount_vnd)})
                            </span>
                            <input
                              type="number"
                              min={0}
                              max={sessionSnap.overtime_quote.suggested_amount_vnd}
                              value={customOvertimeVnd}
                              onChange={(e) => setCustomOvertimeVnd(e.target.value)}
                              className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-sm text-ink"
                            />
                          </label>
                          <div className="flex flex-wrap gap-2 pt-4">
                            <Button
                              type="button"
                              variant="primary"
                              disabled={busy}
                              onClick={() => void handleDecideOvertime("CHARGE")}
                              className="min-h-[42px]"
                            >
                              Tính thêm tiền
                            </Button>
                            <Button
                              type="button"
                              variant="secondary"
                              disabled={busy}
                              onClick={() => void handleDecideOvertime("WAIVE")}
                              className="min-h-[42px]"
                            >
                              Không tính phí phát sinh
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}

                  {/* Issued Overtime Invoice Summary */}
                  {sessionSnap?.overtime_invoice && (
                    <div className="rounded-xl border border-border bg-surface-muted/50 p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs">
                      <div className="space-y-0.5">
                        <p className="font-bold text-ink">
                          Hóa đơn phí quá giờ: {formatMoneyVnd(sessionSnap.overtime_invoice.final_amount_vnd)} (
                          {sessionSnap.overtime_invoice.billable_minutes} phút)
                        </p>
                        <p className="text-ink-muted">
                          Trạng thái: <strong>{sessionSnap.overtime_invoice.status}</strong>
                        </p>
                      </div>
                      {sessionSnap.viewer_role === "user" &&
                        sessionSnap.overtime_invoice.status === "UNPAID_OVERTIME" && (
                          <Button
                            type="button"
                            variant="primary"
                            disabled={busy}
                            onClick={() =>
                              void handlePayOvertime(sessionSnap.overtime_invoice!.id)
                            }
                            className="min-h-[38px] text-xs"
                          >
                            Thanh toán ngay
                          </Button>
                        )}
                    </div>
                  )}
                </div>
              </>
            )}

            {/* Time-Up Popup Modal */}
            {timeUpPopupOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
                <Card className="max-w-md w-full p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <AlertTriangle className="w-6 h-6 text-amber-600 shrink-0 mt-0.5" />
                    <div className="space-y-1.5">
                      <h3 className="text-base font-bold text-ink">Thời gian đặt lịch đã hết</h3>
                      <p className="text-sm text-ink-muted leading-relaxed">
                        Từ thời điểm này hệ thống sẽ bắt đầu ghi nhận thời gian phát sinh (miễn phí{" "}
                        {sessionSnap?.overtime_quote.grace_minutes ?? 3} phút ân hạn đầu tiên, sau đó làm tròn mỗi block{" "}
                        {sessionSnap?.overtime_quote.block_minutes ?? 5} phút).
                      </p>
                    </div>
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => {
                        setTimeUpPopupOpen(false);
                        setTimeUpDismissed(true);
                      }}
                    >
                      Tôi đã hiểu
                    </Button>
                  </div>
                </Card>
              </div>
            )}

            {/* Dispute Form */}
            {disputeOpen && (
              <form
                onSubmit={handleSubmitDispute}
                className="space-y-3 rounded-2xl border border-border bg-surface p-5"
              >
                <h4 className="text-sm font-bold text-ink">Mở khiếu nại cho Quản trị viên</h4>
                <select
                  value={disputeType}
                  onChange={(e) => setDisputeType(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                >
                  <option value="CHECKIN_NO_SHOW">Sự cố Check-in / Vắng mặt (No-show)</option>
                  <option value="ESCROW_SETTLEMENT">Khiếu nại giữ / hoàn tiền Escrow</option>
                  <option value="OVERTIME_DISPUTE">Khiếu nại phí quá giờ</option>
                  <option value="SESSION_QUALITY">Chất lượng buổi tham vấn</option>
                </select>
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  rows={3}
                  required
                  minLength={10}
                  placeholder="Mô tả rõ sự cố xảy ra (tối thiểu 10 ký tự)..."
                  className="w-full rounded-xl border border-border bg-surface-muted p-3 text-sm text-ink"
                />
                <div className="flex justify-end gap-2">
                  <Button type="button" variant="ghost" onClick={() => setDisputeOpen(false)}>
                    Hủy
                  </Button>
                  <Button type="submit" variant="primary" disabled={busy}>
                    Gửi khiếu nại
                  </Button>
                </div>
              </form>
            )}

            {/* Policy & Ledger History */}
            <div className="space-y-2 pt-2 border-t border-border">
              <h3 className="text-sm font-bold text-ink">Sổ cái giao dịch Escrow của lịch này</h3>
              {detail.transactions.length === 0 ? (
                <p className="text-xs text-ink-muted">Chưa có giao dịch tài chính nào cho lịch hẹn này.</p>
              ) : (
                <div className="space-y-2">
                  {detail.transactions.map((tx) => (
                    <div
                      key={tx.id}
                      className="rounded-xl border border-border bg-surface-muted/40 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-bold text-ink">{tx.tx_type}</span>
                        {tx.note && <p className="text-ink-muted mt-0.5">{tx.note}</p>}
                      </div>
                      <div className="text-right">
                        <p className="font-bold text-primary">{formatMoneyVnd(tx.amount_vnd)}</p>
                        <p className="text-ink-muted">
                          {tx.created_at ? formatDateTimeVi(tx.created_at) : ""}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Card>
        </>
        );
      })()}
    </div>
  );
}
