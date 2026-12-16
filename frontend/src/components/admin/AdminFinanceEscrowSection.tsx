"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Landmark,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  Scale,
  ShieldCheck,
  Sliders,
  StopCircle,
  Upload,
  Wallet,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import { formatDateTimeVi } from "@/lib/appointmentsApi";
import {
  adminForceEndSession,
  adminUpdateThreadStatus,
  formatMmSs,
  formatMoneyVnd,
  getAdminBillingOverview,
  getAdminLiveSessions,
  listAdminDisputes,
  listAdminEscrowTransactions,
  listAdminOvertimeInvoices,
  listAdminProfessionalWallets,
  overrideAdminOvertimeInvoice,
  recordAdminExpertPayout,
  resolveAdminDispute,
  settleDueEscrowByAdmin,
  updateAdminBillingPolicies,
  uploadAdminEscrowQr,
  type AdminBillingOverview,
  type AdminLiveSessionsData,
  type BankAccountInfo,
  type BillingPolicy,
  type BookingDisputeItem,
  type EscrowTransactionItem,
  type OvertimeInvoiceItem,
} from "@/lib/billingApi";

type SubTab = "live" | "disputes" | "overtime" | "wallets" | "policies";

export function AdminFinanceEscrowSection() {
  const [subTab, setSubTab] = useState<SubTab>("live");
  const [overview, setOverview] = useState<AdminBillingOverview | null>(null);
  const [liveData, setLiveData] = useState<AdminLiveSessionsData | null>(null);
  const [disputes, setDisputes] = useState<BookingDisputeItem[]>([]);
  const [invoices, setInvoices] = useState<OvertimeInvoiceItem[]>([]);
  const [wallets, setWallets] = useState<
    Array<{
      professional_id: string;
      user_id: string;
      title: string;
      hourly_rate: string;
      hourly_rate_vnd: number;
      wallet_available_vnd: number;
      wallet_held_vnd: number;
      bank_account?: BankAccountInfo | null;
    }>
  >([]);
  const [transactions, setTransactions] = useState<EscrowTransactionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  // Dispute resolve state
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [resolveAction, setResolveAction] = useState("FORCE_REFUND_TO_USER");
  const [resolveReason, setResolveReason] = useState("");
  const [splitRefundVnd, setSplitRefundVnd] = useState(0);
  const [splitReleaseVnd, setSplitReleaseVnd] = useState(0);

  // Policy form state
  const [policyDraft, setPolicyDraft] = useState<Partial<BillingPolicy>>({});
  const [policyReason, setPolicyReason] = useState("");
  const [uploadingEscrowQr, setUploadingEscrowQr] = useState(false);

  async function handleUploadEscrowQr(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || uploadingEscrowQr) return;
    setUploadingEscrowQr(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await uploadAdminEscrowQr(file);
      if (res?.policy) setPolicyDraft(res.policy);
      setNoticeMsg("Đã cập nhật ảnh mã QR ngân hàng trung gian Escrow của Admin!");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể tải ảnh mã QR Escrow.");
    } finally {
      setUploadingEscrowQr(false);
      e.target.value = "";
    }
  }

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [ov, liveRes, dList, iList, wList, txList] = await Promise.all([
        getAdminBillingOverview(),
        getAdminLiveSessions().catch(() => null),
        listAdminDisputes("all"),
        listAdminOvertimeInvoices("all"),
        listAdminProfessionalWallets(),
        listAdminEscrowTransactions({ limit: 40 }),
      ]);
      setOverview(ov);
      setLiveData(liveRes);
      setDisputes(dList);
      setInvoices(iList);
      setWallets(wList);
      setTransactions(txList);
      setPolicyDraft(ov.policy);
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError && err.message
          ? err.message
          : "Không thể tải dữ liệu Tài chính & Escrow (yêu cầu quyền ops_admin)."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleSettleDue() {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await settleDueEscrowByAdmin();
      setNoticeMsg(
        `Đã quét vòng đời PR 1+2: Hết hạn TT=${res.PAYMENT_EXPIRED || 0}, Chuyên gia vắng=${res.EXPERT_NO_SHOW || 0}, Khách vắng=${res.USER_NO_SHOW || 0}, Nhắc vào phiên=${res.START_NOTIFIED || 0}, Báo hết giờ=${res.TIME_UP_NOTIFIED || 0}, Auto-pause chat=${res.AUTO_PAUSED_THREADS || 0}.`
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể chạy chốt tự động.");
    } finally {
      setBusy(false);
    }
  }

  async function handleResolveDispute(disputeId: string) {
    if (resolveReason.trim().length < 10) {
      setErrorMsg("Vui lòng nhập lý do phán quyết tối thiểu 10 ký tự để lưu Audit Log.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await resolveAdminDispute(disputeId, {
        resolution_action: resolveAction,
        reason: resolveReason.trim(),
        refund_amount_vnd: resolveAction === "PARTIAL_SPLIT" ? splitRefundVnd : 0,
        release_amount_vnd: resolveAction === "PARTIAL_SPLIT" ? splitReleaseVnd : 0,
      });
      setResolvingId(null);
      setResolveReason("");
      setNoticeMsg("Đã phán quyết tranh chấp thành công và ghi nhận Audit Log.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể phán quyết tranh chấp.");
    } finally {
      setBusy(false);
    }
  }

  async function handleOverrideOvertime(
    invoiceId: string,
    action: "WAIVE" | "MARK_PAID" | "UNLOCK_BOOKING"
  ) {
    const reason = window.prompt("Nhập lý do can thiệp công nợ quá giờ (tối thiểu 10 ký tự):") || "";
    if (reason.trim().length < 10) {
      setErrorMsg("Bắt buộc nhập lý do tối thiểu 10 ký tự để ghi Audit Log.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await overrideAdminOvertimeInvoice(invoiceId, { action, reason: reason.trim() });
      setNoticeMsg(`Đã thực hiện ${action} trên hóa đơn quá giờ và lưu Audit Log.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Thao tác thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePayout(proId: string, maxAvailable: number) {
    const rawAmt = window.prompt(`Nhập số tiền chi trả (VNĐ, tối đa ${maxAvailable}):`, String(maxAvailable));
    if (!rawAmt) return;
    const amt = Number(rawAmt.replace(/[^\d]/g, ""));
    const reason = window.prompt("Nhập mã chứng từ / lý do chi trả (tối thiểu 10 ký tự):") || "";
    if (reason.trim().length < 10 || amt <= 0) {
      setErrorMsg("Số tiền phải > 0 và lý do/chứng từ tối thiểu 10 ký tự.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    try {
      await recordAdminExpertPayout(proId, { amount_vnd: amt, reason: reason.trim() });
      setNoticeMsg(`Đã ghi nhận chi trả ${formatMoneyVnd(amt)} cho chuyên gia và lưu Audit Log.`);
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể ghi nhận chi trả.");
    } finally {
      setBusy(false);
    }
  }

  async function handleForceEndSession(appointmentId: string) {
    const reason =
      window.prompt("Nhập lý do buộc kết thúc phiên bị treo (tối thiểu 10 ký tự để ghi Audit Log):") ||
      "";
    if (reason.trim().length < 10) {
      setErrorMsg("Bắt buộc nhập lý do tối thiểu 10 ký tự để lưu Audit Log.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await adminForceEndSession(appointmentId, reason.trim());
      setNoticeMsg("Đã buộc kết thúc phiên an toàn và lưu Audit Log.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể buộc kết thúc phiên.");
    } finally {
      setBusy(false);
    }
  }

  async function handleToggleThreadStatus(threadId: string, action: "PAUSE" | "REOPEN") {
    const reason =
      window.prompt(
        `Nhập lý do ${action === "PAUSE" ? "tạm dừng" : "mở lại"} phòng chat (tối thiểu 10 ký tự):`
      ) || "";
    if (reason.trim().length < 10) {
      setErrorMsg("Bắt buộc nhập lý do tối thiểu 10 ký tự để lưu Audit Log.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await adminUpdateThreadStatus(threadId, { action, reason: reason.trim() });
      setNoticeMsg(
        `Đã ${action === "PAUSE" ? "tạm dừng" : "mở lại"} phòng trò chuyện và lưu Audit Log.`
      );
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Thao tác trên phòng chat thất bại.");
    } finally {
      setBusy(false);
    }
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (policyReason.trim().length < 10) {
      setErrorMsg("Bắt buộc nhập lý do thay đổi chính sách tối thiểu 10 ký tự.");
      return;
    }
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await updateAdminBillingPolicies({ ...policyDraft, reason: policyReason.trim() });
      setPolicyReason("");
      setNoticeMsg("Đã cập nhật Chính sách vận hành động và ghi nhận Audit Log.");
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể lưu chính sách.");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return <LoadingSkeleton lines={8} />;
  }

  return (
    <div className="space-y-6">
      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {/* KPI Overview + Reconciliation Bar */}
      {overview && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <Card className="p-4 space-y-1">
              <p className="text-xs font-semibold text-ink-muted">Đang tạm giữ (Escrow)</p>
              <p className="text-xl font-extrabold text-primary">
                {formatMoneyVnd(overview.totals.held_in_escrow_vnd)}
              </p>
            </Card>
            <Card className="p-4 space-y-1">
              <p className="text-xs font-semibold text-ink-muted">Đã giải ngân chuyên gia</p>
              <p className="text-xl font-extrabold text-ink">
                {formatMoneyVnd(overview.totals.released_to_experts_vnd)}
              </p>
            </Card>
            <Card className="p-4 space-y-1">
              <p className="text-xs font-semibold text-ink-muted">Đã hoàn người dùng</p>
              <p className="text-xl font-extrabold text-ink">
                {formatMoneyVnd(overview.totals.refunded_to_users_vnd)}
              </p>
            </Card>
            <Card className="p-4 space-y-1">
              <p className="text-xs font-semibold text-ink-muted">Công nợ quá giờ chưa thu</p>
              <p className="text-xl font-extrabold text-ink">
                {formatMoneyVnd(overview.totals.unpaid_overtime_vnd)}
              </p>
            </Card>
          </div>

          <Card className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-sm">
              {overview.reconciliation.is_balanced ? (
                <CheckCircle2 className="w-5 h-5 text-primary shrink-0" />
              ) : (
                <AlertTriangle className="w-5 h-5 text-primary shrink-0" />
              )}
              <div>
                <p className="font-bold text-ink">
                  {overview.reconciliation.is_balanced
                    ? "Đối soát sổ cái Escrow: Khớp tuyệt đối (Lệch 0 VNĐ)"
                    : `Cảnh báo đối soát: Lệch ${formatMoneyVnd(overview.reconciliation.discrepancy_vnd)}`}
                </p>
                <p className="text-xs text-ink-muted">
                  Tranh chấp đang mở: {overview.open_disputes_count} • Tổng số dư ví khả dụng:{" "}
                  {formatMoneyVnd(overview.totals.wallet_available_sum_vnd)}
                </p>
              </div>
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void handleSettleDue()}
              className="min-h-[40px] text-xs"
            >
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Chốt tự động No-show & Quá hạn
            </Button>
          </Card>

          {overview.risk_alerts.length > 0 && (
            <Alert variant="warning">
              <strong>Cảnh báo rủi ro No-show (30 ngày):</strong>{" "}
              {overview.risk_alerts.map((a) => `${a.professional_title} (${a.count_30d} lần)`).join(", ")}
            </Alert>
          )}
        </>
      )}

      {/* Sub-navigation */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            {
              k: "live",
              label: `Giám sát Phiên Live (${liveData?.live_sessions.length ?? 0})`,
              icon: Activity,
            },
            { k: "disputes", label: `Tranh chấp (${disputes.length})`, icon: Scale },
            { k: "overtime", label: `Công nợ quá giờ (${invoices.length})`, icon: AlertTriangle },
            { k: "wallets", label: `Ví & Sổ cái (${wallets.length})`, icon: Wallet },
            { k: "policies", label: "Chính sách động", icon: Sliders },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = subTab === t.k;
          return (
            <button
              key={t.k}
              type="button"
              onClick={() => setSubTab(t.k)}
              className={`min-h-[42px] px-4 py-2 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 border transition-colors ${
                active
                  ? "bg-primary text-white border-primary"
                  : "bg-surface text-ink-muted border-border hover:border-primary"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-tab 0: PR 2 Live Session Monitor & Persistent Consultation Threads */}
      {subTab === "live" && (
        <div className="space-y-6">
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">
                Phiên tham vấn đang chạy trực tiếp ({liveData?.live_sessions.length ?? 0})
              </h3>
              {liveData && liveData.stuck_alerts_count > 0 && (
                <span className="text-xs font-bold px-3 py-1 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/35">
                  Cảnh báo {liveData.stuck_alerts_count} phiên quá giờ ≥{" "}
                  {liveData.max_overtime_alert_minutes} phút
                </span>
              )}
            </div>
            {!liveData || liveData.live_sessions.length === 0 ? (
              <EmptyState
                title="Hiện không có phiên tham vấn nào đang chạy trực tiếp"
                description="Khi cả hai bên xác nhận bắt đầu phiên, bộ đếm trực tiếp sẽ hiển thị tại đây (chỉ metadata, tuyệt đối không giải mã nội dung riêng tư)."
              />
            ) : (
              liveData.live_sessions.map((s) => (
                <Card
                  key={s.appointment_id}
                  className={`p-4 flex flex-wrap items-center justify-between gap-3 ${
                    s.is_overtime_alert ? "border-amber-500/50 bg-amber-500/5" : ""
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{s.session_label}</span>
                      <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-surface-muted border border-border text-primary">
                        {s.session_type} • {s.connection_state}
                      </span>
                      {s.is_overtime_alert && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-300">
                          Cảnh báo treo phiên!
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      Đã trôi qua: <strong>{formatMmSs(s.elapsed_seconds)}</strong> / Gói{" "}
                      {s.duration_minutes}p • Quá giờ:{" "}
                      <strong>+{formatMmSs(s.overtime_seconds)}</strong>
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy}
                    onClick={() => void handleForceEndSession(s.appointment_id)}
                    className="min-h-[38px] text-xs inline-flex items-center gap-1.5"
                  >
                    <StopCircle className="w-3.5 h-3.5" />
                    <span>Buộc kết thúc phiên</span>
                  </Button>
                </Card>
              ))
            )}
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-bold text-ink">
              Phòng trò chuyện Chuyên gia bền vững ({liveData?.consultation_threads.length ?? 0})
            </h3>
            {!liveData || liveData.consultation_threads.length === 0 ? (
              <p className="text-xs text-ink-muted">Chưa có phòng trò chuyện nào.</p>
            ) : (
              liveData.consultation_threads.map((t) => (
                <Card
                  key={t.id}
                  className="p-4 flex flex-wrap items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">{t.thread_label}</span>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-0.5 rounded-full border ${
                          t.status === "ACTIVE"
                            ? "bg-primary/10 border-primary/30 text-primary"
                            : "bg-surface-muted border-border text-ink-muted"
                        }`}
                      >
                        {t.status === "ACTIVE" ? "Đang mở (ACTIVE)" : "Tạm dừng giữa các lịch"}
                      </span>
                      {t.overdue_autopause && (
                        <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-300">
                          Quá hạn auto-pause
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-ink-muted">
                      Auto-pause dự kiến:{" "}
                      {t.auto_pause_at ? formatDateTimeVi(t.auto_pause_at) : "Chưa đặt"}
                      {t.paused_by_role ? ` • Tạm dừng bởi: ${t.paused_by_role}` : ""}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {t.status === "ACTIVE" ? (
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busy}
                        onClick={() => void handleToggleThreadStatus(t.id, "PAUSE")}
                        className="min-h-[36px] text-xs inline-flex items-center gap-1"
                      >
                        <PauseCircle className="w-3.5 h-3.5" /> Tạm dừng
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy}
                        onClick={() => void handleToggleThreadStatus(t.id, "REOPEN")}
                        className="min-h-[36px] text-xs inline-flex items-center gap-1"
                      >
                        <PlayCircle className="w-3.5 h-3.5" /> Mở lại
                      </Button>
                    )}
                  </div>
                </Card>
              ))
            )}
          </div>
        </div>
      )}

      {/* Sub-tab 1: Disputes */}
      {subTab === "disputes" && (
        <div className="space-y-3">
          {disputes.length === 0 ? (
            <EmptyState
              title="Chưa có hồ sơ tranh chấp nào"
              description="Các khiếu nại về check-in, vắng mặt hoặc giữ tiền Escrow sẽ xuất hiện tại đây."
            />
          ) : (
            disputes.map((d) => (
              <Card key={d.id} className="p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-surface-muted border border-border text-primary">
                      {d.dispute_type} • {d.status}
                    </span>
                    <p className="text-sm font-bold text-ink mt-1.5">
                      Lịch #{d.appointment_id.slice(0, 8)} • {formatMoneyVnd(d.price_vnd)} (Mở bởi: {d.opened_by_role})
                    </p>
                    <p className="text-xs text-ink-muted mt-1">{d.reason}</p>
                    {(d.user_bank_account?.bank_account_number || d.expert_bank_account?.bank_account_number) && (
                      <div className="mt-2 flex flex-wrap gap-3 text-[11px] text-ink-muted">
                        {d.user_bank_account?.bank_account_number && (
                          <span className="rounded-lg border border-border bg-surface-muted/60 px-2.5 py-1">
                            Hoàn khách: <strong className="text-ink">{d.user_bank_account.bank_name || "NH"}</strong> •{" "}
                            <strong className="text-ink">{d.user_bank_account.bank_account_number}</strong> ({d.user_bank_account.bank_account_holder || "—"})
                          </span>
                        )}
                        {d.expert_bank_account?.bank_account_number && (
                          <span className="rounded-lg border border-border bg-surface-muted/60 px-2.5 py-1">
                            Chuyên gia: <strong className="text-ink">{d.expert_bank_account.bank_name || "NH"}</strong> •{" "}
                            <strong className="text-ink">{d.expert_bank_account.bank_account_number}</strong>
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                  {d.status === "OPEN" && (
                    <Button
                      type="button"
                      variant="primary"
                      onClick={() => {
                        setResolvingId(resolvingId === d.id ? null : d.id);
                        setSplitRefundVnd(Math.floor((d.price_vnd || 0) / 2));
                        setSplitReleaseVnd((d.price_vnd || 0) - Math.floor((d.price_vnd || 0) / 2));
                      }}
                      className="min-h-[38px] text-xs"
                    >
                      Phán quyết
                    </Button>
                  )}
                </div>

                {d.resolution_action && (
                  <p className="text-xs text-primary font-semibold">
                    Đã xử lý: {d.resolution_action} • Hoàn: {formatMoneyVnd(d.refund_amount_vnd)} • Giải ngân:{" "}
                    {formatMoneyVnd(d.release_amount_vnd)} — {d.admin_note}
                  </p>
                )}

                {resolvingId === d.id && (
                  <div className="rounded-2xl border border-border bg-surface-muted/60 p-4 space-y-3">
                    <select
                      value={resolveAction}
                      onChange={(e) => setResolveAction(e.target.value)}
                      className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-xs font-semibold text-ink"
                    >
                      <option value="FORCE_REFUND_TO_USER">Hoàn 100% tiền về Người dùng</option>
                      <option value="FORCE_RELEASE_TO_EXPERT">Giải ngân 100% cho Chuyên gia</option>
                      <option value="PARTIAL_SPLIT">Chia tỷ lệ (PARTIAL_SPLIT)</option>
                      <option value="WAIVE_OVERTIME">Miễn phí quá giờ</option>
                      <option value="REJECT_DISPUTE">Từ chối khiếu nại</option>
                    </select>
                    {resolveAction === "PARTIAL_SPLIT" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <input
                          type="number"
                          value={splitRefundVnd}
                          onChange={(e) => setSplitRefundVnd(Number(e.target.value) || 0)}
                          placeholder="Hoàn khách (VNĐ)"
                          className="min-h-[40px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                        />
                        <input
                          type="number"
                          value={splitReleaseVnd}
                          onChange={(e) => setSplitReleaseVnd(Number(e.target.value) || 0)}
                          placeholder="Giải ngân chuyên gia (VNĐ)"
                          className="min-h-[40px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                        />
                      </div>
                    )}
                    <textarea
                      value={resolveReason}
                      onChange={(e) => setResolveReason(e.target.value)}
                      rows={2}
                      placeholder="Bắt buộc nhập lý do phán quyết (≥ 10 ký tự) để lưu Audit Log..."
                      className="w-full rounded-xl border border-border bg-surface p-3 text-xs text-ink"
                    />
                    <div className="flex justify-end gap-2">
                      <Button type="button" variant="ghost" onClick={() => setResolvingId(null)}>
                        Đóng
                      </Button>
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy}
                        onClick={() => void handleResolveDispute(d.id)}
                      >
                        Xác nhận phán quyết
                      </Button>
                    </div>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {/* Sub-tab 2: Overtime Invoices */}
      {subTab === "overtime" && (
        <div className="space-y-3">
          {invoices.length === 0 ? (
            <EmptyState
              title="Chưa có hóa đơn phí quá giờ"
              description="Khi phát sinh thời gian lố giờ được chuyên gia xác nhận thu phí, hóa đơn sẽ hiển thị tại đây."
            />
          ) : (
            invoices.map((inv) => (
              <Card key={inv.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-ink">
                    {inv.status} • {formatMoneyVnd(inv.final_amount_vnd)} ({inv.billable_minutes}p)
                  </p>
                  <p className="text-xs text-ink-muted">
                    Lịch #{inv.appointment_id.slice(0, 8)} • Mở khóa khẩn cấp:{" "}
                    {inv.booking_unlock_override ? "Có" : "Không"}
                  </p>
                </div>
                {inv.status === "UNPAID_OVERTIME" && (
                  <div className="flex flex-wrap gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleOverrideOvertime(inv.id, "UNLOCK_BOOKING")}
                      className="min-h-[36px] text-xs"
                    >
                      Mở khóa đặt lịch
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => void handleOverrideOvertime(inv.id, "MARK_PAID")}
                      className="min-h-[36px] text-xs"
                    >
                      Xác nhận đã thu
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void handleOverrideOvertime(inv.id, "WAIVE")}
                      className="min-h-[36px] text-xs"
                    >
                      Miễn nợ
                    </Button>
                  </div>
                )}
              </Card>
            ))
          )}
        </div>
      )}

      {/* Sub-tab 3: Wallets & Ledger */}
      {subTab === "wallets" && (
        <div className="space-y-5">
          <div className="space-y-3">
            <h3 className="text-sm font-bold text-ink">Ví chuyên gia đã xác minh</h3>
            {wallets.map((w) => (
              <Card key={w.professional_id} className="p-4 flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-ink">{w.title}</p>
                  <p className="text-xs text-ink-muted">
                    Khả dụng: <strong className="text-primary">{formatMoneyVnd(w.wallet_available_vnd)}</strong> •
                    Đang giữ Escrow: <strong>{formatMoneyVnd(w.wallet_held_vnd)}</strong>
                  </p>
                  {w.bank_account?.bank_account_number ? (
                    <p className="text-[11px] text-ink-muted">
                      TK nhận tiền: <strong className="text-ink">{w.bank_account.bank_name || "Ngân hàng"}</strong> •{" "}
                      <strong className="text-ink">{w.bank_account.bank_account_number}</strong> — {w.bank_account.bank_account_holder || "—"}
                    </p>
                  ) : (
                    <p className="text-[11px] text-amber-700 dark:text-amber-300">Chuyên gia chưa cấu hình STK/QR nhận giải ngân</p>
                  )}
                </div>
                <div className="flex items-center gap-3">
                  {w.bank_account?.bank_qr_url && (
                    <img
                      src={w.bank_account.bank_qr_url}
                      alt={`QR ${w.title}`}
                      className="w-12 h-12 rounded-lg border border-border object-contain bg-white p-0.5"
                    />
                  )}
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={busy || w.wallet_available_vnd <= 0}
                    onClick={() => void handlePayout(w.professional_id, w.wallet_available_vnd)}
                    className="min-h-[38px] text-xs"
                  >
                    Ghi nhận chi trả (Payout)
                  </Button>
                </div>
              </Card>
            ))}
          </div>

          <div className="space-y-2">
            <h3 className="text-sm font-bold text-ink">Sổ cái Escrow gần nhất ({transactions.length})</h3>
            {transactions.map((tx) => (
              <div
                key={tx.id}
                className="rounded-xl border border-border bg-surface px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0 break-all">
                  <span className="font-bold text-ink">{tx.tx_type}</span>
                  <span className="text-ink-muted ml-2">({tx.idempotency_key})</span>
                  {tx.note && <p className="text-ink-muted mt-0.5 break-words">{tx.note}</p>}
                </div>
                <div className="text-left sm:text-right shrink-0">
                  <p className="font-bold text-primary">{formatMoneyVnd(tx.amount_vnd)}</p>
                  <p className="text-ink-muted">{tx.created_at ? formatDateTimeVi(tx.created_at) : ""}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Sub-tab 4: Dynamic Billing Policies & Admin Escrow Bank/QR + SePay */}
      {subTab === "policies" && (
        <div className="space-y-5">
          {/* Admin Intermediate Escrow Bank Account & QR Card */}
          <Card className="p-6 space-y-4 border-primary/30 bg-primary/5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h3 className="text-base font-bold text-ink flex items-center gap-2">
                  <Landmark className="w-5 h-5 text-primary shrink-0" />
                  <span>Tài khoản &amp; Mã QR Kho giữ tiền trung gian Escrow (Admin) + SePay</span>
                </h3>
                <p className="text-xs text-ink-muted">
                  Mã QR và số tài khoản này sẽ hiển thị trên trang Thanh toán của người dùng khi đặt lịch chuyên gia có phí. Webhook SePay sẵn sàng tại <code className="px-1.5 py-0.5 rounded bg-surface border border-border">POST /api/v1/payments/sepay/webhook</code>.
                </p>
              </div>
              <label className="min-h-[38px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface text-primary border border-primary/40 hover:bg-primary hover:text-[var(--primary-foreground)] text-xs font-bold cursor-pointer transition-colors">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingEscrowQr ? "Đang tải QR..." : "Tải ảnh mã QR Admin"}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadEscrowQr}
                  disabled={uploadingEscrowQr}
                  className="sr-only"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 items-center">
              <div className="flex flex-col items-center justify-center rounded-2xl border border-border bg-surface p-3">
                {policyDraft.escrow_qr_url ? (
                  <img
                    src={policyDraft.escrow_qr_url}
                    alt="QR Kho Escrow Admin"
                    className="w-36 h-36 object-contain bg-white rounded-xl p-1"
                  />
                ) : (
                  <div className="w-36 h-36 rounded-xl border-2 border-dashed border-border flex flex-col items-center justify-center text-ink-muted text-center p-2">
                    <QrCode className="w-7 h-7 opacity-50 mb-1" />
                    <span className="text-[11px]">Đang dùng VietQR tự động theo STK</span>
                  </div>
                )}
              </div>
              <div className="md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <label className="space-y-1 block">
                  <span className="font-semibold text-ink">Tên ngân hàng kho Escrow</span>
                  <input
                    type="text"
                    value={String(policyDraft.escrow_bank_name ?? "")}
                    onChange={(e) => setPolicyDraft((p) => ({ ...p, escrow_bank_name: e.target.value }))}
                    placeholder="VD: MB Bank (Ngân hàng TMCP Quân Đội)"
                    className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-sm text-ink"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-ink">Mã BIN ngân hàng (VietQR)</span>
                  <input
                    type="text"
                    value={String(policyDraft.escrow_bank_bin ?? "")}
                    onChange={(e) => setPolicyDraft((p) => ({ ...p, escrow_bank_bin: e.target.value }))}
                    placeholder="VD: 970422 (MB), 970436 (VCB)"
                    className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-sm text-ink"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-ink">Số tài khoản giữ tiền trung gian</span>
                  <input
                    type="text"
                    value={String(policyDraft.escrow_bank_account_number ?? "")}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, escrow_bank_account_number: e.target.value }))
                    }
                    placeholder="VD: 0909888666888"
                    className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-sm text-ink"
                  />
                </label>
                <label className="space-y-1 block">
                  <span className="font-semibold text-ink">Chủ tài khoản kho Escrow</span>
                  <input
                    type="text"
                    value={String(policyDraft.escrow_bank_account_holder ?? "")}
                    onChange={(e) =>
                      setPolicyDraft((p) => ({ ...p, escrow_bank_account_holder: e.target.value.toUpperCase() }))
                    }
                    placeholder="VD: MIND TRACE AI ESCROW"
                    className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-sm text-ink uppercase"
                  />
                </label>
                <label className="sm:col-span-2 flex items-center gap-2.5 pt-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(policyDraft.sepay_enabled)}
                    onChange={(e) => setPolicyDraft((p) => ({ ...p, sepay_enabled: e.target.checked }))}
                    className="w-4 h-4 accent-primary"
                  />
                  <span className="font-semibold text-ink">
                    Bật chế độ sẵn sàng đối soát tự động qua SePay Webhook (tự khớp mã MT...)
                  </span>
                </label>
              </div>
            </div>
          </Card>

          <Card className="p-6">
          <form onSubmit={handleSavePolicy} className="space-y-4">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-primary" />
              <h3 className="text-base font-bold text-ink">Cấu hình Chính sách Vận hành Động</h3>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
              {(
                [
                  { k: "checkin_open_before_minutes", label: "Mở check-in trước giờ (phút)" },
                  { k: "checkin_grace_after_minutes", label: "Thời gian chờ No-show sau giờ (phút)" },
                  { k: "free_cancel_hours_before", label: "Hủy miễn phí hoàn 100% trước (giờ)" },
                  { k: "payment_hold_minutes", label: "Giữ slot chờ thanh toán (phút)" },
                  { k: "user_no_show_expert_share_pct", label: "% giải ngân chuyên gia khi User vắng" },
                  { k: "overtime_grace_minutes", label: "Ân hạn miễn phí quá giờ (phút)" },
                  { k: "overtime_block_minutes", label: "Block làm tròn quá giờ (phút)" },
                  { k: "chat_auto_pause_hours", label: "Tự động tạm dừng chat sau (giờ)" },
                  { k: "max_overtime_alert_minutes", label: "Cảnh báo phiên treo quá (phút)" },
                ] as const
              ).map((field) => (
                <label key={field.k} className="space-y-1 block">
                  <span className="font-semibold text-ink">{field.label}</span>
                  <input
                    type="number"
                    value={Number(policyDraft[field.k] ?? 0)}
                    onChange={(e) =>
                      setPolicyDraft((prev) => ({ ...prev, [field.k]: Number(e.target.value) || 0 }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
                  />
                </label>
              ))}
            </div>
            <input
              type="text"
              required
              minLength={10}
              value={policyReason}
              onChange={(e) => setPolicyReason(e.target.value)}
              placeholder="Bắt buộc nhập lý do thay đổi chính sách (≥ 10 ký tự) để lưu Audit Log..."
              className="w-full min-h-[42px] rounded-xl border border-border bg-surface-muted px-3 text-sm text-ink"
            />
            <div className="flex justify-end">
              <Button type="submit" variant="primary" disabled={busy} className="min-h-[44px]">
                Lưu Chính sách &amp; Kho Escrow (Ghi Audit Log)
              </Button>
            </div>
          </form>
        </Card>
        </div>
      )}
    </div>
  );
}
