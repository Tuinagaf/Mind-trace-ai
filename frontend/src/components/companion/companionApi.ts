import { apiClient } from "@/lib/apiClient";

export type ChatSessionMode = "counsel" | "vent" | "screening";
export type ChatSessionStatus = "open" | "closed";

export interface ChatSessionItem {
  id: string;
  title: string;
  mode: ChatSessionMode;
  status: ChatSessionStatus;
  started_at: string | null;
  closed_at: string | null;
  message_count?: number;
}

export interface ChatSessionListResponse {
  items: ChatSessionItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface SuggestedWellnessExercise {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  short_description: string;
  video_url?: string | null;
  guide_steps?: string[];
  target_audiences?: string[];
}

export interface SuggestedActionCard {
  id: string;
  action_type: string;
  title: string;
  subtitle: string;
  cta_label: string;
  web_route: string;
  mobile_route?: string;
  points?: number;
}

export interface SuggestedReferenceCard {
  id: string;
  ref_type: "expert_knowledge" | "community_peer" | "knowledge_article" | string;
  title: string;
  excerpt: string;
  badge: string;
  web_route: string;
  mobile_route?: string;
}

export interface ProactiveGreetingResponse {
  enabled: boolean;
  consent_key: string;
  tone: string;
  greeting_vi: string;
  suggested_prompts: string[];
  readiness?: {
    score: number;
    min_required_score: number;
    is_ready: boolean;
    summary_vi: string;
  };
}

export interface ChatSessionMessage {
  id: string;
  sender_type: "user" | "companion";
  content: string;
  is_crisis_flag: boolean;
  created_at: string | null;
  suggested_exercises?: SuggestedWellnessExercise[];
  suggested_actions?: SuggestedActionCard[];
  suggested_references?: SuggestedReferenceCard[];
  roadmap_updated?: boolean;
  readiness_score?: number;
  detected_tone?: "counsel" | "vent" | string;
  is_fallback?: boolean;
}

export interface ChatSessionDetail extends ChatSessionItem {
  messages: ChatSessionMessage[];
}

export interface SendSessionMessageResponse {
  session_id: string;
  title: string;
  user_message: ChatSessionMessage;
  companion_message: ChatSessionMessage;
  is_crisis_signal: boolean;
}

export interface UserMemoryItem {
  id: string;
  content: string;
  source_session_id: string | null;
  created_at: string | null;
  updated_at: string | null;
}

export interface UserMemoryListResponse {
  items: UserMemoryItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface DailyMoodPoint {
  day: string;
  score: number;
  label: number;
  topics: string[];
  session_count: number;
}

export interface ScreeningOption {
  option_code: string;
  label_vi: string;
  score?: number;
}

export interface ScreeningQuestion {
  item_code: string;
  topic_code: string;
  question_vi: string;
  options: ScreeningOption[];
}

export interface StartScreeningResponse {
  session: ChatSessionItem;
  max_rounds: number;
  min_items: number;
  question: ScreeningQuestion;
}

export interface SuggestedProfessional {
  id: string;
  display_name: string;
  title?: string | null;
}

export interface ScreeningSessionResult {
  session_id: string;
  total_score: number;
  level_code: "low" | "moderate" | "elevated" | string;
  referral_recommended: boolean;
  items: Record<string, number>;
  scale_note: string | null;
  message?: string;
  suggested_professionals?: SuggestedProfessional[];
  created_at: string | null;
}

export interface SubmitScreeningAnswerResponse {
  completed: boolean;
  session: ChatSessionItem;
  answered_count: number;
  max_rounds?: number;
  next_question?: ScreeningQuestion | null;
  result?: ScreeningSessionResult;
}

export function listCounselSessions(limit = 20, offset = 0): Promise<ChatSessionListResponse> {
  return apiClient.get<ChatSessionListResponse>(
    `/chat/sessions?mode=counsel&limit=${limit}&offset=${offset}`
  );
}

export function createCounselSession(
  mode: "counsel" | "vent" = "counsel"
): Promise<ChatSessionItem> {
  return apiClient.post<ChatSessionItem>("/chat/sessions", { mode });
}

export function getChatSessionDetail(sessionId: string): Promise<ChatSessionDetail> {
  return apiClient.get<ChatSessionDetail>(`/chat/sessions/${encodeURIComponent(sessionId)}`);
}

export function renameChatSession(sessionId: string, title: string): Promise<ChatSessionItem> {
  return apiClient.patch<ChatSessionItem>(
    `/chat/sessions/${encodeURIComponent(sessionId)}`,
    { title }
  );
}

export function closeChatSession(sessionId: string): Promise<ChatSessionItem> {
  return apiClient.post<ChatSessionItem>(
    `/chat/sessions/${encodeURIComponent(sessionId)}/close`
  );
}

export function deleteChatSession(sessionId: string): Promise<void> {
  return apiClient.delete<void>(`/chat/sessions/${encodeURIComponent(sessionId)}`);
}

export function sendChatSessionMessage(
  sessionId: string,
  content: string,
  idempotencyKey?: string
): Promise<SendSessionMessageResponse> {
  return apiClient.post<SendSessionMessageResponse>(
    `/chat/sessions/${encodeURIComponent(sessionId)}/messages`,
    { content },
    idempotencyKey ? { headers: { "Idempotency-Key": idempotencyKey } } : undefined
  );
}

export function listUserMemories(limit = 100, offset = 0): Promise<UserMemoryListResponse> {
  return apiClient.get<UserMemoryListResponse>(
    `/chat/memory?limit=${limit}&offset=${offset}`
  );
}

export function createUserMemory(
  content: string,
  sourceSessionId?: string | null
): Promise<UserMemoryItem> {
  return apiClient.post<UserMemoryItem>("/chat/memory", {
    content,
    ...(sourceSessionId ? { source_session_id: sourceSessionId } : {}),
  });
}

export function updateUserMemory(memoryId: string, content: string): Promise<UserMemoryItem> {
  return apiClient.patch<UserMemoryItem>(
    `/chat/memory/${encodeURIComponent(memoryId)}`,
    { content }
  );
}

export function deleteUserMemory(memoryId: string): Promise<void> {
  return apiClient.delete<void>(`/chat/memory/${encodeURIComponent(memoryId)}`);
}

export function deleteAllUserMemories(): Promise<void> {
  return apiClient.delete<void>("/chat/memory?confirm=true");
}

export function getDailyMoodRange(fromDate: string, toDate: string): Promise<DailyMoodPoint[]> {
  return apiClient.get<DailyMoodPoint[]>(
    `/chat/mood?from=${encodeURIComponent(fromDate)}&to=${encodeURIComponent(toDate)}`
  );
}

export function startScreeningSession(): Promise<StartScreeningResponse> {
  return apiClient.post<StartScreeningResponse>("/chat/screening/sessions");
}

export function submitScreeningAnswer(
  sessionId: string,
  itemCode: string,
  optionCode: string
): Promise<SubmitScreeningAnswerResponse> {
  return apiClient.post<SubmitScreeningAnswerResponse>(
    `/chat/screening/sessions/${encodeURIComponent(sessionId)}/answer`,
    { item_code: itemCode, option_code: optionCode }
  );
}

export function getScreeningSessionResult(sessionId: string): Promise<ScreeningSessionResult> {
  return apiClient.get<ScreeningSessionResult>(
    `/chat/screening/sessions/${encodeURIComponent(sessionId)}/result`
  );
}

export interface ConsentSettingSummary {
  key: string;
  granted: boolean;
}

export interface MyConsentsResponse {
  items?: ConsentSettingSummary[];
}

export interface DeepQuestionItem extends ScreeningQuestion {
  dimension?: string;
  dimension_label_vi?: string;
  empathy_vi?: string;
  is_ai_generated?: boolean;
}

export interface DeepDimensionMetric {
  code: string;
  label_vi: string;
  score_pct: number | null;
  wellbeing_pct: number | null;
  level: "low" | "moderate" | "elevated" | "unmeasured" | string;
  measured_rounds?: number;
  insight_vi: string;
}

export interface DeepQuestionStartResponse {
  session_id: string;
  round: number;
  max_rounds: number;
  can_finish_early?: boolean;
  disclaimer?: string;
  question: DeepQuestionItem;
}

export interface DeepRecommendedScheduleItem {
  time_slot_vi: string;
  activity_id: string;
  title: string;
  category: string;
  duration_minutes: number;
  short_description: string;
  video_url?: string | null;
}

export interface DeepRecommendedSchedule {
  focus_areas: string[];
  preferred_pace: "ultra_gentle" | "gentle" | "moderate" | string;
  pace_label_vi: string;
  daily_time_minutes: number;
  activity_ids: string[];
  items: DeepRecommendedScheduleItem[];
}

export interface DeepQuestionResult {
  session_id: string;
  title?: string;
  level_code: "low" | "moderate" | "elevated" | string;
  referral_recommended: boolean;
  message: string;
  disclaimer: string;
  rounds_completed: number;
  created_at?: string | null;
  overall_wellbeing_index?: number | null;
  overall_stress_index?: number | null;
  dominant_sentiment?: string | null;
  dimensions?: DeepDimensionMetric[];
  emotions?: Array<{ name: string; confidence: number }>;
  topics?: string[];
  stress_signals?: string[];
  summary?: string;
  supportive_response?: string;
  recommended_schedule?: DeepRecommendedSchedule;
  is_mock?: boolean;
  suggested_professionals?: SuggestedProfessional[];
}

export interface DeepQuestionAnswerResponse {
  completed: boolean;
  session_id: string;
  round: number;
  max_rounds: number;
  can_finish_early?: boolean;
  disclaimer?: string;
  question?: DeepQuestionItem | null;
  result?: DeepQuestionResult;
}

export interface DeepQuestionAnswerPayload {
  option_code?: string;
  custom_text?: string;
  finish_early?: boolean;
}

export function getMyConsents(): Promise<MyConsentsResponse> {
  return apiClient.get<MyConsentsResponse>("/me/consents");
}

export function updateMyConsent(key: string, granted: boolean): Promise<ConsentSettingSummary> {
  return apiClient.put<ConsentSettingSummary>(`/me/consents/${encodeURIComponent(key)}`, {
    granted,
  });
}

export function startDeepQuestions(statement: string): Promise<DeepQuestionStartResponse> {
  return apiClient.post<DeepQuestionStartResponse>("/chat/deep-questions/start", { statement });
}

export function answerDeepQuestion(
  sessionId: string,
  optionCodeOrPayload: string | DeepQuestionAnswerPayload
): Promise<DeepQuestionAnswerResponse> {
  const body =
    typeof optionCodeOrPayload === "string"
      ? { option_code: optionCodeOrPayload }
      : optionCodeOrPayload;
  return apiClient.post<DeepQuestionAnswerResponse>(
    `/chat/deep-questions/${encodeURIComponent(sessionId)}/answer`,
    body
  );
}

export function getDeepQuestionsResult(sessionId: string): Promise<DeepQuestionResult> {
  return apiClient.get<DeepQuestionResult>(
    `/chat/deep-questions/${encodeURIComponent(sessionId)}/result`
  );
}

export function listDeepQuestionsHistory(limit = 15): Promise<DeepQuestionResult[]> {
  return apiClient.get<DeepQuestionResult[]>(`/chat/deep-questions/history?limit=${limit}`);
}

export function getProactiveGreeting(): Promise<ProactiveGreetingResponse> {
  const hour = typeof window !== "undefined" ? new Date().getHours() : undefined;
  const qs = typeof hour === "number" ? `?local_hour=${hour}` : "";
  return apiClient.get<ProactiveGreetingResponse>(`/ai/proactive-greeting${qs}`);
}

export function setProactiveCheckinEnabled(granted: boolean): Promise<ConsentSettingSummary> {
  return updateMyConsent("ai_proactive_checkin", granted);
}
