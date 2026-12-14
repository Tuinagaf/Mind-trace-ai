import { apiClient, ApiError } from "@/lib/apiClient";

export type AppointmentFormat = "online" | "offline";
export type AppointmentStatus = "requested" | "accepted" | "declined" | "completed" | "cancelled";

export interface ExpertSlotItem {
  id: string;
  professional_id: string;
  starts_at: string;
  duration_minutes: number;
  session_type?: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID" | string;
  price_override_vnd?: number | null;
  price_vnd?: number;
  status: string;
}

export interface ExpertReviewItem {
  id: string;
  appointment_id: string;
  professional_id: string;
  rating: number;
  comment: string;
  is_anonymous: boolean;
  is_verified_session: boolean;
  moderation_status: "published" | "flagged" | "hidden" | string;
  flag_reason?: string | null;
  reviewer_display: string;
  created_at: string | null;
  updated_at: string | null;
}

export interface ExpertReviewsResponse {
  professional_id: string;
  average_rating: number;
  reviews_count: number;
  bayesian_rating: number;
  rating_breakdown: Record<string, number>;
  items: ExpertReviewItem[];
}

export interface ExpertDirectoryItem {
  id: string;
  display_name?: string;
  avatar_url?: string | null;
  title: string;
  bio: string;
  hourly_rate: string;
  hourly_rate_vnd: number;
  specializations: string[];
  experience_years: number;
  rating?: number;
  reviews_count?: number;
  bayesian_rating?: number;
  formats: AppointmentFormat[];
  open_slots: ExpertSlotItem[];
}

export interface ExpertKnowledgePostItem {
  id: string;
  title: string;
  excerpt: string;
  likes_count: number;
  comments_count: number;
  created_at: string | null;
}

export interface ExpertDetailProfile {
  id: string;
  user_id?: string;
  display_name: string;
  avatar_url: string | null;
  title: string;
  bio: string;
  introduction: string | null;
  hourly_rate: string;
  hourly_rate_vnd: number;
  specializations: string[];
  specialization_text: string | null;
  education: string | null;
  experience_years: number;
  workplace: string | null;
  languages?: string | null;
  approach?: string | null;
  target_clients?: string | null;
  issuing_authority: string | null;
  verified_at: string | null;
  is_verified: boolean;
  completed_sessions_count: number;
  rating?: number;
  reviews_count?: number;
  bayesian_rating?: number;
  rating_breakdown?: Record<string, number>;
  reviews?: ExpertReviewItem[];
  formats: AppointmentFormat[];
  open_slots: ExpertSlotItem[];
  knowledge_posts?: ExpertKnowledgePostItem[];
}

export interface UserAppointmentItem {
  id: string;
  professional_id: string;
  professional_title: string;
  slot_id: string | null;
  scheduled_at: string | null;
  scheduled_end_at?: string | null;
  duration_minutes_total?: number;
  scheduled_time: string;
  format: string;
  session_type?: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID" | string;
  status: AppointmentStatus | string;
  notes: string | null;
  price_total: string | null;
  price_vnd?: number;
  payment_status?: string;
  payment_expires_at?: string | null;
  user_checked_in_at?: string | null;
  expert_checked_in_at?: string | null;
  no_show_outcome?: string | null;
  escrow_settled_at?: string | null;
  location_text: string | null;
  decline_reason: string | null;
  cancellation_reason?: string | null;
  cancelled_by_role?: string | null;
  cancel_reason_ai_score?: number | null;
  cancel_reason_ai_flag?: string | null;
  cancel_reason_ai_note?: string | null;
  proposed_alt_time: string | null;
  agreed_share: boolean;
  confirmed_at: string | null;
  summary_shareable?: string | null;
  follow_up_plan?: string | null;
  can_review?: boolean;
  my_review?: ExpertReviewItem | null;
  created_at: string | null;
}

export interface UserAppointmentSummary {
  appointment_id: string;
  status: string;
  summary_shareable: string | null;
  follow_up_plan: string | null;
  updated_at: string | null;
}

