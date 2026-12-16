"use client";

import React, { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckCircle2,
  Clock,
  Play,
  Pause,
  RotateCcw,
  Sparkles,
  Users,
  Video,
  X,
  Plus,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import type { WellnessActivity } from "@/lib/wellnessApi";

export function extractYoutubeId(rawUrl?: string | null): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    let host = parsed.hostname.toLowerCase();
    if (host.startsWith("www.")) host = host.slice(4);
    if (host === "youtu.be") {
      const id = parsed.pathname.replace(/^\/+/, "").split("/")[0];
      return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
    }
    if (host === "youtube.com" || host === "m.youtube.com" || host === "youtube-nocookie.com") {
      if (parsed.pathname === "/watch") {
        const id = parsed.searchParams.get("v") || "";
        return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
      }
      for (const prefix of ["/embed/", "/shorts/", "/live/"]) {
        if (parsed.pathname.startsWith(prefix)) {
          const id = parsed.pathname.slice(prefix.length).split("/")[0];
          return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function getYoutubeEmbedUrl(rawUrl?: string | null): string | null {
  const id = extractYoutubeId(rawUrl);
  if (!id) return null;
  return `https://www.youtube-nocookie.com/embed/${id}?rel=0&modestbranding=1`;
}

export const WELLNESS_CATEGORY_LABELS: Record<string, string> = {
  breathing: "Hô hấp & Dịu nhịp tim",
  grounding: "Neo cảm giác & Chánh niệm",
  sleep_hygiene: "Giấc ngủ & Nhịp sinh học",
  gentle_movement: "Vận động nhẹ phục hồi",
  focus_study: "Tập trung & Giảm áp lực",
  reflection: "Chiêm nghiệm & Tự trắc ẩn",
  rest_social: "Nghỉ ngơi & Kết nối",
};

interface ExercisePracticeModalProps {
  activity: WellnessActivity | null;
  onClose: () => void;
  onComplete?: (activityId: string) => void | Promise<void>;
  onAddToToday?: (activityId: string) => void | Promise<void>;
  busy?: boolean;
  isCompleted?: boolean;
}

export function ExercisePracticeModal({
  activity,
  onClose,
  onComplete,
  onAddToToday,
  busy = false,
  isCompleted = false,
}: ExercisePracticeModalProps) {
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [timerRunning, setTimerRunning] = useState(false);

  const totalSeconds = Math.max(60, (activity?.duration_minutes || 5) * 60);

  useEffect(() => {
    if (!activity) return;
    setCheckedSteps({});
    setSecondsLeft(Math.max(60, (activity.duration_minutes || 5) * 60));
    setTimerRunning(false);
  }, [activity?.id, activity?.duration_minutes]);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setTimerRunning(false);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  useEffect(() => {
    if (!activity || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [activity]);

  const embedUrl = useMemo(() => getYoutubeEmbedUrl(activity?.video_url), [activity?.video_url]);

  if (!activity) return null;

  const steps = Array.isArray(activity.guide_steps) ? activity.guide_steps : [];
  const audiences = Array.isArray(activity.target_audiences) ? activity.target_audiences : [];
  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const formattedTimer = `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;

  const modalNode = (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 backdrop-blur-xs p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={activity.title}
    >
      <div className="relative w-full max-w-2xl max-h-[90dvh] overflow-y-auto rounded-3xl border border-border bg-surface shadow-2xl p-4 sm:p-7 space-y-5">
        <div className="flex items-start justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary border border-primary/25 px-2.5 py-0.5 text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5" />
                {WELLNESS_CATEGORY_LABELS[activity.category] || activity.category}
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted text-ink-muted border border-border px-2.5 py-0.5 text-xs font-semibold">
                <Clock className="w-3.5 h-3.5" />
                {activity.duration_minutes} phút
              </span>
              {embedUrl && (
                <span className="inline-flex items-center gap-1 rounded-full bg-surface-muted text-primary border border-primary/25 px-2.5 py-0.5 text-xs font-semibold">
                  <Video className="w-3.5 h-3.5" />
                  Có video hướng dẫn
                </span>
              )}
            </div>
            <h2 className="text-xl font-extrabold text-ink leading-snug">{activity.title}</h2>
            <p className="text-sm text-ink-muted leading-relaxed">
              {activity.description_vi || activity.short_description}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng chi tiết bài tập"
            className="min-h-[40px] min-w-[40px] rounded-xl border border-border bg-surface-muted text-ink-muted hover:text-ink flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {audiences.length > 0 && (
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1 text-xs font-semibold text-ink-muted">
              <Users className="w-3.5 h-3.5 text-primary" /> Phù hợp cho:
            </span>
            {audiences.map((aud) => (
              <span
                key={aud}
                className="rounded-lg border border-border bg-surface-muted px-2.5 py-0.5 text-xs font-medium text-ink"
              >
                {aud}
              </span>
            ))}
          </div>
        )}

        {/* Embedded YouTube Player */}
        {embedUrl && (
          <div className="space-y-2">
            <p className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
              <Video className="w-4 h-4" /> Video hướng dẫn thực hành trực tiếp
            </p>
            <div className="overflow-hidden rounded-2xl border border-border bg-surface-muted aspect-video">
              <iframe
                src={embedUrl}
                title={`Video hướng dẫn: ${activity.title}`}
                className="w-full h-full"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
              />
            </div>
          </div>
        )}

        {/* Interactive Practice Timer */}
        <div className="rounded-2xl border border-border bg-surface-muted/70 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5">
            <p className="text-xs font-semibold text-ink-muted">Đồng hồ đồng hành thực hành</p>
            <p className="text-2xl font-extrabold text-ink tabular-nums">{formattedTimer}</p>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTimerRunning((r) => !r)}
              className="min-h-[40px] px-3.5 text-xs inline-flex items-center gap-1.5"
            >
              {timerRunning ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              <span>{timerRunning ? "Tạm dừng" : "Bắt đầu tập"}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setTimerRunning(false);
                setSecondsLeft(totalSeconds);
              }}
              className="min-h-[40px] px-3 text-xs border border-border inline-flex items-center gap-1"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Đặt lại</span>
            </Button>
          </div>
        </div>

        {/* Step-by-step instructions */}
        {steps.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-sm font-bold text-ink">Các bước thực hành chi tiết</h3>
            <ol className="space-y-2">
              {steps.map((step, idx) => {
                const done = Boolean(checkedSteps[idx]);
                return (
                  <li key={idx}>
                    <button
                      type="button"
                      onClick={() =>
                        setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }))
                      }
                      className={`w-full text-left flex items-start gap-3 rounded-2xl border p-3.5 transition-colors motion-reduce:transition-none ${
                        done
                          ? "border-primary/40 bg-primary/10 text-ink"
                          : "border-border bg-surface-muted/50 text-ink hover:border-primary/40"
                      }`}
                    >
                      <span
                        className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                          done
                            ? "bg-primary text-white"
                            : "bg-surface border border-border text-ink-muted"
                        }`}
                      >
                        {done ? "✓" : idx + 1}
                      </span>
                      <span className={`text-sm leading-relaxed ${done ? "line-through opacity-75" : ""}`}>
                        {step}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 border-t border-border pt-4">
          <Button type="button" variant="ghost" onClick={onClose} className="min-h-[44px] px-4 border border-border">
            Đóng
          </Button>
          {onAddToToday && (
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => void onAddToToday(activity.id)}
              className="min-h-[44px] px-4 inline-flex items-center gap-1.5"
            >
              <Plus className="w-4 h-4" />
              <span>Thêm vào lộ trình hôm nay</span>
            </Button>
          )}
          {onComplete && (
            <Button
              type="button"
              variant="primary"
              disabled={busy || isCompleted}
              onClick={() => void onComplete(activity.id)}
              className="min-h-[44px] px-5 inline-flex items-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>{isCompleted ? "Đã hoàn thành hôm nay" : "Hoàn thành bài tập"}</span>
            </Button>
          )}
        </div>
      </div>
    </div>
  );

  if (typeof document !== "undefined") {
    return createPortal(modalNode, document.body);
  }
  return modalNode;
}
