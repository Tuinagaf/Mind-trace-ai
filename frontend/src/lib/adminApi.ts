import { apiClient } from "@/lib/apiClient";

export interface SuppressedCount {
  count: number | null;
  suppressed: boolean;
}

export interface AdminQualityMetrics {
  experts_approved: number;
  experts_rejected: number;
  experts_reviewed_total: number;
  expert_approval_rate: number | null;
  expert_rejection_rate: number | null;
  appeals_decided_total: number;
  avg_appeal_resolution_hours: number | null;
  reports_total: number;
  reports_resolved_total: number;
  reports_resolved_within_24h: number;
  reports_resolved_within_24h_rate: number | null;
  appointments_completed: number;
  appointments_cancelled: number;
  appointment_completion_rate: number | null;
}

export interface AdminStatsResponse {
  total_users: number;
  active_users_30d: number;
  checkins_30d: number;
  community_posts: number;
  open_reports: number;
  professionals_by_status: Record<string, SuppressedCount>;
  reports_by_reason: Record<string, SuppressedCount>;
  quality_metrics?: AdminQualityMetrics;
}

export type TrafficGranularity = "day" | "week" | "month";

export interface TrafficPoint {
  period_start: string;
  active_users: number;
  app_opens: number;
  consented_n: number;
}

export interface RetentionCohort {
  cohort_day: string;
  cohort_size: number | null;
  suppressed: boolean;
  d1_rate: number | null;
  d7_rate: number | null;
  d30_rate: number | null;
}

export interface RetentionStatsResponse {
  consented_n: number;
  overall: {
    total_users: number;
    consented_n: number;
    d1_rate: number;
    d7_rate: number;
    d30_rate: number;
  };
  cohorts: RetentionCohort[];
}

export type AppealStatus = "open" | "upheld" | "overturned";

export type AdminExpertStatus = "pending" | "approved" | "rejected" | "cancelled";

export interface AdminExpertApplicationItem {
  expert_id: string;
  verification_status: AdminExpertStatus | string;
  submitted_at: string | null;
  created_at: string | null;
  specialization_text: string | null;
  education: string | null;
  experience_years: number | null;
  workplace: string | null;
  degree_name?: string | null;
  degree_institution?: string | null;
  degree_year?: number | null;
  has_degree_evidence?: boolean;
  has_evidence: boolean;
}

export interface AdminExpertCredentials {
  expert_id: string;
  applicant_name: string;
  title: string | null;
  education: string | null;
  specialization_text: string | null;
  experience_years: number | null;
  workplace: string | null;
  introduction: string | null;
  degree_name: string | null;
  degree_institution: string | null;
  degree_year: number | null;
  degree_number: string | null;
  degree_evidence_url: string | null;
  verification_status: string | null;
  license_number: string | null;
  issuing_authority: string | null;
  has_evidence: boolean;
  evidence_mime: string | null;
  submitted_at: string | null;
}

export interface AdminAppealItem {
  expert_id: string;
  appeal_status: AppealStatus | string;
  appeal_deadline: string | null;
  appeal_text: string | null;
  submitted_at: string | null;
}

export interface AdminReportItem {
  id: string;
  post_id: string;
  reason_code: string;
  status: string;
  created_at: string | null;
}

export const ADMIN_PAGE_SIZE = 10;
export const ADMIN_EXPERTS_PAGE_SIZE = 20;
export const ADMIN_APPEALS_PAGE_SIZE = 20;
export const MAX_TRAFFIC_DAYS = 366;
export const MAX_REVIEW_REASON_LENGTH = 1000;

function unwrapData<T>(value: T | { data: T }): T {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: T }).data;
  }
  return value as T;
}

export function formatPercent(rate: number | null | undefined): string {
  if (rate === null || rate === undefined || Number.isNaN(rate)) return "";
  return `${Math.round(rate * 1000) / 10}%`;
}

export function validateTrafficDateRange(fromStr: string, toStr: string): boolean {
  if (!fromStr || !toStr) return true;
  const fromMs = Date.parse(`${fromStr}T00:00:00Z`);
  const toMs = Date.parse(`${toStr}T00:00:00Z`);
  if (Number.isNaN(fromMs) || Number.isNaN(toMs)) return false;
  if (fromMs > toMs) return false;
  const spanDays = Math.floor((toMs - fromMs) / (24 * 60 * 60 * 1000)) + 1;
  return spanDays <= MAX_TRAFFIC_DAYS;
}

export async function getAdminStats(): Promise<AdminStatsResponse> {
  const res = await apiClient.get<AdminStatsResponse | { data: AdminStatsResponse }>(
    "/api/v1/admin/stats"
  );
  return unwrapData(res);
}

export async function getAdminQualityStats(): Promise<AdminQualityMetrics> {
  const res = await apiClient.get<AdminQualityMetrics | { data: AdminQualityMetrics }>(
    "/api/v1/admin/stats/quality"
  );
  return unwrapData(res);
}

