import { apiClient } from "./apiClient";

export interface ExpertSlotItem {
  id: string;
  professional_id: string;
  starts_at: string;
  duration_minutes: number;
  session_type?: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID" | string;
  price_override_vnd?: number | null;
  price_vnd?: number;
  status: "open" | "booked" | "blocked" | string;
  created_at: string | null;
}

export type RecurringRepeatMode = "until_changed" | "count_weeks" | "date_range";

export interface RecurringSlotsPayload {
  weekdays: number[];
  start_hour: number;
  end_hour: number;
  repeat_mode?: RecurringRepeatMode;
  weeks?: number;
  start_date?: string | null;
  end_date?: string | null;
  status: "open" | "blocked";
  tz_offset_hours?: number;
  session_type?: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID";
  duration_minutes?: number;
}

export interface ClientWellnessMetrics {
  avg_mood_7d: number | null;
  avg_energy_7d: number | null;
  avg_stress_7d: number | null;
  completed_activities: number;
  skipped_activities: number;
  completion_rate_pct: number | null;
}

export interface ClientDailyMood {
  day: string | null;
  score: number;
  label: number | null;
  topics: string[];
}

export interface ClientRecentCheckin {
  local_day: string | null;
  slot_label: string | null;
  mood_score: number | null;
  energy_level: number | null;
  stress_level: number | null;
  mood_label: string | null;
}

export interface EnrichedClientDetail {
  display_name: string;
  avatar_url?: string | null;
  joined_at: string | null;
  completed_sessions: number;
  wellness_metrics: ClientWellnessMetrics;
  daily_moods: ClientDailyMood[];
  recent_checkins: ClientRecentCheckin[];
  shared_screenings: Array<{
    id: string;
    questionnaire_code: string;
    score: number;
    max_score: number;
    severity_level: string;
    interpretation: string | null;
    is_crisis_signal: boolean;
    created_at: string | null;
  }>;
  shared_ai_insights: Array<{
    id: string;
    score: number | null;
    label: number | null;
    topics: string[];
    summary: string | null;
    created_at: string | null;
  }>;
  appointments: Array<{
    id: string;
    scheduled_at: string | null;
    scheduled_time: string | null;
    status: string;
    format: string;
    summary_shareable: string | null;
    private_notes: string | null;
    follow_up_plan: string | null;
  }>;
}

export async function listMyExpertSlots(
  fromIso?: string,
  toIso?: string
): Promise<ExpertSlotItem[]> {
  const qs = new URLSearchParams();
  if (fromIso) qs.set("from", fromIso);
  if (toIso) qs.set("to", toIso);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const data = await apiClient.get<ExpertSlotItem[]>(
    `/api/v1/professionals/me/slots${suffix}`
  );
  return Array.isArray(data) ? data : [];
}

export async function createSingleExpertSlots(
  startsAtIsoList: string[],
  options?: { session_type?: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID"; duration_minutes?: number }
): Promise<ExpertSlotItem[]> {
  return apiClient.post<ExpertSlotItem[]>("/api/v1/professionals/me/slots", {
    starts_at: startsAtIsoList,
    session_type: options?.session_type || "OFFLINE_PAID",
    duration_minutes: options?.duration_minutes || 30,
  });
}

export async function createRecurringExpertSlots(
  payload: RecurringSlotsPayload
): Promise<ExpertSlotItem[]> {
  return apiClient.post<ExpertSlotItem[]>(
    "/api/v1/professionals/me/slots/recurring",
    payload
  );
}

export async function updateExpertSlotStatus(
  slotId: string,
  status: "open" | "blocked"
): Promise<ExpertSlotItem> {
  return apiClient.patch<ExpertSlotItem>(
    `/api/v1/professionals/me/slots/${encodeURIComponent(slotId)}`,
    { status }
  );
}

export async function updateExpertSlotType(
  slotId: string,
  session_type: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID"
): Promise<ExpertSlotItem> {
  return apiClient.patch<ExpertSlotItem>(
    `/api/v1/professionals/me/slots/${encodeURIComponent(slotId)}`,
    { session_type }
  );
}

export async function deleteExpertSlot(slotId: string): Promise<{ deleted: boolean }> {
  return apiClient.delete<{ deleted: boolean }>(
    `/api/v1/professionals/me/slots/${encodeURIComponent(slotId)}`
  );
}

export interface ExpertStatsData {
  total_clients: number;
  new_clients_30d: number;
  appointments_by_status: Record<string, number>;
  completion_rate: number;
  total_appointments?: number;
  pending_appointments?: number;
  confirmed_appointments?: number;
  completed_appointments?: number;
  cancelled_appointments?: number;
  total_revenue_vnd?: number;
  month_revenue_vnd?: number;
  avg_session_value_vnd?: number;
  wallet_available_vnd?: number;
  wallet_held_vnd?: number;
  returning_clients_count?: number;
  returning_client_rate_pct?: number;
  total_hours_completed?: number;
  avg_rating?: number;
  reviews_count?: number;
  breakdown_by_type?: {
    chat_free: number;
    online_paid: number;
    offline_paid: number;
  };
  monthly_trend?: Array<{
    month_label: string;
    sessions: number;
    revenue_vnd: number;
  }>;
}

export async function getMyProfessionalStats(): Promise<ExpertStatsData> {
  return apiClient.get<ExpertStatsData>("/api/v1/professionals/me/stats");
}

export async function getEnrichedClientDetail(
  userId: string
): Promise<EnrichedClientDetail> {
  return apiClient.get<EnrichedClientDetail>(
    `/api/v1/professionals/me/clients/${encodeURIComponent(userId)}`
  );
}
