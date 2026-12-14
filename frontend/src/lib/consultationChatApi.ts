import { apiClient, apiRequest } from "@/lib/apiClient";
import type { SessionTimerSnapshot } from "@/lib/billingApi";
import type { ChatAttachment } from "@/components/chat/ChatRichMessageContent";

export interface ConsultationRoom {
  room_id: string;
  thread_id?: string;
  thread_status?: "ACTIVE" | "PAUSED_BETWEEN_SESSIONS" | string;
  appointment_id: string;
  active_appointment_id?: string;
  appointment_ids?: string[];
  professional_id?: string;
  session_type?: string;
  payment_status?: string;
  price_vnd?: number;
  duration_minutes_total?: number;
  user_checked_in_at?: string | null;
  expert_checked_in_at?: string | null;
  location_text?: string | null;
  notes?: string | null;
  delivery_mode?: "offline" | "online" | string;
  can_start_now?: boolean;
  can_finish_chat_now?: boolean;
  start_block_code?: string | null;
  no_show_outcome?: string | null;
  start_window_opens_at?: string | null;
  start_window_closes_at?: string | null;
  start_blocked_reason?: string | null;
  ended_early?: boolean;
  has_open_dispute?: boolean;
  peer_role: "user" | "professional";
  peer_display_name: string;
  peer_is_verified: boolean;
  peer_is_online?: boolean;
  peer_last_active_at?: string | null;
  scheduled_time: string;
  appointment_status: string;
  format: string | null;
  can_send: boolean;
  paused_at?: string | null;
  paused_by_role?: string | null;
  auto_pause_at?: string | null;
  paused_banner?: string | null;
  session_timer?: SessionTimerSnapshot | null;
  summary_shareable?: string | null;
  follow_up_plan?: string | null;
  message_count: number;
  last_message: string | null;
  last_message_at: string | null;
}

export interface ConsultationMessage {
  id: string;
  appointment_id: string;
  thread_id?: string | null;
  sender_role: "user" | "professional" | "system";
  sender_display_name: string;
  content: string;
  message_type?: string;
  attachment?: ChatAttachment | null;
  media_url?: string | null;
  created_at: string | null;
}

export interface FinishConsultationSessionResult {
  thread_id: string;
  appointment_id: string;
  thread_status: string;
  appointment_status: string;
  paused_at: string | null;
  paused_by_role: string | null;
  already_paused: boolean;
  banner_message: string;
}

export async function finishConsultationSession(
  roomId: string
): Promise<FinishConsultationSessionResult> {
  return apiClient.post<FinishConsultationSessionResult>(
    `/consultation-chat/rooms/${encodeURIComponent(roomId)}/finish-session`,
    {}
  );
}

export async function listConsultationRooms(
  limit = 20,
  offset = 0
): Promise<ConsultationRoom[]> {
  return apiClient.get<ConsultationRoom[]>(
    `/consultation-chat/rooms?limit=${limit}&offset=${offset}`
  );
}

export async function listConsultationMessages(
  roomId: string,
  limit = 50,
  offset = 0
): Promise<ConsultationMessage[]> {
  const tailSuffix = offset === 0 ? "&tail=true" : "";
  return apiClient.get<ConsultationMessage[]>(
    `/consultation-chat/rooms/${encodeURIComponent(roomId)}/messages?limit=${limit}&offset=${offset}${tailSuffix}`
  );
}

export async function sendConsultationMessage(
  roomId: string,
  content: string,
  options?: { message_type?: string; attachment?: ChatAttachment }
): Promise<ConsultationMessage> {
  return apiClient.post<ConsultationMessage>(
    `/consultation-chat/rooms/${encodeURIComponent(roomId)}/messages`,
    {
      content,
      ...(options?.message_type ? { message_type: options.message_type } : {}),
      ...(options?.attachment ? { attachment: options.attachment } : {}),
    }
  );
}

export async function sendConsultationMediaMessage(
  roomId: string,
  file: File,
  caption = ""
): Promise<ConsultationMessage> {
  const fd = new FormData();
  fd.append("file", file);
  fd.append("caption", caption);
  return apiRequest<ConsultationMessage>(
    `/api/v1/consultation-chat/rooms/${encodeURIComponent(roomId)}/messages/media`,
    {
      method: "POST",
      body: fd,
    }
  );
}