export async function getAdminTraffic(params: {
  from?: string;
  to?: string;
  granularity: TrafficGranularity;
}): Promise<TrafficPoint[]> {
  const qs = new URLSearchParams({ granularity: params.granularity });
  if (params.from) qs.set("from", params.from);
  if (params.to) qs.set("to", params.to);
  const res = await apiClient.get<TrafficPoint[] | { data: TrafficPoint[] }>(
    `/api/v1/admin/stats/traffic?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function getAdminRetention(): Promise<RetentionStatsResponse> {
  const res = await apiClient.get<RetentionStatsResponse | { data: RetentionStatsResponse }>(
    "/api/v1/admin/stats/retention"
  );
  return unwrapData(res);
}

export async function listAdminAppeals(
  status?: AppealStatus | "",
  offset = 0,
  limit = ADMIN_APPEALS_PAGE_SIZE
): Promise<AdminAppealItem[]> {
  const qs = new URLSearchParams();
  if (status) qs.set("status", status);
  qs.set("limit", String(limit));
  qs.set("offset", String(offset));
  const res = await apiClient.get<AdminAppealItem[] | { data: AdminAppealItem[] }>(
    `/api/v1/admin/appeals?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function decideExpertAppeal(
  expertId: string,
  decision: "upheld" | "overturned"
): Promise<{ expert_id: string; status: string; appeal_status: string }> {
  const res = await apiClient.post<
    | { expert_id: string; status: string; appeal_status: string }
    | { data: { expert_id: string; status: string; appeal_status: string } }
  >(`/api/v1/admin/experts/${expertId}/appeal-decision`, { decision });
  return unwrapData(res);
}

export async function listAdminExperts(
  status: AdminExpertStatus = "pending",
  offset = 0,
  limit = ADMIN_EXPERTS_PAGE_SIZE
): Promise<AdminExpertApplicationItem[]> {
  const qs = new URLSearchParams({
    status,
    limit: String(limit),
    offset: String(offset),
  });
  const res = await apiClient.get<
    AdminExpertApplicationItem[] | { data: AdminExpertApplicationItem[] }
  >(`/api/v1/admin/experts?${qs.toString()}`);
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function reviewExpert(
  expertId: string,
  payload: { decision: "approved" | "rejected"; reason?: string }
): Promise<{ expert_id: string; status: string; reviewed_at: string | null }> {
  const res = await apiClient.post<
    | { expert_id: string; status: string; reviewed_at: string | null }
    | { data: { expert_id: string; status: string; reviewed_at: string | null } }
  >(`/api/v1/admin/experts/${expertId}/review`, payload);
  return unwrapData(res);
}

export async function getExpertEvidenceBlob(expertId: string): Promise<Blob> {
  return apiClient.getBlob(`/api/v1/admin/experts/${expertId}/evidence`);
}

export async function getAdminExpertCredentials(expertId: string): Promise<AdminExpertCredentials> {
  const res = await apiClient.get<AdminExpertCredentials | { data: AdminExpertCredentials }>(
    `/api/v1/admin/experts/${encodeURIComponent(expertId)}/credentials`
  );
  return unwrapData(res);
}

export async function listAdminReports(
  offset = 0,
  limit = ADMIN_PAGE_SIZE
): Promise<AdminReportItem[]> {
  const qs = new URLSearchParams({
    limit: String(limit),
    offset: String(offset),
  });
  const res = await apiClient.get<AdminReportItem[] | { data: AdminReportItem[] }>(
    `/api/v1/admin/reports?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function resolveAdminReport(
  reportId: string,
  action: "hide_post" | "dismiss"
): Promise<{ id: string; status: string; action: string }> {
  const res = await apiClient.post<
    | { id: string; status: string; action: string }
    | { data: { id: string; status: string; action: string } }
  >(`/api/v1/admin/reports/${reportId}/resolve`, { action });
  return unwrapData(res);
}

export interface ProProfileFieldsSnapshot {
  title?: string;
  bio?: string;
  introduction?: string;
  hourly_rate?: string;
  specializations?: string[];
  specialization_text?: string;
  education?: string;
  experience_years?: number;
  workplace?: string;
  languages?: string;
  approach?: string;
  target_clients?: string;
  degree_name?: string;
  degree_institution?: string;
  degree_year?: number | null;
  degree_number?: string;
  degree_evidence_url?: string;
}

export interface AdminProProfileChangeItem {
  id: string;
  professional_id: string;
  expert_name: string;
  expert_title: string;
  status: "pending" | "approved" | "rejected" | string;
  previous_data: ProProfileFieldsSnapshot;
  proposed_data: ProProfileFieldsSnapshot;
  changed_fields: string[];
  admin_note: string | null;
  reviewed_at: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export async function listAdminProProfileChanges(
  status: "pending" | "approved" | "rejected" | "all" = "pending"
): Promise<AdminProProfileChangeItem[]> {
  const qs = new URLSearchParams({ status, limit: "50", offset: "0" });
  const res = await apiClient.get<
    AdminProProfileChangeItem[] | { data: AdminProProfileChangeItem[] }
  >(`/api/v1/admin/experts/profile-changes?${qs.toString()}`);
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function reviewAdminProProfileChange(
  requestId: string,
  payload: { decision: "approved" | "rejected"; note?: string }
): Promise<{ id: string; professional_id: string; status: string; admin_note: string | null }> {
  const res = await apiClient.post<
    | { id: string; professional_id: string; status: string; admin_note: string | null }
    | { data: { id: string; professional_id: string; status: string; admin_note: string | null } }
  >(`/api/v1/admin/experts/profile-changes/${encodeURIComponent(requestId)}/review`, payload);
  return unwrapData(res);
}
