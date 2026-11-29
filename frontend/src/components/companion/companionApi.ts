import { apiClient } from "@/lib/apiClient";

export type ChatSessionMode = "counsel" | "screening";
export type ChatSessionStatus = "open" | "closed";

export interface ChatSessionItem {
  id: string;
  title: string;
  mode: ChatSessionMode;
  status: ChatSessionStatus;
  started_at: string | null;
  closed_at: string | null;
}

export interface ChatSessionListResponse {
  items: ChatSessionItem[];
  total: number;
  limit: number;
  offset: number;
}

export interface ChatSessionMessage {
  id: string;
  sender_type: "user" | "companion";
  content: string;
  is_crisis_flag: boolean;
  created_at: string | null;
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

export function createCounselSession(): Promise<ChatSessionItem> {
  return apiClient.post<ChatSessionItem>("/chat/sessions", { mode: "counsel" });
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

export interface DeepQuestionStartResponse {
  session_id: string;
  round: number;
  max_rounds: number;
  disclaimer?: string;
  question: ScreeningQuestion;
}

export interface DeepQuestionResult {
  session_id: string;
  level_code: "low" | "moderate" | "elevated" | string;
  referral_recommended: boolean;
  message: string;
  disclaimer: string;
  rounds_completed: number;
  suggested_professionals?: SuggestedProfessional[];
}

export interface DeepQuestionAnswerResponse {
  completed: boolean;
  session_id: string;
  round: number;
  max_rounds: number;
  disclaimer?: string;
  question?: ScreeningQuestion | null;
  result?: DeepQuestionResult;
}

export function getMyConsents(): Promise<MyConsentsResponse> {
  return apiClient.get<MyConsentsResponse>("/me/consents");
}

export function startDeepQuestions(statement: string): Promise<DeepQuestionStartResponse> {
  return apiClient.post<DeepQuestionStartResponse>("/chat/deep-questions/start", { statement });
}

export function answerDeepQuestion(
  sessionId: string,
  optionCode: string
): Promise<DeepQuestionAnswerResponse> {
  return apiClient.post<DeepQuestionAnswerResponse>(
    `/chat/deep-questions/${encodeURIComponent(sessionId)}/answer`,
    { option_code: optionCode }
  );
}

export function getDeepQuestionsResult(sessionId: string): Promise<DeepQuestionResult> {
  return apiClient.get<DeepQuestionResult>(
    `/chat/deep-questions/${encodeURIComponent(sessionId)}/result`
  );
}
