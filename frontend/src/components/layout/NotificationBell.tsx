"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Bell } from "lucide-react";
import { apiRequest } from "@/lib/apiClient";
import { usePaginatedList } from "@/lib/usePaginatedList";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  is_read: boolean;
  created_at: string | null;
}

const NOTIFICATIONS_PAGE_SIZE = 20;

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  const fetchNotificationsPage = useCallback(async (limit: number, offset: number) => {
    const data = await apiRequest<{
      items: NotificationItem[];
      unread_count: number;
    }>(`/api/v1/notifications?limit=${limit}&offset=${offset}`);
    setUnreadCount(data.unread_count ?? 0);
    return data.items ?? [];
  }, []);

  const getKey = useCallback((item: NotificationItem) => item.id, []);
  const mapError = useCallback(() => COPY_VI.notifications.loadError, []);

  const {
    items,
    setItems,
    isLoading,
    isLoadingMore,
    hasMore,
    error,
    loadInitial,
    loadMore,
  } = usePaginatedList<NotificationItem>({
    limit: NOTIFICATIONS_PAGE_SIZE,
    fetchPage: fetchNotificationsPage,
    getKey,
    mapError,
  });

  useEffect(() => {
    if (open) {
      void loadInitial();
    }
  }, [open, loadInitial]);

  const handleMarkRead = async (id: string) => {
    try {
      await apiRequest(`/api/v1/notifications/${id}/read`, { method: "PATCH" });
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
        className="min-h-[44px] min-w-[44px] flex items-center justify-center p-2 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-lg transition-colors motion-reduce:transition-none relative"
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

          {error && (
            <Alert variant="warning" className="mb-2 text-xs">
              {error}
            </Alert>
          )}

          {isLoading ? (
            <LoadingSkeleton lines={2} />
          ) : items.length === 0 ? (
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

              {hasMore && (
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={() => void loadMore()}
                  className="w-full py-2 rounded-xl border border-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 motion-reduce:transition-none"
                >
                  {isLoadingMore
                    ? COPY_VI.notifications.loadingMore
                    : COPY_VI.notifications.loadMore}
                </button>
              )}
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
