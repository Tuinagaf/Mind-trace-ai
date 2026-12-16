"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  Bell,
  Calendar,
  CheckCheck,
  ChevronRight,
  Crown,
  MessageSquare,
  ShieldAlert,
  UserCheck,
  UserPlus,
} from "lucide-react";
import { apiClient, apiRequest } from "@/lib/apiClient";
import { usePaginatedList } from "@/lib/usePaginatedList";
import { useSpace } from "@/components/layout/SpaceContext";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { cn, formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../shared/copy/vi";

export interface NotificationItem {
  id: string;
  title: string;
  message: string;
  notification_type: string;
  action_url?: string;
  action_label?: string;
  category?: string;
  priority?: string;
  is_read: boolean;
  created_at: string | null;
}

export const NOTIFICATIONS_REFRESH_EVENT = "mt:notifications-refresh";
const NOTIFICATIONS_PAGE_SIZE = 20;
const POLL_INTERVAL_MS = 30000;

function resolveNotificationTarget(item: NotificationItem, activeSpace: string): string {
  const base = item.action_url || "/dashboard";
  if (base === "/consultation-chat" && activeSpace === "expert") {
    return "/professional/messages";
  }
  return base;
}

function renderCategoryIcon(category?: string) {
  switch (category) {
    case "appointment":
    case "reminder":
      return <Calendar className="w-4 h-4 text-primary shrink-0" />;
    case "message":
      return <MessageSquare className="w-4 h-4 text-primary shrink-0" />;
    case "social":
      return <UserPlus className="w-4 h-4 text-primary shrink-0" />;
    case "admin_expert":
    case "expert":
      return <UserCheck className="w-4 h-4 text-primary shrink-0" />;
    case "admin_appeal":
    case "admin_report":
      return <ShieldAlert className="w-4 h-4 text-accent shrink-0" />;
    case "vip":
      return <Crown className="w-4 h-4 text-primary shrink-0" />;
    default:
      return <Bell className="w-4 h-4 text-primary shrink-0" />;
  }
}

export function NotificationBell() {
  const { activeSpace } = useSpace();
  const [open, setOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [markingAll, setMarkingAll] = useState(false);

  const fetchNotificationsPage = useCallback(async (limit: number, offset: number) => {
    const data = await apiRequest<{
      items: NotificationItem[];
      unread_count: number;
    }>(`/api/v1/notifications?limit=${limit}&offset=${offset}`);
    setUnreadCount(data.unread_count ?? 0);
    return data.items ?? [];
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const client = apiClient;
      if (!client || typeof client.get !== "function") return;
      const data = await client.get<{
        items: NotificationItem[];
        unread_count: number;
      }>("/api/v1/notifications?limit=1&offset=0");
      if (data && typeof data.unread_count === "number") {
        setUnreadCount(data.unread_count);
      }
    } catch {
      // Bỏ qua khi chưa đăng nhập, mock một phần, hoặc lỗi mạng tạm thời
    }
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
    void refreshUnreadCount();
    const timer = setInterval(() => {
      void refreshUnreadCount();
    }, POLL_INTERVAL_MS);
    const onFocusOrRefresh = () => {
      void refreshUnreadCount();
      if (open) {
        void loadInitial();
      }
    };
    window.addEventListener("focus", onFocusOrRefresh);
    window.addEventListener(NOTIFICATIONS_REFRESH_EVENT, onFocusOrRefresh);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", onFocusOrRefresh);
      window.removeEventListener(NOTIFICATIONS_REFRESH_EVENT, onFocusOrRefresh);
    };
  }, [activeSpace, open, refreshUnreadCount, loadInitial]);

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

  const handleMarkAllRead = async () => {
    if (markingAll || unreadCount === 0) return;
    setMarkingAll(true);
    try {
      await apiRequest("/api/v1/notifications/read-all", { method: "POST" });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Bỏ qua lỗi mạng tạm thời
    } finally {
      setMarkingAll(false);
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
          <span
            data-testid="notification-unread-badge"
            className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-accent text-white text-[10px] font-bold flex items-center justify-center ring-2 ring-surface"
          >
            {unreadCount > 9 ? "9+" : unreadCount}
          </span>
        )}
      </button>

      {open &&
        (() => {
          const panel = (
            <Card className="fixed left-3 right-3 top-16 sm:left-auto sm:right-4 lg:right-8 sm:w-[400px] max-w-[calc(100vw-1.5rem)] max-h-[calc(100dvh-5rem)] flex flex-col p-3.5 z-50 shadow-xl">
              <div className="flex items-center justify-between pb-2.5 border-b border-border mb-2.5 gap-2 shrink-0">
                <span className="text-sm font-bold text-ink">
                  {COPY_VI.notifications.title}
                  {unreadCount > 0 ? ` (${unreadCount})` : ""}
                </span>
                {unreadCount > 0 && (
                  <button
                    type="button"
                    disabled={markingAll}
                    onClick={handleMarkAllRead}
                    className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    <CheckCheck className="w-3.5 h-3.5" />
                    <span>Đánh dấu đã đọc hết</span>
                  </button>
                )}
              </div>

              {error && (
                <Alert variant="warning" className="mb-2 text-xs shrink-0">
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
                <div className="space-y-2 flex-1 min-h-0 max-h-96 overflow-y-auto pr-0.5">
              {items.map((n) => {
                const href = resolveNotificationTarget(n, activeSpace);
                return (
                  <div
                    key={n.id}
                    className={cn(
                      "rounded-2xl border p-3 transition-colors text-left space-y-1.5",
                      n.is_read
                        ? "bg-surface-muted/50 border-border hover:border-primary/35"
                        : "bg-primary/5 border-primary/30 hover:border-primary/60"
                    )}
                  >
                    <Link
                      href={href}
                      onClick={() => {
                        if (!n.is_read) {
                          void handleMarkRead(n.id);
                        }
                        setOpen(false);
                      }}
                      className="flex items-start gap-2.5 group"
                    >
                      <div className="w-8 h-8 rounded-xl bg-surface border border-border flex items-center justify-center shrink-0 mt-0.5">
                        {renderCategoryIcon(n.category)}
                      </div>
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-xs font-bold text-ink group-hover:text-primary transition-colors line-clamp-1">
                            {n.title}
                          </p>
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-primary shrink-0" />
                          )}
                        </div>
                        <p className="text-xs text-ink-muted leading-relaxed">{n.message}</p>
                        <div className="flex items-center justify-between gap-2 pt-1">
                          <span className="text-[11px] font-semibold text-primary inline-flex items-center gap-0.5 group-hover:underline">
                            <span>{n.action_label || "Xem chi tiết"}</span>
                            <ChevronRight className="w-3 h-3" />
                          </span>
                          {n.created_at && (
                            <span className="text-[10px] text-ink-muted">
                              {formatDateVi(n.created_at)}
                            </span>
                          )}
                        </div>
                      </div>
                    </Link>

                    {!n.is_read && (
                      <div className="pl-10">
                        <button
                          type="button"
                          onClick={() => void handleMarkRead(n.id)}
                          className="text-[11px] text-ink-muted hover:text-primary hover:underline"
                        >
                          {COPY_VI.notifications.markRead}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}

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
          );
          return typeof document !== "undefined" ? createPortal(panel, document.body) : panel;
        })()}
    </div>
  );
}
