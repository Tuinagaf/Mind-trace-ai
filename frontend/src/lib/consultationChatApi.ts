import { apiClient, apiRequest } from "@/lib/apiClient";
import type { ChatAttachment } from "@/components/chat/ChatRichMessageContent";

export interface ConsultationRoom {
  room_id: string;
  appointment_id: string;
  peer_role: "user" | "professional";
  peer_display_name: string;
  peer_is_verified: boolean;
  peer_is_online?: boolean;
  peer_last_active_at?: string | null;
  scheduled_time: string;
  appointment_status: string;
  format: string | null;
  can_send: boolean;
  summary_shareable?: string | null;
  follow_up_plan?: string | null;
  message_count: number;
  last_message: string | null;
  last_message_at: string | null;
}

export interface ConsultationMessage {
  id: string;
  appointment_id: string;
  sender_role: "user" | "professional";
  sender_display_name: string;
  content: string;
  message_type?: string;
  attachment?: ChatAttachment | null;
  media_url?: string | null;
  created_at: string | null;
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
  return apiClient.get<ConsultationMessage[]>(
    `/consultation-chat/rooms/${encodeURIComponent(roomId)}/messages?limit=${limit}&offset=${offset}`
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
