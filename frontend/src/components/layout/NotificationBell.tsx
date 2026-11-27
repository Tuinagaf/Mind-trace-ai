"use client";

import React, { useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { apiFetch } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string | null;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<NotificationItem[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  const loadNotifications = async () => {
    try {
      const res = await apiFetch("/api/v1/notifications?limit=20&offset=0");
      if (!res.ok) return;
      const body = await res.json();
      if (body?.success && body?.data) {
        setItems(body.data.items ?? []);
        setUnreadCount(body.data.unread_count ?? 0);
      }
    } catch {
      // Bỏ qua lỗi mạng tạm thời trên chuông thông báo
    }
  };

  useEffect(() => {
    if (open) {
      void loadNotifications();
    }
  }, [open]);

  const handleMarkRead = async (id: string) => {
    try {
      const res = await apiFetch(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
      if (!res.ok) return;
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((prev) => Math.max(0, prev - 1));
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-label={COPY_VI.notifications.bellLabel}
        onClick={() => setOpen((v) => !v)}
        className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-lg transition-colors relative"
      >
        <Bell className="w-4 h-4" />
        {unreadCount > 0 && (
          <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary ring-2 ring-surface" />
        )}
      </button>

      {open && (
        <Card className="absolute right-0 mt-2 w-80 p-3 z-50">
          <div className="flex items-center justify-between pb-2 border-b border-border mb-2">
            <span className="text-xs font-semibold text-ink">
              {COPY_VI.notifications.title}
            </span>
          </div>

          {items.length === 0 ? (
            <EmptyState
              title={COPY_VI.notifications.emptyTitle}
              description={COPY_VI.notifications.emptyDescription}
            />
          ) : (
            <div className="space-y-2 max-h-80 overflow-y-auto">
              {items.map((n) => (
                <div
                  key={n.id}
                  className="p-2.5 rounded-xl bg-surface-muted border border-border flex flex-col gap-1 text-left"
                >
                  <p className="text-xs font-medium text-ink">{n.title}</p>
                  <p className="text-[11px] text-ink-muted">{n.message}</p>
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={() => handleMarkRead(n.id)}
                      className="text-[11px] text-primary hover:underline self-start mt-1"
                    >
                      {COPY_VI.notifications.markRead}
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
