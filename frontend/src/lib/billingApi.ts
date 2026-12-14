import { apiClient } from "@/lib/apiClient";

export type SessionType = "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID";
export type PaymentStatus =
  | "NOT_REQUIRED"
  | "PENDING_PAYMENT"
  | "HELD_IN_ESCROW"
  | "RELEASED_TO_EXPERT"
  | "REFUNDED_TO_USER"
  | "DISPUTED";

export interface EscrowTransactionItem {
  id: string;
  appointment_id: string | null;
  user_id: string | null;
  professional_id: string | null;
  tx_type: string;
  amount_vnd: number;
  payment_method: string | null;
  idempotency_key: string;
  note: string | null;
  created_at: string | null;
}

export type PaymentMethod =
  | "BANK_QR_ADMIN"
  | "SEPAY_BANK_QR"
  | "VIETQR_DEMO"
  | "DEMO_WALLET"
  | "CARD_DEMO";

export interface BankAccountInfo {
  bank_name: string | null;
  bank_bin: string | null;
  bank_account_number: string | null;
  bank_account_holder: string | null;
  bank_qr_url: string | null;
}

export interface EscrowBankInfo {
  bank_name: string;
  bank_bin: string;
  account_number: string;
  account_holder: string;
  qr_url: string;
  custom_qr_url?: string | null;
  vietqr_fallback_url?: string | null;
  transfer_content: string;
  amount_vnd: number;
  sepay_enabled: boolean;
}

