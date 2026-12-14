"use client";

import { useEffect, useRef, useState } from "react";
import { apiClient } from "@/lib/apiClient";

export interface RealtimeSocialMessagePayload {
  id: string;
  sender_id: string;
  receiver_id: string;
  sender_display_name?: string;
  content: string;
  message_type?: string;
  attachment?: Record<string, unknown> | null;
  media_url?: string | null;
  created_at: string | null;
}

export interface RealtimeNotificationPayload {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  action_url?: string;
  action_label?: string;
  category?: string;
  priority?: "high" | "normal" | string;
  created_at: string | null;
}

export interface RealtimeSocialFriendUpdatePayload {
  type?: string;
  request_id?: string;
  sender_id?: string;
  receiver_id?: string;
  action?: string;
}

export interface RealtimeConsultationMessagePayload {
  id: string;
  room_id: string;
  thread_id?: string | null;
  thread_status?: string | null;
  appointment_id: string;
  sender_role: "user" | "professional" | "system";
  sender_display_name: string;
  content: string;
  message_type?: string;
  attachment?: Record<string, unknown> | null;
  media_url?: string | null;
  created_at: string;
}

export interface RealtimeSessionStatePayload {
  appointment_id: string;
  status?: string;
  is_started?: boolean;
  is_ended?: boolean;
  both_joined?: boolean;
  connection_state?: string;
  server_now_utc?: string;
}

export interface UseRealtimeChatOptions {
  enabled?: boolean;
  onSocialMessage?: (payload: RealtimeSocialMessagePayload) => void;
  onSocialFriendUpdate?: (payload: RealtimeSocialFriendUpdatePayload) => void;
  onConsultationMessage?: (payload: RealtimeConsultationMessagePayload) => void;
  onSessionStateUpdated?: (payload: RealtimeSessionStatePayload) => void;
  onNotification?: (payload: RealtimeNotificationPayload) => void;
}

export function useRealtimeChat(options: UseRealtimeChatOptions) {
  const { enabled = true } = options;
  const [isConnected, setIsConnected] = useState(false);

  const callbacksRef = useRef(options);
  callbacksRef.current = options;

  useEffect(() => {
    if (!enabled) {
      setIsConnected(false);
      return;
    }
    if (
      typeof window === "undefined" ||
      typeof AbortController === "undefined" ||
      typeof TextDecoder === "undefined"
    ) {
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let activeController: AbortController | null = null;

    const connect = async () => {
      if (cancelled) return;
      activeController = new AbortController();
      try {
        await apiClient.openEventStream("/api/v1/realtime/chat/stream", {
          signal: activeController.signal,
          onOpen: () => {
            if (!cancelled) {
              attempt = 0;
              setIsConnected(true);
            }
          },
          onEvent: (eventName, payload) => {
            if (cancelled || !payload || typeof payload !== "object") return;
            if (eventName === "connected") {
              attempt = 0;
              setIsConnected(true);
              return;
            }
            if (eventName === "social_message") {
              callbacksRef.current.onSocialMessage?.(
                payload as RealtimeSocialMessagePayload
              );
            } else if (eventName === "social_friend_update") {
              callbacksRef.current.onSocialFriendUpdate?.(
                payload as RealtimeSocialFriendUpdatePayload
              );
            } else if (eventName === "consultation_message") {
              callbacksRef.current.onConsultationMessage?.(
                payload as RealtimeConsultationMessagePayload
              );
            } else if (eventName === "session_state_updated") {
              callbacksRef.current.onSessionStateUpdated?.(
                payload as RealtimeSessionStatePayload
              );
            } else if (eventName === "notification") {
              callbacksRef.current.onNotification?.(
                payload as RealtimeNotificationPayload
              );
            }
          },
          onClose: () => {
            if (!cancelled) {
              setIsConnected(false);
            }
          },
        });
      } catch {
        if (!cancelled) {
          setIsConnected(false);
        }
      }

      if (!cancelled) {
        const delayMs = Math.min(8000, 1500 * Math.pow(1.6, attempt));
        attempt += 1;
        retryTimer = setTimeout(() => {
          void connect();
        }, delayMs);
      }
    };

    void connect();

    return () => {
      cancelled = true;
      setIsConnected(false);
      if (retryTimer) clearTimeout(retryTimer);
      if (activeController) activeController.abort();
    };
  }, [enabled]);

  return { isConnected };
}