export interface ProAppointmentItem {
  id: string;
  user_id: string;
  slot_id: string | null;
  scheduled_at: string | null;
  scheduled_end_at?: string | null;
  duration_minutes_total?: number;
  scheduled_time: string;
  format: string;
  session_type?: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID" | string;
  status: AppointmentStatus | string;
  notes: string | null;
  price_total: string | null;
  price_vnd?: number;
  payment_status?: string;
  payment_expires_at?: string | null;
  user_checked_in_at?: string | null;
  expert_checked_in_at?: string | null;
  no_show_outcome?: string | null;
  escrow_settled_at?: string | null;
  location_text: string | null;
  decline_reason: string | null;
  cancellation_reason?: string | null;
  cancelled_by_role?: string | null;
  cancel_reason_ai_score?: number | null;
  cancel_reason_ai_flag?: string | null;
  cancel_reason_ai_note?: string | null;
  proposed_alt_time: string | null;
  agreed_share: boolean;
  confirmed_at: string | null;
  summary_shareable?: string | null;
  follow_up_plan?: string | null;
  can_review?: boolean;
  my_review?: ExpertReviewItem | null;
  created_at: string | null;
}

export interface UserAppointmentSummary {
  appointment_id: string;
  status: string;
  summary_shareable: string | null;
  follow_up_plan: string | null;
  updated_at: string | null;
}

export interface AppointmentMessageItem {
  id: string;
  appointment_id: string;
  sender_role: "user" | "professional" | string;
  sender_display_name: string;
  content: string;
  created_at: string | null;
}

export interface AppointmentNotesItem {
  id: string;
  appointment_id: string;
  summary_shareable: string | null;
  private_notes: string | null;
  follow_up_plan: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export const MAX_CONSECUTIVE_SLOTS = 8;
export const SLOT_DURATION_MINUTES = 30;
export const MAX_MESSAGE_LENGTH = 1000;
export const MAX_DECLINE_REASON_LENGTH = 500;
export const MAX_NOTES_SHAREABLE_LENGTH = 1000;
export const MAX_NOTES_PRIVATE_LENGTH = 2000;
export const MAX_NOTES_FOLLOWUP_LENGTH = 500;
export const LIST_PAGE_SIZE = 20;
export const PRO_APPOINTMENTS_PAGE_SIZE = 20;

function unwrapData<T>(value: T | { data: T }): T {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: T }).data;
  }
  return value as T;
}

export function areSlotsConsecutive(slots: ExpertSlotItem[]): boolean {
  if (slots.length <= 1) return true;
  const sorted = [...slots].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)
  );
  for (let i = 0; i < sorted.length - 1; i++) {
    const expectedMin = sorted[i].duration_minutes || SLOT_DURATION_MINUTES;
    const diffMs = Date.parse(sorted[i + 1].starts_at) - Date.parse(sorted[i].starts_at);
    if (diffMs !== expectedMin * 60 * 1000) {
      return false;
    }
  }
  return true;
}

export function computeBookingSummary(
  slots: ExpertSlotItem[],
  hourlyRateVnd: number
): { startIso: string; endIso: string; totalVnd: number; durationMinutes: number; isFreeChat: boolean } | null {
  if (slots.length === 0) return null;
  const sorted = [...slots].sort(
    (a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)
  );
  const startMs = Date.parse(sorted[0].starts_at);
  const lastDur = sorted[sorted.length - 1].duration_minutes || SLOT_DURATION_MINUTES;
  const lastMs = Date.parse(sorted[sorted.length - 1].starts_at);
  const endMs = lastMs + lastDur * 60 * 1000;
  const totalDuration = sorted.reduce(
    (acc, s) => acc + (s.duration_minutes || SLOT_DURATION_MINUTES),
    0
  );
  const isFreeChat = sorted.every((s) => s.session_type === "CHAT_FREE");
  const totalVnd = isFreeChat
    ? 0
    : sorted.reduce((acc, s) => {
        const dur = s.duration_minutes || SLOT_DURATION_MINUTES;
        if (typeof s.price_override_vnd === "number" && s.price_override_vnd >= 0) {
          return acc + Math.round(s.price_override_vnd);
        }
        if (typeof s.price_vnd === "number" && s.price_vnd > 0) {
          return acc + Math.round(s.price_vnd);
        }
        return acc + Math.round(((hourlyRateVnd || 0) * dur) / 60);
      }, 0);
  return {
    startIso: new Date(startMs).toISOString(),
    endIso: new Date(endMs).toISOString(),
    totalVnd,
    durationMinutes: totalDuration,
    isFreeChat,
  };
}

