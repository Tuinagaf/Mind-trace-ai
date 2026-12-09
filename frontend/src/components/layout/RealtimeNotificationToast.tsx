"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  Calendar,
  ChevronRight,
  MessageSquare,
  ShieldAlert,
  UserCheck,
  UserPlus,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { useSpace } from "@/components/layout/SpaceContext";
import { NOTIFICATIONS_REFRESH_EVENT } from "@/components/layout/NotificationBell";
import { useRealtimeChat } from "@/hooks/useRealtimeChat";

interface ToastItem {
  id: string;
  title: string;
  message: string;
  actionUrl: string;
  actionLabel: string;
  category: string;
}

const TOAST_TTL_MS = 7500;
const MAX_VISIBLE_TOASTS = 3;

function toastIcon(category: string) {
  switch (category) {
    case "appointment":
    case "reminder":
      return <Calendar className="w-4 h-4 text-primary" />;
    case "message":
      return <MessageSquare className="w-4 h-4 text-primary" />;
    case "social":
      return <UserPlus className="w-4 h-4 text-primary" />;
    case "admin_expert":
    case "expert":
      return <UserCheck className="w-4 h-4 text-primary" />;
    case "admin_appeal":
    case "admin_report":
      return <ShieldAlert className="w-4 h-4 text-accent" />;
    default:
      return <Bell className="w-4 h-4 text-primary" />;
  }
}

export function RealtimeNotificationToast() {
  const { user, isAuthenticated } = useAuth();
  const { activeSpace } = useSpace();
  const pathname = usePathname() || "";
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const pathnameRef = useRef(pathname);
  pathnameRef.current = pathname;
  const activeSpaceRef = useRef(activeSpace);
  activeSpaceRef.current = activeSpace;
  const recentKeysRef = useRef<Map<string, number>>(new Map());
  const timersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
    const timer = timersRef.current.get(id);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(id);
    }
  }, []);

  const pushToast = useCallback(
    (dedupKey: string, item: Omit<ToastItem, "id">) => {
      const now = Date.now();
      const prevTs = recentKeysRef.current.get(dedupKey);
      if (prevTs && now - prevTs < 3500) {
        return;
      }
      recentKeysRef.current.set(dedupKey, now);

      const id = `${dedupKey}-${now}`;
      setToasts((prev) => [{ ...item, id }, ...prev].slice(0, MAX_VISIBLE_TOASTS));

      const timer = setTimeout(() => {
        dismissToast(id);
      }, TOAST_TTL_MS);
      timersRef.current.set(id, timer);
    },
    [dismissToast]
  );

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      timers.forEach((t) => clearTimeout(t));
      timers.clear();
    };
  }, []);

  const triggerBellRefresh = useCallback(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event(NOTIFICATIONS_REFRESH_EVENT));
    }
  }, []);

  useRealtimeChat({
    enabled: Boolean(isAuthenticated && user?.id),
    onSocialMessage: (ev) => {
      if (user?.id && ev.sender_id === user.id) return;
      triggerBellRefresh();
      if (pathnameRef.current.startsWith("/messages")) return;
      const senderName = ev.sender_display_name || "Bạn bè";
      const snippet = ev.content.length > 80 ? `${ev.content.slice(0, 80)}...` : ev.content;
      pushToast(`msg:social`, {
        title: `Tin nhắn mới từ ${senderName}`,
        message: snippet,
        actionUrl: "/messages",
        actionLabel: "Mở tin nhắn",
        category: "message",
      });
    },
    onSocialFriendUpdate: (ev) => {
      if (user?.id && ev.sender_id === user.id && ev.action !== "accept") return;
      triggerBellRefresh();
      if (pathnameRef.current.startsWith("/messages")) return;
      pushToast(`social:req:${ev.request_id || "update"}`, {
        title: "Cập nhật kết bạn mới",
        message: "Bạn có một lời mời hoặc cập nhật kết bạn mới.",
        actionUrl: "/messages",
        actionLabel: "Xem ngay",
        category: "social",
      });
    },
    onConsultationMessage: (ev) => {
      triggerBellRefresh();
      const curPath = pathnameRef.current;
      if (
        curPath.startsWith("/consultation-chat") ||
        curPath.startsWith("/professional/messages")
      ) {
        return;
      }
      const isExpertSpace = activeSpaceRef.current === "expert";
      const targetUrl = isExpertSpace ? "/professional/messages" : "/consultation-chat";
      const snippet = ev.content.length > 80 ? `${ev.content.slice(0, 80)}...` : ev.content;
      pushToast(`msg:consult:${ev.room_id}`, {
        title: `Tin nhắn tư vấn từ ${ev.sender_display_name}`,
        message: snippet,
        actionUrl: targetUrl,
        actionLabel: "Mở phòng tư vấn",
        category: "message",
      });
    },
    onNotification: (ev) => {
      triggerBellRefresh();
      // Only show pop-up for high-priority notifications (bookings, reminders, admin alerts, expert updates, messages)
      if (ev.priority !== "high") return;

      // Avoid duplicate toast when social_message / consultation_message already popped a richer toast
      if (ev.title === "Tin nhắn bạn bè mới") {
        if (pathnameRef.current.startsWith("/messages")) return;
        pushToast("msg:social", {
          title: ev.title,
          message: ev.message,
          actionUrl: ev.action_url || "/messages",
          actionLabel: ev.action_label || "Mở tin nhắn",
          category: ev.category || "message",
        });
        return;
      }
      if (ev.title === "Tin nhắn tư vấn mới") {
        if (
          pathnameRef.current.startsWith("/consultation-chat") ||
          pathnameRef.current.startsWith("/professional/messages")
        ) {
          return;
        }
      }

      const targetUrl =
        ev.action_url === "/consultation-chat" && activeSpaceRef.current === "expert"
          ? "/professional/messages"
          : ev.action_url || "/dashboard";

      pushToast(`notif:${ev.id}`, {
        title: ev.title,
        message: ev.message,
        actionUrl: targetUrl,
        actionLabel: ev.action_label || "Xem chi tiết",
        category: ev.category || "system",
      });
    },
  });

  if (toasts.length === 0) return null;

  return (
    <div
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col gap-3 w-[calc(100vw-2.5rem)] max-w-sm pointer-events-none"
    >
      {toasts.map((toast) => (
        <div
          key={toast.id}
          role="status"
          className="pointer-events-auto rounded-2xl border border-primary/35 bg-surface shadow-xl p-4 flex items-start gap-3 animate-in fade-in duration-200"
        >
          <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/25 flex items-center justify-center shrink-0">
            {toastIcon(toast.category)}
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex items-start justify-between gap-2">
              <p className="text-sm font-bold text-ink leading-snug">{toast.title}</p>
              <button
                type="button"
                aria-label="Đóng thông báo"
                onClick={() => dismissToast(toast.id)}
                className="p-0.5 rounded-lg text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed line-clamp-2">{toast.message}</p>
            <Link
              href={toast.actionUrl}
              onClick={() => dismissToast(toast.id)}
              className="inline-flex items-center gap-1 pt-1 text-xs font-bold text-primary hover:underline"
            >
              <span>{toast.actionLabel}</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>
      ))}
    </div>
  );
}
