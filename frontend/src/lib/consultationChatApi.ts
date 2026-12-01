import { apiClient } from "@/lib/apiClient";

export interface ConsultationRoom {
  room_id: string;
  appointment_id: string;
  peer_role: "user" | "professional";
  peer_display_name: string;
  peer_is_verified: boolean;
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
  content: string
): Promise<ConsultationMessage> {
  return apiClient.post<ConsultationMessage>(
    `/consultation-chat/rooms/${encodeURIComponent(roomId)}/messages`,
    { content }
  );
}
