import { apiClient } from "@/lib/apiClient";

export interface WellnessGoal {
  id: string;
  focus_area: string;
  title: string;
  pace?: string;
  review_note?: string;
}

export interface WellnessActivity {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  effort_level: string;
  energy_required?: string;
  intensity?: string;
  description_vi: string;
  short_description?: string;
  guide_steps?: string[];
  target_audiences?: string[];
  needs_tags?: string[];
  video_url?: string | null;
  is_active?: boolean;
  sort_order?: number;
  status?: string;
  time_slots?: string[];
  recommended_for_now?: boolean;
  time_match_priority?: number;
}

export interface WellnessTimeContext {
  period: "morning" | "midday" | "afternoon" | "evening" | "night" | string;
  local_hour: number;
  label_vi: string;
  window_vi: string;
  headline_vi: string;
  rationale_vi: string;
  preferred_categories: string[];
  recommended_activities: WellnessActivity[];
}

export interface WellnessFeedbackResponse {
  feedback_id: string;
  swapped_to: WellnessActivity | null;
  safety: WellnessSafety;
  daily_plan: WellnessOverview["daily_plan"];
  overview: WellnessOverview;
  encouragement_vi: string;
  completed_today_count: number;
  next_recommendations: WellnessActivity[];
}

export interface ScheduleFromAnalysisPayload {
  focus_areas: string[];
  activity_ids: string[];
  preferred_pace: "ultra_gentle" | "gentle" | "moderate";
  daily_time_minutes: number;
  analysis_summary?: string;
}

export interface AdminWellnessExercisePayload {
  id?: string;
  title: string;
  category: string;
  duration_minutes: number;
  energy_required: string;
  intensity: string;
  target_audiences: string[];
  needs_tags: string[];
  short_description: string;
  guide_steps: string[];
  video_url?: string | null;
  is_active?: boolean;
  sort_order?: number;
}

export interface WellnessSafety {
  level: "normal" | "encourage_support" | "crisis";
  is_crisis: boolean;
  encourage_professional: boolean;
  detected_flags: string[];
  message_vi: string;
  emergency_contacts: Record<string, string> | null;
  disclaimer_vi: string;
}

export interface WellnessAdjustment {
  id: string;
  proposal_type: string;
  status: string;
  local_day: string | null;
  reason_vi: string;
  reflection_prompt_vi: string | null;
  proposed_payload: Record<string, unknown>;
  ai_generated: boolean;
  confirmed_at: string | null;
  created_at: string | null;
}

export interface WellnessReviewSummary {
  period_days?: number;
  checkins_count?: number;
  completed_activities?: number;
  summary_vi?: string;
  [key: string]: unknown;
}

export interface WellnessSignalItem {
  source: string;
  label_vi: string;
  status: string;
  summary_vi: string;
}

export interface WellnessSignalDecision {
  decision:
    | "reduce_and_suggest_expert"
    | "lower_intensity"
    | "reduce_activity_count"
    | "gentle_step_up"
    | "keep_current"
    | string;
  recommended_pace: "ultra_gentle" | "gentle" | "moderate" | string;
  recommend_low_energy: boolean;
  recommend_expert: boolean;
  preferred_categories: string[];
  avoid_categories: string[];
  reason_vi: string;
  signals_used: WellnessSignalItem[];
  non_diagnostic_notice_vi: string;
}

export interface WellnessRoadmapSlotItem extends WellnessActivity {
  kind?: "exercise" | "lifestyle";
  slot?: "morning" | "midday" | "evening";
  source?: "ai_roadmap" | "user_added" | "ai_prompt" | "lifestyle" | string;
  image_url?: string | null;
  recommended_slot?: "morning" | "midday" | "evening";
  recommended_slot_label_vi?: string;
}

export interface WellnessWeeklyCalibration {
  baseline_score: number;
  current_score: number;
  delta: number;
  baseline_at: string;
  next_check_at: string;
  interval_days: number;
  drop_threshold_delta: number;
  rise_threshold_delta: number;
  drop_target_score: number;
  rise_target_score: number;
  status: "stable" | "auto_adjusted_drop" | "auto_adjusted_rise" | string;
  rule_summary_vi: string;
  last_adjustment?: {
    triggered_at: string;
    direction: "drop" | "rise";
    previous_score: number;
    current_score: number;
    delta: number;
    new_pace: string;
    threshold_label_vi: string;
    summary_vi: string;
  } | null;
}

export interface WellnessRoadmapSlot {
  key: "morning" | "midday" | "evening" | string;
  label_vi: string;
  window_vi: string;
  theme_vi: string;
  is_current: boolean;
  completed_count: number;
  total_count: number;
  items: WellnessRoadmapSlotItem[];
}