export interface OvertimeInvoiceItem {
  id: string;
  appointment_id: string;
  user_id: string;
  professional_id: string;
  overtime_seconds: number;
  billable_minutes: number;
  suggested_amount_vnd: number;
  final_amount_vnd: number;
  status: "UNPAID_OVERTIME" | "PAID" | "WAIVED" | "DISPUTED_OVERTIME" | string;
  booking_unlock_override: boolean;
  payment_reference_code?: string | null;
  due_at: string | null;
  paid_at: string | null;
  admin_note: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface BookingDisputeItem {
  id: string;
  appointment_id: string;
  overtime_invoice_id: string | null;
  opened_by_user_id: string;
  opened_by_role: string;
  dispute_type: string;
  reason: string;
  evidence_urls: string[];
  status: "OPEN" | "UNDER_REVIEW" | "RESOLVED" | "REJECTED" | string;
  resolution_action: string | null;
  refund_amount_vnd: number;
  release_amount_vnd: number;
  resolved_by_admin_id: string | null;
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string | null;
  appointment_status?: string;
  payment_status?: string;
  price_vnd?: number;
  scheduled_at?: string | null;
  user_bank_account?: BankAccountInfo | null;
  expert_bank_account?: BankAccountInfo | null;
}

export interface BillingPolicy {
  id: string;
  checkin_open_before_minutes: number;
  checkin_grace_after_minutes: number;
  free_cancel_hours_before: number;
  payment_hold_minutes: number;
  user_no_show_expert_share_pct: number;
  platform_fee_pct: number;
  overtime_grace_minutes: number;
  overtime_block_minutes: number;
  chat_auto_pause_hours: number;
  max_overtime_alert_minutes: number;
  escrow_bank_name?: string | null;
  escrow_bank_bin?: string | null;
  escrow_bank_account_number?: string | null;
  escrow_bank_account_holder?: string | null;
  escrow_qr_url?: string | null;
  sepay_enabled?: boolean;
  updated_by_admin_id: string | null;
  updated_at: string | null;
}

export interface UserBillingStatus {
  has_overdue_overtime: boolean;
  total_overdue_vnd: number;
  unpaid_invoices: OvertimeInvoiceItem[];
  blocking_invoices: OvertimeInvoiceItem[];
  pending_payment_count: number;
  pending_payment_appointment_ids: string[];
  recent_transactions: EscrowTransactionItem[];
  escrow_bank?: EscrowBankInfo | null;
}

export interface AppointmentEscrowDetail {
  appointment_id: string;
  professional_id: string;
  professional_title: string;
  user_id: string;
  viewer_role: "user" | "professional" | "admin";
  session_type: SessionType | string;
  format: string;
  location_text?: string | null;
  status: string;
  scheduled_at: string | null;
  scheduled_end_at: string | null;
  duration_minutes_total: number;
  price_vnd: number;
  payment_status: PaymentStatus | string;
  payment_reference_code?: string | null;
  escrow_bank?: EscrowBankInfo | null;
  payment_expires_at: string | null;
  user_checked_in_at: string | null;
  expert_checked_in_at: string | null;
  both_checked_in: boolean;
  no_show_outcome: string | null;
  escrow_settled_at: string | null;
  checkin_window: {
    opens_at: string | null;
    closes_at: string | null;
    can_checkin_now: boolean;
    already_checked_in: boolean;
  };
  free_cancel_deadline: string | null;
  policy: BillingPolicy;
  transactions: EscrowTransactionItem[];
  disputes: BookingDisputeItem[];
  overtime_invoice: OvertimeInvoiceItem | null;
}

export interface ProfessionalWalletData {
  professional_id: string;
  wallet_available_vnd: number;
  wallet_held_vnd: number;
  hourly_rate_vnd: number;
  transactions: EscrowTransactionItem[];
}

export interface AdminBillingOverview {
  totals: {
    held_in_escrow_vnd: number;
    released_to_experts_vnd: number;
    refunded_to_users_vnd: number;
    expert_payouts_vnd: number;
    overtime_paid_vnd: number;
    unpaid_overtime_vnd: number;
    wallet_available_sum_vnd: number;
    wallet_held_sum_vnd: number;
  };
  reconciliation: {
    is_balanced: boolean;
    discrepancy_vnd: number;
  };
  open_disputes_count: number;
  risk_alerts: Array<{
    type: string;
    professional_id: string;
    professional_title: string;
    count_30d: number;
    message_vi: string;
  }>;
  policy: BillingPolicy;
}

export const SESSION_TYPE_LABELS_VI: Record<string, string> = {
  CHAT_FREE: "Hỗ trợ nhắn tin (Miễn phí 0đ)",
  CALL_PAID: "Gọi điện tham vấn (Có phí)",
  OFFLINE_PAID: "Tham vấn 1-1 (Có phí)",
};

export function getSessionTypeLabelVi(sessionType?: string | null, format?: string | null): string {
  if (sessionType === "CHAT_FREE") return SESSION_TYPE_LABELS_VI.CHAT_FREE;
  if (sessionType === "CALL_PAID") return SESSION_TYPE_LABELS_VI.CALL_PAID;
  if (format === "offline") return "Tham vấn trực tiếp Offline (Có phí)";
  if (format === "online") return "Tham vấn trực tuyến Online (Có phí)";
  return SESSION_TYPE_LABELS_VI[sessionType || "OFFLINE_PAID"] || sessionType || "Tham vấn 1-1";
}

export function getFormatMetaVi(format?: string | null): {
  isOffline: boolean;
  shortLabel: string;
  fullLabel: string;
  hint: string;
} {
  const isOffline = (format || "").toLowerCase() === "offline";
  if (isOffline) {
    return {
      isOffline: true,
      shortLabel: "Offline • Trực tiếp",
      fullLabel: "Tham vấn Trực tiếp (Offline)",
      hint: "Gặp mặt trực tiếp tại phòng khám / địa điểm chuyên gia xác nhận.",
    };
  }
  return {
    isOffline: false,
    shortLabel: "Online • Trực tuyến",
    fullLabel: "Tham vấn Trực tuyến (Online)",
    hint: "Diễn ra trực tuyến qua phòng nhắn tin 1-1 / liên kết trực tuyến trên Mind Trace.",
  };
}

export const PAYMENT_STATUS_LABELS_VI: Record<string, string> = {
  NOT_REQUIRED: "Miễn phí (0đ)",
  PENDING_PAYMENT: "Chờ thanh toán",
  HELD_IN_ESCROW: "Đang tạm giữ an toàn (Escrow)",
  RELEASED_TO_EXPERT: "Đã giải ngân cho chuyên gia",
  REFUNDED_TO_USER: "Đã hoàn tiền cho người dùng",
  DISPUTED: "Đang tạm đóng băng (Tranh chấp)",
};

export function formatMoneyVnd(amount?: number | null): string {
  return `${Math.round(Number(amount || 0)).toLocaleString("vi-VN")} VNĐ`;
}

// --- User / Expert Escrow APIs ---
export async function getMyBillingStatus(): Promise<UserBillingStatus> {
  return apiClient.get<UserBillingStatus>("/appointments/billing/status");
}

export async function getAppointmentEscrow(appointmentId: string): Promise<AppointmentEscrowDetail> {
  return apiClient.get<AppointmentEscrowDetail>(
    `/appointments/${encodeURIComponent(appointmentId)}/escrow`
  );
}

export async function payAppointmentEscrow(
  appointmentId: string,
  paymentMethod: PaymentMethod = "BANK_QR_ADMIN"
): Promise<AppointmentEscrowDetail> {
  return apiClient.post<AppointmentEscrowDetail>(
    `/appointments/${encodeURIComponent(appointmentId)}/pay`,
    { payment_method: paymentMethod }
  );
}

export async function checkInAppointment(appointmentId: string): Promise<AppointmentEscrowDetail> {
  return apiClient.post<AppointmentEscrowDetail>(
    `/appointments/${encodeURIComponent(appointmentId)}/check-in`,
    {}
  );
}

export async function openAppointmentDispute(
  appointmentId: string,
  payload: {
    dispute_type: string;
    reason: string;
    evidence_urls?: string[];
    overtime_invoice_id?: string;
  }
): Promise<BookingDisputeItem> {
  return apiClient.post<BookingDisputeItem>(
    `/appointments/${encodeURIComponent(appointmentId)}/disputes`,
    payload
  );
}

export async function payOvertimeInvoice(
  invoiceId: string,
  paymentMethod: PaymentMethod = "BANK_QR_ADMIN"
): Promise<OvertimeInvoiceItem> {
  return apiClient.post<OvertimeInvoiceItem>(
    `/appointments/overtime/${encodeURIComponent(invoiceId)}/pay`,
    { payment_method: paymentMethod }
  );
}

// --- User / Expert Bank & QR Settings ---
export async function getMyRefundBankAccount(): Promise<BankAccountInfo> {
  return apiClient.get<BankAccountInfo>("/me/bank-account");
}

export async function updateMyRefundBankAccount(
  payload: Partial<BankAccountInfo>
): Promise<BankAccountInfo> {
  return apiClient.put<BankAccountInfo>("/me/bank-account", payload);
}

export async function uploadMyRefundBankQr(file: File): Promise<{ bank_qr_url: string }> {
  const fd = new FormData();
  fd.append("file", file);
  return apiClient.post<{ bank_qr_url: string }>("/me/bank-qr", fd);
}

export async function getMyProBankAccount(): Promise<BankAccountInfo> {
  return apiClient.get<BankAccountInfo>("/professionals/me/bank-account");
}

export async function updateMyProBankAccount(
  payload: Partial<BankAccountInfo>
): Promise<BankAccountInfo> {
  return apiClient.put<BankAccountInfo>("/professionals/me/bank-account", payload);
}

export async function uploadMyProBankQr(file: File): Promise<{ bank_qr_url: string }> {
  const fd = new FormData();
  fd.append("file", file);
  return apiClient.post<{ bank_qr_url: string }>("/professionals/me/bank-qr", fd);
}

export async function uploadAdminEscrowQr(
  file: File
): Promise<{ escrow_qr_url: string; policy: BillingPolicy }> {
  const fd = new FormData();
  fd.append("file", file);
  return apiClient.post<{ escrow_qr_url: string; policy: BillingPolicy }>(
    "/admin/billing/escrow-qr",
    fd
  );
}

export async function getAdminSepayStatus(): Promise<{
  webhook_endpoint: string;
  api_key_configured: boolean;
  sepay_enabled: boolean;
  escrow_bank: EscrowBankInfo;
}> {
  return apiClient.get("/payments/sepay/status");
}

export async function getMyProfessionalWallet(): Promise<ProfessionalWalletData> {
  return apiClient.get<ProfessionalWalletData>("/professionals/me/wallet");
}

// --- Ops Admin Billing & Dispute APIs ---
export async function getAdminBillingOverview(): Promise<AdminBillingOverview> {
  return apiClient.get<AdminBillingOverview>("/admin/billing/overview");
}

export async function listAdminEscrowTransactions(params?: {
  tx_type?: string;
  limit?: number;
}): Promise<EscrowTransactionItem[]> {
  const qs = new URLSearchParams();
  if (params?.tx_type && params.tx_type !== "all") qs.set("tx_type", params.tx_type);
  if (params?.limit) qs.set("limit", String(params.limit));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  return apiClient.get<EscrowTransactionItem[]>(`/admin/billing/transactions${suffix}`);
}

export async function listAdminProfessionalWallets(): Promise<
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
> {
  return apiClient.get("/admin/billing/wallets");
}

export async function recordAdminExpertPayout(
  professionalId: string,
  payload: { amount_vnd: number; reason: string; idempotency_key?: string }
): Promise<{
  transaction: EscrowTransactionItem;
  wallet_available_vnd: number;
  wallet_held_vnd: number;
}> {
  return apiClient.post(
    `/admin/billing/wallets/${encodeURIComponent(professionalId)}/payout`,
    payload
  );
}

export async function listAdminDisputes(status = "all"): Promise<BookingDisputeItem[]> {
  return apiClient.get<BookingDisputeItem[]>(
    `/admin/disputes?status=${encodeURIComponent(status)}`
  );
}

export async function resolveAdminDispute(
  disputeId: string,
  payload: {
    resolution_action: string;
    reason: string;
    refund_amount_vnd?: number;
    release_amount_vnd?: number;
    adjusted_overtime_vnd?: number;
  }
): Promise<BookingDisputeItem> {
  return apiClient.post<BookingDisputeItem>(
    `/admin/disputes/${encodeURIComponent(disputeId)}/resolve`,
    payload
  );
}

export async function listAdminOvertimeInvoices(status = "all"): Promise<OvertimeInvoiceItem[]> {
  return apiClient.get<OvertimeInvoiceItem[]>(
    `/admin/overtime-invoices?status=${encodeURIComponent(status)}`
  );
}

export async function overrideAdminOvertimeInvoice(
  invoiceId: string,
  payload: {
    action: "WAIVE" | "ADJUST" | "MARK_PAID" | "UNLOCK_BOOKING";
    reason: string;
    final_amount_vnd?: number;
  }
): Promise<OvertimeInvoiceItem> {
  return apiClient.post<OvertimeInvoiceItem>(
    `/admin/overtime-invoices/${encodeURIComponent(invoiceId)}/override`,
    payload
  );
}

export async function updateAdminBillingPolicies(
  payload: Partial<BillingPolicy> & { reason: string }
): Promise<BillingPolicy> {
  return apiClient.put<BillingPolicy>("/admin/billing/policies", payload);
}

export async function settleDueEscrowByAdmin(): Promise<Record<string, number>> {
  return apiClient.post<Record<string, number>>("/admin/billing/settle-due", {});
}

// --- PR 2: Session Timer, Heartbeat, Overtime Decision & Ops Admin Live Monitor ---
export interface OvertimeQuote {
  overtime_seconds: number;
  grace_minutes: number;
  block_minutes: number;
  billable_blocks: number;
  billable_minutes: number;
  hourly_rate_vnd: number;
  suggested_amount_vnd: number;
}

export interface SessionTimerSnapshot {
  appointment_id: string;
  session_type: SessionType | string;
  format: string;
  delivery_mode?: "offline" | "online" | string;
  timing_mode?: "in_person_manual" | "realtime_online" | string;
  location_text?: string | null;
  status: string;
  viewer_role?: "user" | "professional";
  server_now_utc: string;
  scheduled_at: string | null;
  scheduled_end_at: string | null;
  planned_end_at: string | null;
  start_window_opens_at?: string | null;
  start_window_closes_at?: string | null;
  can_start_now?: boolean;
  can_finish_chat_now?: boolean;
  start_block_code?: "TOO_EARLY" | "WINDOW_EXPIRED" | "NO_SHOW" | "ENDED" | "PENDING_PAYMENT" | "DISPUTED" | string | null;
  start_blocked_reason?: string | null;
  no_show_outcome?: string | null;
  duration_minutes: number;
  duration_seconds: number;
  user_joined_session_at: string | null;
  expert_joined_session_at: string | null;
  both_joined: boolean;
  session_started_at: string | null;
  session_ended_at: string | null;
  is_started: boolean;
  is_ended: boolean;
  ended_early?: boolean;
  elapsed_seconds: number;
  remaining_seconds: number;
  is_time_up: boolean;
  overtime_seconds: number;
  overtime_status:
    | "NONE"
    | "PENDING_EXPERT_DECISION"
    | "BILLED_UNPAID"
    | "BILLED_PAID"
    | "COMPLETED_NO_OVERTIME"
    | string;
  last_heartbeat_at: string | null;
  connection_state: "IDLE" | "WAITING_PEER" | "ACTIVE" | "RECONNECTING" | "EXPIRED" | "ENDED" | string;
  time_up_notified_at: string | null;
  overtime_quote: OvertimeQuote;
  overtime_invoice: OvertimeInvoiceItem | null;
  idempotent_replay?: boolean;
}

export interface AdminLiveSessionRow extends SessionTimerSnapshot {
  client_name: string;
  professional_name: string;
  session_label: string;
  is_overtime_alert: boolean;
}

export interface AdminConsultationThreadRow {
  id: string;
  user_id: string;
  professional_id: string;
  client_name: string;
  professional_name: string;
  thread_label: string;
  status: "ACTIVE" | "PAUSED_BETWEEN_SESSIONS" | string;
  active_appointment_id: string | null;
  paused_at: string | null;
  paused_by_role: string | null;
  auto_pause_at: string | null;
  last_message_at: string | null;
  overdue_autopause: boolean;
}

export interface AdminLiveSessionsData {
  server_now_utc: string;
  max_overtime_alert_minutes: number;
  live_sessions: AdminLiveSessionRow[];
  stuck_alerts_count: number;
  consultation_threads: AdminConsultationThreadRow[];
}

export function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

export async function getAppointmentSession(appointmentId: string): Promise<SessionTimerSnapshot> {
  return apiClient.get<SessionTimerSnapshot>(
    `/appointments/${encodeURIComponent(appointmentId)}/session`
  );
}

export async function startAppointmentSession(
  appointmentId: string
): Promise<SessionTimerSnapshot> {
  return apiClient.post<SessionTimerSnapshot>(
    `/appointments/${encodeURIComponent(appointmentId)}/session/start`,
    {}
  );
}

export async function sendSessionHeartbeat(
  appointmentId: string
): Promise<SessionTimerSnapshot> {
  return apiClient.post<SessionTimerSnapshot>(
    `/appointments/${encodeURIComponent(appointmentId)}/session/heartbeat`,
    {}
  );
}

export async function endAppointmentSession(
  appointmentId: string
): Promise<SessionTimerSnapshot> {
  return apiClient.post<SessionTimerSnapshot>(
    `/appointments/${encodeURIComponent(appointmentId)}/session/end`,
    {}
  );
}

export async function decideAppointmentOvertime(
  appointmentId: string,
  payload: { action: "CHARGE" | "WAIVE"; final_amount_vnd?: number }
): Promise<SessionTimerSnapshot> {
  return apiClient.post<SessionTimerSnapshot>(
    `/appointments/${encodeURIComponent(appointmentId)}/overtime/decide`,
    payload
  );
}

export async function getAdminLiveSessions(): Promise<AdminLiveSessionsData> {
  return apiClient.get<AdminLiveSessionsData>("/admin/sessions/live");
}

export async function adminForceEndSession(
  appointmentId: string,
  reason: string
): Promise<SessionTimerSnapshot> {
  return apiClient.post<SessionTimerSnapshot>(
    `/admin/sessions/${encodeURIComponent(appointmentId)}/force-end`,
    { reason }
  );
}

export async function adminUpdateThreadStatus(
  threadId: string,
  payload: { action: "PAUSE" | "REOPEN"; reason: string }
): Promise<{
  id: string;
  status: string;
  paused_at: string | null;
  paused_by_role: string | null;
  auto_pause_at: string | null;
}> {
  return apiClient.post(`/admin/threads/${encodeURIComponent(threadId)}/status`, payload);
}

export interface SessionOverviewItem {
  appointment_id: string;
  professional_id: string;
  professional_title: string;
  peer_name: string;
  session_type: SessionType | string;
  format: string;
  delivery_mode: "offline" | "online" | string;
  timing_mode: "in_person_manual" | "realtime_online" | string;
  location_text: string | null;
  status: string;
  payment_status: string;
  price_vnd: number;
  scheduled_at: string | null;
  scheduled_end_at: string | null;
  duration_minutes_total: number;
  actual_duration_minutes: number;
  elapsed_seconds: number;
  remaining_seconds: number;
  overtime_seconds: number;
  overtime_status: string;
  overtime_invoice: OvertimeInvoiceItem | null;
  user_checked_in_at: string | null;
  expert_checked_in_at: string | null;
  session_started_at: string | null;
  session_ended_at: string | null;
  can_start_now: boolean;
  start_window_opens_at: string | null;
  start_blocked_reason: string | null;
  ended_early: boolean;
  connection_state: string;
  has_open_dispute: boolean;
  disputes_count: number;
  notes: string | null;
  summary_shareable: string | null;
  follow_up_plan: string | null;
  my_review: {
    rating: number;
    comment: string | null;
    moderation_status: string;
  } | null;
}

export interface SessionsOverviewData {
  scope: "user" | "professional" | string;
  has_professional_profile: boolean;
  kpis: {
    total_sessions: number;
    completed_sessions: number;
    active_sessions: number;
    upcoming_sessions: number;
    early_ended_sessions: number;
    overtime_sessions: number;
    offline_sessions: number;
    online_sessions: number;
    total_actual_minutes: number;
    total_booked_minutes: number;
    total_amount_vnd: number;
    wallet_held_vnd: number;
    wallet_available_vnd: number;
  };
  items: SessionOverviewItem[];
}

export async function getSessionsOverview(
  scope: "auto" | "user" | "professional" = "auto",
  limit = 50
): Promise<SessionsOverviewData> {
  return apiClient.get<SessionsOverviewData>(
    `/appointments/sessions-overview?scope=${encodeURIComponent(scope)}&limit=${limit}`
  );
}

export async function updateAppointmentLocation(
  appointmentId: string,
  locationText: string
): Promise<{ appointment_id: string; location_text: string }> {
  return apiClient.patch(`/appointments/${encodeURIComponent(appointmentId)}/location`, {
    location_text: locationText,
  });
}
