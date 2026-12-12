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
  QrCode,
  ShieldCheck,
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
  checkInAppointment,
  formatMoneyVnd,
  getAppointmentEscrow,
  getFormatMetaVi,
  getMyBillingStatus,
  getSessionTypeLabelVi,
  openAppointmentDispute,
  PAYMENT_STATUS_LABELS_VI,
  payAppointmentEscrow,
  payOvertimeInvoice,
  type AppointmentEscrowDetail,
  type UserBillingStatus,
} from "@/lib/billingApi";

type PayMethod = "DEMO_WALLET" | "VIETQR_DEMO" | "CARD_DEMO";

export default function AppointmentCheckoutEscrowPage() {
  const params = useParams<{ id: string }>();
  const rawId = typeof params?.id === "string" ? params.id : "";
  const isDebtMode = rawId === "debt";

  const [detail, setDetail] = useState<AppointmentEscrowDetail | null>(null);
  const [billing, setBilling] = useState<UserBillingStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<PayMethod>("VIETQR_DEMO");

  // Dispute form state
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeType, setDisputeType] = useState("CHECKIN_NO_SHOW");
  const [disputeReason, setDisputeReason] = useState("");

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [bStatus, escDetail] = await Promise.all([
        getMyBillingStatus().catch(() => null),
        !isDebtMode && rawId ? getAppointmentEscrow(rawId) : Promise.resolve(null),
      ]);
      setBilling(bStatus);
      setDetail(escDetail);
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

  async function handlePayEscrow() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await payAppointmentEscrow(detail.appointment_id, payMethod);
      setDetail(updated);
      setNoticeMsg(
        "Thanh toán thành công! Khoản tiền hiện đang ở trạng thái Tạm giữ an toàn (HELD_IN_ESCROW) và chỉ giải ngân khi cả hai xác nhận tham gia."
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Thanh toán thất bại, vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  }

  async function handleCheckIn() {
    if (!detail) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await checkInAppointment(detail.appointment_id);
      setDetail(updated);
      setNoticeMsg(
        updated.both_checked_in
          ? "Cả hai bên đã xác nhận tham gia! Khoản tiền Escrow đã được giải ngân an toàn cho chuyên gia."
          : "Đã ghi nhận bạn tham gia! Hệ thống đang chờ bên còn lại bấm 'Tôi đã tham gia' để hoàn tất xác thực."
      );
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể xác nhận tham gia lúc này.");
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
                      fmtMeta.isOffline
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                        : "bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-300"
                    }`}
                  >
                    {fmtMeta.isOffline ? (
                      <MapPin className="w-3.5 h-3.5 shrink-0" />
                    ) : (
                      <Video className="w-3.5 h-3.5 shrink-0" />
                    )}
                    <span>{fmtMeta.fullLabel}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-primary/10 text-primary">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    {getSessionTypeLabelVi(detail.session_type, detail.format)}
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

            {/* Step 1: Payment Checkout Box if PENDING_PAYMENT */}
            {detail.payment_status === "PENDING_PAYMENT" && detail.viewer_role === "user" && (
              <div className="space-y-4 rounded-2xl border border-primary/30 bg-primary/5 p-5">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-ink">
                    Chọn phương thức thanh toán tạm giữ (Demo Escrow Checkout)
                  </h3>
                  <p className="text-xs text-ink-muted">
                    Khoản tiền sẽ nằm ở trạng thái <strong>HELD_IN_ESCROW</strong> (tạm giữ an toàn) cho đến khi cả hai cùng bấm &ldquo;Tôi đã tham gia&rdquo;.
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
                            ? "border-primary bg-primary text-white shadow-sm"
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

            {/* Step 2: 2-Way Check-In ("Tôi đã tham gia") */}
            <div className="space-y-4 rounded-2xl border border-border bg-surface-muted/50 p-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <h3 className="text-sm font-bold text-ink">Xác nhận tham gia 2 phía (Check-in)</h3>
                  <p className="text-xs text-ink-muted">
                    Cửa sổ check-in mở từ{" "}
                    <strong>
                      {detail.checkin_window.opens_at
                        ? formatDateTimeVi(detail.checkin_window.opens_at)
                        : "15 phút trước giờ hẹn"}
                    </strong>{" "}
                    đến{" "}
                    <strong>
                      {detail.checkin_window.closes_at
                        ? formatDateTimeVi(detail.checkin_window.closes_at)
                        : "15 phút sau giờ hẹn"}
                    </strong>
                    .
                  </p>
                </div>
                {detail.both_checked_in && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full bg-primary/15 text-primary">
                    <CheckCircle2 className="w-4 h-4" /> Đã xác nhận đủ 2 phía
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="rounded-xl border border-border bg-surface p-3.5">
                  <p className="text-xs font-semibold text-ink-muted">Người dùng</p>
                  <p className="text-sm font-bold text-ink mt-1">
                    {detail.user_checked_in_at
                      ? `✓ Đã xác nhận (${formatDateTimeVi(detail.user_checked_in_at)})`
                      : "Chưa bấm xác nhận"}
                  </p>
                </div>
                <div className="rounded-xl border border-border bg-surface p-3.5">
                  <p className="text-xs font-semibold text-ink-muted">Chuyên gia</p>
                  <p className="text-sm font-bold text-ink mt-1">
                    {detail.expert_checked_in_at
                      ? `✓ Đã xác nhận (${formatDateTimeVi(detail.expert_checked_in_at)})`
                      : "Chưa bấm xác nhận"}
                  </p>
                </div>
              </div>

              {detail.viewer_role !== "admin" && (
                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="button"
                    variant="primary"
                    disabled={
                      busy ||
                      detail.checkin_window.already_checked_in ||
                      !detail.checkin_window.can_checkin_now
                    }
                    onClick={() => void handleCheckIn()}
                    className="min-h-[44px]"
                  >
                    <CheckCircle2 className="w-4 h-4 mr-1.5" />
                    {detail.checkin_window.already_checked_in
                      ? "Bạn đã xác nhận tham gia"
                      : detail.checkin_window.can_checkin_now
                      ? "Tôi đã tham gia"
                      : "Chưa đến cửa sổ Check-in"}
                  </Button>

                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => setDisputeOpen((v) => !v)}
                    className="min-h-[44px]"
                  >
                    Gửi khiếu nại / Tranh chấp
                  </Button>
                </div>
              )}

              {detail.no_show_outcome && (
                <Alert variant="warning">
                  Kết quả xử lý vắng mặt tự động: <strong>{detail.no_show_outcome}</strong>.
                </Alert>
              )}
            </div>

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