export interface WellnessRoadmapReadinessStep {
  id: string;
  action_type: string;
  title: string;
  subtitle: string;
  cta_label: string;
  web_route: string;
  mobile_route: string;
  points: number;
}

export interface WellnessMultiHorizonRoadmap {
  overall: {
    score: number;
    band: "gentle_recovery" | "balanced_care" | "growth_momentum" | string;
    band_label_vi: string;
    guidance_vi: string;
  };
  readiness: {
    score: number;
    min_required_score: number;
    is_ready: boolean;
    completed_sources: string[];
    missing_steps: WellnessRoadmapReadinessStep[];
    summary_vi: string;
  };
  weekly_calibration?: WellnessWeeklyCalibration;
  last_prompt_customization?: {
    prompt: string;
    explanation_vi: string;
    updated_at: string;
  } | null;
  active_slot: "morning" | "midday" | "evening" | string;
  day: {
    local_day: string;
    completed_count: number;
    total_count: number;
    slots: WellnessRoadmapSlot[];
  };
  suggested_outside_roadmap?: WellnessRoadmapSlotItem[];
  week: {
    week_start: string;
    days: Array<{
      day_index: number;
      day_label_vi: string;
      local_day: string;
      is_today: boolean;
      is_past: boolean;
      focus_vi: string;
      morning_hint: string;
      midday_hint: string;
      evening_hint: string;
      planned_count: number;
      completed_count: number;
    }>;
  };
  month: {
    month_label_vi: string;
    weeks: Array<{
      week_number: number;
      title_vi: string;
      goal_vi: string;
      rhythm_vi: string;
      is_current: boolean;
    }>;
  };
}

export interface WellnessOverview {
  plan: {
    id: string;
    status: "active" | "paused" | string;
    current_version: number;
    needs_profile: {
      focus_areas?: string[];
      daily_time_minutes?: number;
      preferred_pace?: "ultra_gentle" | "gentle" | "moderate" | string;
      personal_note?: string;
    };
    baseline_plan: Record<string, unknown>;
    weekly_goals: WellnessGoal[];
    monthly_goals: WellnessGoal[];
    updated_at: string | null;
  };
  daily_plan: {
    id: string;
    local_day: string;
    status: "active" | "low_energy_rest" | "paused" | string;
    mood_score: number | null;
    mood_label: string | null;
    energy_level: number | null;
    available_minutes: number | null;
    activities: WellnessActivity[];
    updated_at: string | null;
  };
  roadmap?: WellnessMultiHorizonRoadmap;
  pending_adjustments: WellnessAdjustment[];
  weekly_review: WellnessReviewSummary;
  monthly_review: WellnessReviewSummary;
  safety: WellnessSafety;
  signal_decision?: WellnessSignalDecision;
  time_context?: WellnessTimeContext;
  activity_library: WellnessActivity[];
  disclaimer_vi: string;
}

export interface WellnessVersionItem {
  id: string;
  version_number: number;
  change_source: string;
  summary_vi: string;
  created_at: string | null;
}

export interface BaselinePayload {
  focus_areas: string[];
  daily_time_minutes: number;
  preferred_pace: "ultra_gentle" | "gentle" | "moderate";
  personal_note?: string;
}

export interface DailyCheckinPayload {
  mood_score: number;
  mood_label: string;
  energy_level: number;
  available_minutes: number;
  note?: string;
  wants_adjustment?: boolean;
}

export interface ResolveAdjustmentPayload {
  action: "apply" | "swap" | "keep_current";
  swap_activity_id?: string;
  replace_index?: number;
}

export interface ActivityFeedbackPayload {
  outcome: "completed" | "swapped" | "skipped" | "paused";
  fit_rating?: "helpful" | "too_hard" | "not_relevant" | "neutral";
  reflection_note?: string;
  swap_activity_id?: string;
}

export async function getWellnessPlan(): Promise<WellnessOverview> {
  const hour = typeof window !== "undefined" ? new Date().getHours() : undefined;
  const qs = typeof hour === "number" ? `?local_hour=${hour}` : "";
  return apiClient.get<WellnessOverview>(`/wellness/plan${qs}`);
}

export async function getWellnessLibrary(): Promise<{
  items: WellnessActivity[];
  time_context?: WellnessTimeContext;
}> {
  const hour = typeof window !== "undefined" ? new Date().getHours() : undefined;
  const qs = typeof hour === "number" ? `?local_hour=${hour}` : "";
  return apiClient.get<{ items: WellnessActivity[]; time_context?: WellnessTimeContext }>(
    `/wellness/library${qs}`
  );
}

