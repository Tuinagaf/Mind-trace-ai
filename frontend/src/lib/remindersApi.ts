import { apiClient } from "@/lib/apiClient";

export interface UpcomingReminderItem {
  appointment_id: string;
  scheduled_at: string;
  scheduled_time: string;
  format: string;
  location_text: string | null;
  peer_title: string;
  role: "user" | "professional" | string;
  window: "1h" | "24h" | string;
  minutes_until: number;
}

export interface UpcomingRemindersResponse {
  reminders: UpcomingReminderItem[];
  generated_count: number;
}

export async function getUpcomingReminders(): Promise<UpcomingRemindersResponse> {
  const data = await apiClient.get<UpcomingRemindersResponse>(
    "/notifications/upcoming-reminders"
  );
  return {
    reminders: Array.isArray(data?.reminders) ? data.reminders : [],
    generated_count: Number(data?.generated_count ?? 0),
  };
}

export function formatCountdownVi(minutesUntil: number): string {
  if (minutesUntil < 60) {
    return `Còn khoảng ${Math.max(1, minutesUntil)} phút`;
  }
  const hours = Math.floor(minutesUntil / 60);
  const mins = minutesUntil % 60;
  return mins > 0 ? `Còn ${hours} giờ ${mins} phút` : `Còn ${hours} giờ`;
}
