"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Bell, BellRing, Clock, MessageSquare } from "lucide-react";
import { Card } from "@/components/ui/Card";
import {
  formatCountdownVi,
  getUpcomingReminders,
  type UpcomingReminderItem,
} from "@/lib/remindersApi";
import { COPY_VI } from "../../../../shared/copy/vi";

export function UpcomingReminderBanner() {
  const c = COPY_VI.appointmentsFlow;
  const [reminders, setReminders] = useState<UpcomingReminderItem[]>([]);
  const [permission, setPermission] = useState<string>("default");

  useEffect(() => {
    if (typeof window !== "undefined" && "Notification" in window) {
      setPermission(window.Notification.permission);
    }
    let active = true;
    async function load() {
      try {
        const res = await getUpcomingReminders();
        if (active) setReminders(res.reminders);
      } catch {
        // Non-blocking banner
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  const handleEnableBrowserNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    try {
      const result = await window.Notification.requestPermission();
      setPermission(result);
      if (result === "granted" && reminders.length > 0) {
        const nextApt = reminders[0];
        new window.Notification(
          nextApt.window === "1h" ? c.reminderBannerTitle1h : c.reminderBannerTitle24h,
          {
            body: `${formatCountdownVi(nextApt.minutes_until)} • ${nextApt.scheduled_time}`,
          }
        );
      }
    } catch {
      // Ignore browser permission error
    }
  };

  if (reminders.length === 0) return null;

  const nextApt = reminders[0];
  const isUrgent = nextApt.window === "1h";

  return (
    <Card className="p-4 sm:p-5 border-primary/40 bg-primary/5 space-y-3">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary/15 border border-primary/30 flex items-center justify-center shrink-0">
            <BellRing className="w-4 h-4 text-primary" />
          </div>
          <div className="space-y-1">
            <p className="text-xs font-bold text-primary">
              {isUrgent ? c.reminderBannerTitle1h : c.reminderBannerTitle24h}
            </p>
            <p className="text-xs text-ink font-semibold">
              {nextApt.peer_title} — {nextApt.scheduled_time}
            </p>
            <p className="text-[11px] text-ink-muted inline-flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>{formatCountdownVi(nextApt.minutes_until)}</span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/consultation-chat"
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-white hover:opacity-95 transition-opacity motion-reduce:transition-none"
          >
            <MessageSquare className="w-3.5 h-3.5" />
            <span>{c.reminderOpenChatBtn}</span>
          </Link>

          {typeof window !== "undefined" && "Notification" in window && (
            <button
              type="button"
              onClick={() => void handleEnableBrowserNotifications()}
              disabled={permission === "granted" || permission === "denied"}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface border border-border text-ink hover:border-primary disabled:opacity-60 transition-colors motion-reduce:transition-none"
            >
              <Bell className="w-3.5 h-3.5 text-primary" />
              <span>
                {permission === "granted"
                  ? c.reminderBrowserEnabledLabel
                  : permission === "denied"
                    ? c.reminderBrowserDeniedLabel
                    : c.reminderEnableBrowserBtn}
              </span>
            </button>
          )}
        </div>
      </div>
    </Card>
  );
}