export function formatVnd(amount: number | string | null | undefined): string {
  if (amount === null || amount === undefined || amount === "") return "0 VND";
  const num = typeof amount === "number" ? amount : Number(String(amount).replace(/[^\d.-]/g, ""));
  if (Number.isNaN(num)) return String(amount);
  return `${num.toLocaleString("vi-VN")} VND`;
}

export function formatDateTimeVi(iso: string | null | undefined): string {
  if (!iso) return "";
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  try {
    return new Date(ts).toLocaleString("vi-VN", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

export async function listExperts(params?: {
  topic?: string;
  format?: string;
  sort?: "fit" | "price" | "rating";
  limit?: number;
  offset?: number;
}): Promise<ExpertDirectoryItem[]> {
  const qs = new URLSearchParams();
  if (params?.topic && params.topic.trim()) qs.set("topic", params.topic.trim());
  if (params?.format && params.format.trim()) qs.set("format", params.format.trim());
  qs.set("sort", params?.sort || "fit");
  qs.set("limit", String(params?.limit ?? LIST_PAGE_SIZE));
  qs.set("offset", String(params?.offset ?? 0));
  const res = await apiClient.get<ExpertDirectoryItem[] | { data: ExpertDirectoryItem[] }>(
    `/api/v1/experts?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function getExpertDetail(expertId: string): Promise<ExpertDetailProfile> {
  const res = await apiClient.get<ExpertDetailProfile | { data: ExpertDetailProfile }>(
    `/api/v1/experts/${encodeURIComponent(expertId)}`
  );
  return unwrapData(res);
}

export async function bookAppointment(payload: {
  slot_ids: string[];
  format: AppointmentFormat;
  reason_topic?: string;
}): Promise<UserAppointmentItem> {
  const res = await apiClient.post<UserAppointmentItem | { data: UserAppointmentItem }>(
    "/api/v1/appointments",
    payload
  );
  return unwrapData(res);
}

export async function listMyAppointments(
  limit = LIST_PAGE_SIZE,
  offset = 0
): Promise<UserAppointmentItem[]> {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const res = await apiClient.get<UserAppointmentItem[] | { data: UserAppointmentItem[] }>(
    `/api/v1/appointments?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function cancelMyAppointment(appointmentId: string): Promise<UserAppointmentItem> {
  const res = await apiClient.post<UserAppointmentItem | { data: UserAppointmentItem }>(
    `/api/v1/appointments/${appointmentId}/cancel`
  );
  return unwrapData(res);
}

export async function confirmAppointmentShare(
  appointmentId: string,
  agreed: boolean
): Promise<UserAppointmentItem> {
  const res = await apiClient.post<UserAppointmentItem | { data: UserAppointmentItem }>(
    `/api/v1/appointments/${appointmentId}/confirm-share`,
    { agreed }
  );
  return unwrapData(res);
}

export async function submitAppointmentReview(
  appointmentId: string,
  payload: { rating: number; comment?: string; is_anonymous?: boolean }
): Promise<{
  review: ExpertReviewItem;
  updated_existing: boolean;
  expert_rating_stats: {
    average_rating: number;
    reviews_count: number;
    bayesian_rating: number;
    rating_breakdown: Record<string, number>;
  };
}> {
  const res = await apiClient.post<
    | {
        review: ExpertReviewItem;
        updated_existing: boolean;
        expert_rating_stats: {
          average_rating: number;
          reviews_count: number;
          bayesian_rating: number;
          rating_breakdown: Record<string, number>;
        };
      }
    | {
        data: {
          review: ExpertReviewItem;
          updated_existing: boolean;
          expert_rating_stats: {
            average_rating: number;
            reviews_count: number;
            bayesian_rating: number;
            rating_breakdown: Record<string, number>;
          };
        };
      }
  >(`/api/v1/appointments/${appointmentId}/review`, payload);
  return unwrapData(res);
}

export async function listExpertReviews(
  professionalId: string,
  limit = 20,
  offset = 0
): Promise<ExpertReviewsResponse> {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const res = await apiClient.get<ExpertReviewsResponse | { data: ExpertReviewsResponse }>(
    `/api/v1/experts/${encodeURIComponent(professionalId)}/reviews?${qs.toString()}`
  );
  return unwrapData(res);
}

export async function listAppointmentMessages(
  appointmentId: string
): Promise<AppointmentMessageItem[]> {
  const res = await apiClient.get<AppointmentMessageItem[] | { data: AppointmentMessageItem[] }>(
    `/api/v1/appointments/${appointmentId}/messages`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function sendAppointmentMessage(
  appointmentId: string,
  content: string
): Promise<AppointmentMessageItem> {
  const res = await apiClient.post<AppointmentMessageItem | { data: AppointmentMessageItem }>(
    `/api/v1/appointments/${appointmentId}/messages`,
    { content }
  );
  return unwrapData(res);
}

export async function listProfessionalAppointments(
  offset = 0,
  limit = PRO_APPOINTMENTS_PAGE_SIZE
): Promise<ProAppointmentItem[]> {
  const qs = new URLSearchParams({ offset: String(offset), limit: String(limit) });
  const res = await apiClient.get<ProAppointmentItem[] | { data: ProAppointmentItem[] }>(
    `/api/v1/professionals/me/appointments?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export interface ConsentedClientItem {
  user_id: string;
  display_name?: string;
  avatar_url?: string | null;
  scope: string;
  granted_at?: string | null;
  completed_sessions?: number;
  total_appointments?: number;
}

export async function listProfessionalClients(
  offset = 0,
  limit = LIST_PAGE_SIZE
): Promise<ConsentedClientItem[]> {
  const qs = new URLSearchParams({ limit: String(limit), offset: String(offset) });
  const res = await apiClient.get<ConsentedClientItem[] | { data: ConsentedClientItem[] }>(
    `/api/v1/professionals/me/clients?${qs.toString()}`
  );
  const unwrapped = unwrapData(res);
  return Array.isArray(unwrapped) ? unwrapped : [];
}

export async function acceptProfessionalAppointment(
  appointmentId: string,
  payload: { location_text?: string; price_total?: string }
): Promise<ProAppointmentItem> {
  const res = await apiClient.post<ProAppointmentItem | { data: ProAppointmentItem }>(
    `/api/v1/professionals/me/appointments/${appointmentId}/accept`,
    payload
  );
  return unwrapData(res);
}

export async function declineProfessionalAppointment(
  appointmentId: string,
  payload: { reason?: string; proposed_alt_time?: string }
): Promise<ProAppointmentItem> {
  const res = await apiClient.post<ProAppointmentItem | { data: ProAppointmentItem }>(
    `/api/v1/professionals/me/appointments/${appointmentId}/decline`,
    payload
  );
  return unwrapData(res);
}

export async function completeProfessionalAppointment(
  appointmentId: string
): Promise<ProAppointmentItem> {
  const res = await apiClient.post<ProAppointmentItem | { data: ProAppointmentItem }>(
    `/api/v1/professionals/me/appointments/${appointmentId}/complete`
  );
  return unwrapData(res);
}

export async function cancelProfessionalAppointment(
  appointmentId: string,
  reason?: string
): Promise<ProAppointmentItem> {
  const res = await apiClient.post<ProAppointmentItem | { data: ProAppointmentItem }>(
    `/api/v1/professionals/me/appointments/${appointmentId}/cancel`,
    reason !== undefined ? { reason } : undefined
  );
  return unwrapData(res);
}

export async function getAppointmentNotes(
  appointmentId: string
): Promise<AppointmentNotesItem | null> {
  try {
    const res = await apiClient.get<AppointmentNotesItem | { data: AppointmentNotesItem }>(
      `/api/v1/professionals/me/appointments/${appointmentId}/notes`
    );
    return unwrapData(res);
  } catch (err) {
    if (err instanceof ApiError && err.status === 404) {
      return null;
    }
    throw err;
  }
}

export async function upsertAppointmentNotes(
  appointmentId: string,
  payload: {
    summary_shareable?: string;
    private_notes?: string;
    follow_up_plan?: string;
  }
): Promise<AppointmentNotesItem> {
  const res = await apiClient.post<AppointmentNotesItem | { data: AppointmentNotesItem }>(
    `/api/v1/professionals/me/appointments/${appointmentId}/notes`,
    payload
  );
  return unwrapData(res);
}