export async function upsertWellnessBaseline(payload: BaselinePayload): Promise<WellnessOverview> {
  return apiClient.post<WellnessOverview>("/wellness/baseline", payload);
}

export async function submitWellnessDailyCheckin(payload: DailyCheckinPayload): Promise<{
  checkin_id: string;
  safety: WellnessSafety;
  proposal: WellnessAdjustment | null;
  daily_plan: WellnessOverview["daily_plan"];
  message_vi: string;
}> {
  return apiClient.post("/wellness/daily/checkin", payload);
}

export async function resolveWellnessAdjustment(
  adjustmentId: string,
  payload: ResolveAdjustmentPayload
): Promise<{
  resolved_action: string;
  adjustment: WellnessAdjustment;
  overview: WellnessOverview;
}> {
  return apiClient.post(`/wellness/adjustments/${encodeURIComponent(adjustmentId)}/resolve`, payload);
}

export async function recordWellnessActivityFeedback(
  activityId: string,
  payload: ActivityFeedbackPayload
): Promise<WellnessFeedbackResponse> {
  return apiClient.post(
    `/wellness/daily/activities/${encodeURIComponent(activityId)}/feedback`,
    payload
  );
}

export async function addWellnessActivityToToday(
  activityId: string,
  preferredSlot?: "morning" | "midday" | "evening"
): Promise<{
  added_activity: WellnessActivity;
  assigned_slot?: "morning" | "midday" | "evening";
  assigned_slot_label_vi?: string;
  message_vi: string;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/daily/activities/add", {
    activity_id: activityId,
    ...(preferredSlot ? { preferred_slot: preferredSlot } : {}),
  });
}

export async function customizeWellnessRoadmapByPrompt(prompt: string): Promise<{
  message_vi: string;
  explanation_vi: string;
  applied_slots: Record<string, string[]>;
  selected_count: number;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/roadmap/customize", { prompt });
}

export async function evaluateWellnessWeeklyAutoAdjust(forceCheck = false): Promise<{
  weekly_calibration: WellnessWeeklyCalibration;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/roadmap/weekly-evaluate", { force_check: forceCheck });
}

export async function scheduleWellnessFromAnalysis(
  payload: ScheduleFromAnalysisPayload
): Promise<{
  scheduled_count: number;
  message_vi: string;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/schedule-from-analysis", payload);
}

export async function adminListWellnessExercises(): Promise<{ items: WellnessActivity[] }> {
  return apiClient.get("/admin/wellness-exercises");
}

export async function adminCreateWellnessExercise(
  payload: AdminWellnessExercisePayload
): Promise<WellnessActivity> {
  return apiClient.post("/admin/wellness-exercises", payload);
}

export async function adminUpdateWellnessExercise(
  exerciseId: string,
  payload: Partial<AdminWellnessExercisePayload>
): Promise<WellnessActivity> {
  return apiClient.patch(
    `/admin/wellness-exercises/${encodeURIComponent(exerciseId)}`,
    payload
  );
}

export async function adminDeleteWellnessExercise(
  exerciseId: string
): Promise<{ id: string; is_active: boolean }> {
  return apiClient.delete(`/admin/wellness-exercises/${encodeURIComponent(exerciseId)}`);
}

export async function activateLowEnergyMode(): Promise<{
  message_vi: string;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/daily/low-energy", {});
}

export async function pauseWellnessPlan(): Promise<{
  status: string;
  message_vi: string;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/pause", {});
}

export async function resumeWellnessPlan(): Promise<{
  status: string;
  message_vi: string;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/resume", {});
}

export async function getWeeklyReview(): Promise<WellnessReviewSummary> {
  return apiClient.get<WellnessReviewSummary>("/wellness/reviews/weekly");
}

export async function proposeWeeklyReview(focusAreas?: string[]): Promise<{
  proposal: WellnessAdjustment;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/reviews/weekly/propose", { focus_areas: focusAreas ?? null });
}

export async function getMonthlyReview(): Promise<WellnessReviewSummary> {
  return apiClient.get<WellnessReviewSummary>("/wellness/reviews/monthly");
}

export async function proposeMonthlyReview(focusAreas?: string[]): Promise<{
  proposal: WellnessAdjustment;
  overview: WellnessOverview;
}> {
  return apiClient.post("/wellness/reviews/monthly/propose", { focus_areas: focusAreas ?? null });
}

export async function listWellnessVersions(limit = 20): Promise<{ items: WellnessVersionItem[] }> {
  return apiClient.get<{ items: WellnessVersionItem[] }>(`/wellness/versions?limit=${limit}`);
}
