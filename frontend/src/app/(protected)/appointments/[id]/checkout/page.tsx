"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  Building2,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Landmark,
  MapPin,
  MessageSquare,
  PlayCircle,
  QrCode,
  ShieldCheck,
  StopCircle,
  Timer,
  Video,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { useRealtimeChat } from "@/hooks/useRealtimeChat";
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

function copyTextSafe(text: string): boolean {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    void navigator.clipboard.writeText(text).catch(() => {});
    return true;
  }
  if (typeof document !== "undefined") {
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    try {
      const ok = document.execCommand("copy");
      document.body.removeChild(el);
      return ok;
    } catch {
      document.body.removeChild(el);
    }
  }
  return false;
}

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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [snapReceivedAtMs, setSnapReceivedAtMs] = useState(() => Date.now());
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
      setSnapReceivedAtMs(Date.now());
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

  const refreshSessionSilent = useCallback(async () => {
    if (isDebtMode || !rawId) return;
    try {
      const [escDetail, sessDetail] = await Promise.all([
        getAppointmentEscrow(rawId).catch(() => null),
        getAppointmentSession(rawId).catch(() => null),
      ]);
      if (escDetail) setDetail(escDetail);
      if (sessDetail) {
        setSessionSnap(sessDetail);
        setSnapReceivedAtMs(Date.now());
      }
    } catch {
      // ignore silent poll errors
    }
  }, [isDebtMode, rawId]);

  useRealtimeChat({
    enabled: !isDebtMode && Boolean(rawId),
    onSessionStateUpdated: (ev) => {
      if (ev.appointment_id === rawId) {
        void refreshSessionSilent();
      }
    },
  });

  // 1s UI ticker for smooth countdown / overtime count-up
  useEffect(() => {
    if (!sessionSnap || !sessionSnap.is_started || sessionSnap.is_ended) return;
    const id = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [sessionSnap]);

  // 6s silent sync while session is not ended (keeps WAITING_PEER, pre-window open, and Offline timer fresh)
  useEffect(() => {
    if (isDebtMode || !rawId || !sessionSnap || sessionSnap.is_ended) return;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void refreshSessionSilent();
    }, 6000);
    return () => clearInterval(id);
  }, [isDebtMode, rawId, sessionSnap?.is_ended, refreshSessionSilent]);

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
        .then((next) => {
          setSessionSnap(next);
          setSnapReceivedAtMs(Date.now());
        })
        .catch(() => {});
    }, 20000);
    return () => clearInterval(id);
  }, [sessionSnap?.is_started, sessionSnap?.is_ended, sessionSnap?.delivery_mode, rawId, isDebtMode]);

  const liveClock = (() => {
    if (!sessionSnap) return null;
    const deltaSec =
      sessionSnap.is_started && !sessionSnap.is_ended
        ? Math.max(0, Math.floor((nowTickMs - snapReceivedAtMs) / 1000))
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
      setSnapReceivedAtMs(Date.now());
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

  function handleCopyField(key: string, value: string) {
    if (!value) return;
    copyTextSafe(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey((prev) => (prev === key ? null : prev)), 2000);
  }

  async function handlePayEscrow() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await payAppointmentEscrow(detail.appointment_id, "BANK_QR_ADMIN");
      setDetail(updated);
      setNoticeMsg(
        "Xác nhận chuyển khoản thành công! Khoản tiền đang được tạm giữ an toàn tại Kho Escrow Mind Trace (HELD_IN_ESCROW) và chỉ giải ngân khi cả hai xác nhận tham gia."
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
      await payOvertimeInvoice(invoiceId, "BANK_QR_ADMIN");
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

          {billing.escrow_bank && (
            <div className="rounded-2xl border border-border bg-surface p-4 grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              <div className="flex flex-col items-center">
                <div className="w-40 h-40 rounded-xl border border-border bg-white p-2 shadow-sm">
                  <img
                    src={billing.escrow_bank.qr_url}
                    alt="Mã QR chuyển khoản kho Escrow Mind Trace"
                    className="w-full h-full object-contain"
                  />
                </div>
                <span className="text-[11px] text-ink-muted mt-1.5">Quét mã QR ngân hàng trung gian Admin</span>
              </div>
              <div className="md:col-span-2 space-y-2 text-xs">
                <p className="font-bold text-ink flex items-center gap-1.5">
                  <Landmark className="w-4 h-4 text-primary" />
                  <span>Chuyển khoản ngân hàng qua mã QR trung gian Mind Trace</span>
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="rounded-xl bg-surface-muted/60 p-2.5">
                    <span className="text-ink-muted block text-[11px]">Ngân hàng</span>
                    <span className="font-bold text-ink">{billing.escrow_bank.bank_name}</span>
                  </div>
                  <div className="rounded-xl bg-surface-muted/60 p-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <span className="text-ink-muted block text-[11px]">Số tài khoản</span>
                      <span className="font-bold text-ink break-all">{billing.escrow_bank.account_number}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyField("debt-acct", billing.escrow_bank?.account_number || "")}
                      className="text-primary hover:underline text-[11px] font-semibold inline-flex items-center gap-1 shrink-0"
                    >
                      {copiedKey === "debt-acct" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                <p className="text-[11px] text-ink-muted">
                  Chủ TK: <strong className="text-ink">{billing.escrow_bank.account_holder}</strong> • Nội dung CK:{" "}
                  <strong className="text-primary">{billing.escrow_bank.transfer_content}</strong>
                </p>
              </div>
            </div>
          )}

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
                    Mã CK: <strong className="text-primary">{inv.payment_reference_code || inv.appointment_id.slice(0, 8)}</strong> • Số tiền:{" "}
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
                  Tôi đã chuyển khoản (Xác nhận Demo)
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
                {/* Step 1: Payment Checkout Box if PENDING_PAYMENT — Admin Bank QR Transfer ONLY */}
                {detail.payment_status === "PENDING_PAYMENT" && detail.viewer_role === "user" && (
                  <div className="space-y-5 rounded-2xl border border-primary/35 bg-primary/5 p-5 sm:p-6">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <span className="inline-flex items-center gap-1.5 rounded-full bg-primary/15 px-3 py-1 text-[11px] font-bold text-primary">
                          <QrCode className="w-3.5 h-3.5" />
                          <span>Chuyển khoản ngân hàng qua mã QR trung gian</span>
                        </span>
                        <h3 className="text-base font-bold text-ink pt-1">
                          Bước 1: Chuyển khoản vào Kho tạm giữ Escrow (Mind Trace)
                        </h3>
                        <p className="text-xs text-ink-muted leading-relaxed">
                          Tiền được giữ an toàn ở trạng thái <strong>HELD_IN_ESCROW</strong> bởi tài khoản trung gian của nền tảng và chỉ giải ngân cho chuyên gia khi cả hai bên xác nhận tham gia.
                          {detail.payment_expires_at && (
                            <> Giữ chỗ đến: <strong>{formatDateTimeVi(detail.payment_expires_at)}</strong>.</>
                          )}
                        </p>
                      </div>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-surface px-3 py-1 text-[11px] font-semibold text-ink-muted">
                        <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                        <span>{detail.escrow_bank?.sepay_enabled ? "SePay tự động sẵn sàng" : "Đối soát Escrow an toàn"}</span>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-5 gap-5 items-center rounded-2xl border border-border bg-surface p-4 sm:p-5">
                      {/* QR Code Column */}
                      <div className="md:col-span-2 flex flex-col items-center text-center space-y-2.5">
                        <div className="w-44 h-44 sm:w-52 sm:h-52 rounded-2xl border-2 border-primary/25 bg-white p-2.5 shadow-sm flex items-center justify-center">
                          <img
                            src={detail.escrow_bank?.qr_url || detail.escrow_bank?.vietqr_fallback_url || ""}
                            onError={(e) => {
                              const fallback = detail.escrow_bank?.vietqr_fallback_url;
                              if (fallback && e.currentTarget.src !== fallback) {
                                e.currentTarget.src = fallback;
                              }
                            }}
                            alt="Mã QR chuyển khoản Kho Escrow Mind Trace"
                            className="w-full h-full object-contain"
                          />
                        </div>
                        <p className="text-[11px] text-ink-muted">
                          Mở ứng dụng Ngân hàng / Ví điện tử bất kỳ và quét mã QR trên
                        </p>
                      </div>

                      {/* Bank Transfer Details Column */}
                      <div className="md:col-span-3 space-y-3 text-xs">
                        <div className="rounded-xl border border-border bg-surface-muted/50 p-3 flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] text-ink-muted flex items-center gap-1">
                              <Building2 className="w-3.5 h-3.5" /> Ngân hàng thụ hưởng
                            </p>
                            <p className="text-sm font-bold text-ink mt-0.5 truncate">
                              {detail.escrow_bank?.bank_name || "MB Bank (Ngân hàng TMCP Quân Đội)"}
                            </p>
                          </div>
                        </div>

                        <div className="rounded-xl border border-border bg-surface-muted/50 p-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] text-ink-muted">Số tài khoản trung gian (Admin Escrow)</p>
                            <p className="text-base font-extrabold tracking-wide text-ink mt-0.5 break-all">
                              {detail.escrow_bank?.account_number || "0909888666888"}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyField("acct", detail.escrow_bank?.account_number || "0909888666888")
                            }
                            className="min-h-[36px] px-3 rounded-lg border border-border bg-surface text-xs font-semibold text-primary hover:bg-primary hover:text-[var(--primary-foreground)] inline-flex items-center gap-1.5 transition-colors shrink-0"
                          >
                            {copiedKey === "acct" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedKey === "acct" ? "Đã chép" : "Sao chép"}</span>
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="rounded-xl border border-border bg-surface-muted/50 p-3">
                            <p className="text-[11px] text-ink-muted">Chủ tài khoản</p>
                            <p className="text-xs font-bold text-ink mt-0.5 uppercase">
                              {detail.escrow_bank?.account_holder || "MIND TRACE AI ESCROW"}
                            </p>
                          </div>
                          <div className="rounded-xl border border-border bg-surface-muted/50 p-3 flex items-center justify-between gap-2">
                            <div>
                              <p className="text-[11px] text-ink-muted">Số tiền chính xác</p>
                              <p className="text-sm font-extrabold text-primary mt-0.5">
                                {formatMoneyVnd(detail.price_vnd)}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => handleCopyField("amt", String(detail.price_vnd))}
                              className="p-2 rounded-lg border border-border bg-surface text-primary hover:bg-primary hover:text-[var(--primary-foreground)] transition-colors"
                              title="Sao chép số tiền"
                            >
                              {copiedKey === "amt" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            </button>
                          </div>
                        </div>

                        <div className="rounded-xl border border-primary/40 bg-primary/8 p-3 flex flex-wrap items-center justify-between gap-2">
                          <div className="min-w-0 flex-1">
                            <p className="text-[11px] font-semibold text-primary">
                              Nội dung chuyển khoản (Bắt buộc ghi đúng mã để đối soát tự động)
                            </p>
                            <p className="text-base font-extrabold tracking-wider text-ink mt-0.5 break-all">
                              {detail.escrow_bank?.transfer_content || detail.payment_reference_code || `MT${detail.appointment_id.slice(0, 8).toUpperCase()}`}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              handleCopyField(
                                "ref",
                                detail.escrow_bank?.transfer_content ||
                                  detail.payment_reference_code ||
                                  `MT${detail.appointment_id.slice(0, 8).toUpperCase()}`
                              )
                            }
                            className="min-h-[36px] px-3 rounded-lg bg-primary text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity shrink-0"
                          >
                            {copiedKey === "ref" ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                            <span>{copiedKey === "ref" ? "Đã chép" : "Sao chép mã"}</span>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy}
                        onClick={() => void handlePayEscrow()}
                        className="w-full min-h-[48px] text-sm font-bold"
                      >
                        {busy
                          ? "Đang xác nhận và tạm giữ Escrow..."
                          : `Tôi đã chuyển khoản ${formatMoneyVnd(detail.price_vnd)} (Xác nhận ngay — Demo)`}
                      </Button>
                      <p className="text-[11px] text-center text-ink-muted">
                        Chế độ Demo/Test: bấm nút trên để mô phỏng giao dịch chuyển khoản thành công và đi tiếp vào luồng tạm giữ &amp; giải ngân Escrow (sẵn sàng tự động bắt giao dịch qua SePay Webhook ở môi trường production).
                      </p>
                    </div>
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
                          : sessionSnap?.connection_state === "EXPIRED"
                          ? "Đã quá giờ mở phiên"
                          : sessionSnap?.connection_state === "ENDED"
                          ? "Đã kết thúc / Đóng"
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

                  {sessionSnap?.start_blocked_reason &&
                    sessionSnap.start_block_code !== "TOO_EARLY" &&
                    sessionSnap.start_block_code !== "PENDING_PAYMENT" && (
                      <Alert variant="warning">{sessionSnap.start_blocked_reason}</Alert>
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
                          {sessionSnap &&
                            !sessionSnap.is_ended &&
                            !sessionSnap.both_joined &&
                            sessionSnap.start_block_code !== "WINDOW_EXPIRED" &&
                            sessionSnap.start_block_code !== "NO_SHOW" && (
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
                                    ? sessionSnap.start_block_code === "TOO_EARLY" &&
                                      sessionSnap.start_window_opens_at
                                      ? `Chưa đến giờ (Mở lúc ${formatDateTimeVi(sessionSnap.start_window_opens_at)})`
                                      : sessionSnap.start_blocked_reason || "Chưa thể mở phiên lúc này"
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
