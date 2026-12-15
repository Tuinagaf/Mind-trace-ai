"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coffee,
  Compass,
  Moon,
  PlayCircle,
  Sparkles,
  Sun,
  Sunrise,
  Video,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import type {
  WellnessActivity,
  WellnessMultiHorizonRoadmap,
  WellnessRoadmapSlotItem,
} from "@/lib/wellnessApi";

interface MultiHorizonRoadmapSectionProps {
  roadmap: WellnessMultiHorizonRoadmap;
  busy?: boolean;
  onOpenExercise: (activity: WellnessActivity) => void;
  onCompleteItem: (activityId: string) => void;
}

const SLOT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  morning: Sunrise,
  midday: Sun,
  evening: Moon,
};

export function MultiHorizonRoadmapSection({
  roadmap,
  busy = false,
  onOpenExercise,
  onCompleteItem,
}: MultiHorizonRoadmapSectionProps) {
  const [horizon, setHorizon] = useState<"day" | "week" | "month">("day");
  const { overall, readiness } = roadmap;

  const pctDay =
    roadmap.day.total_count > 0
      ? Math.round((roadmap.day.completed_count / roadmap.day.total_count) * 100)
      : 0;

  return (
    <section className="space-y-4">
      {/* Header Summary Card: Overall Score + Horizon Switcher */}
      <Card className="p-5 sm:p-6 space-y-4 border-primary/25 bg-surface">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--sage-soft)] text-primary">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Lộ trình Đa khung thời gian</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-surface-muted border border-border text-ink">
                Điểm tổng thể: <strong className="text-primary">{overall.score}/100</strong>
              </span>
              <span className="text-xs font-semibold text-primary">
                • {overall.band_label_vi}
              </span>
            </div>
            <p className="text-xs sm:text-sm text-ink-muted leading-relaxed">
              {overall.guidance_vi}
            </p>
          </div>

          {/* Day / Week / Month Segmented Switcher */}
          <div className="inline-flex items-center p-1 rounded-2xl bg-surface-muted border border-border self-start shrink-0">
            {(
              [
                { k: "day", label: "Hôm nay (Sáng/Trưa/Tối)", icon: Sun },
                { k: "week", label: "Theo Tuần", icon: CalendarDays },
                { k: "month", label: "Theo Tháng", icon: Calendar },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              const active = horizon === tab.k;
              return (
                <button
                  key={tab.k}
                  type="button"
                  onClick={() => setHorizon(tab.k)}
                  className={`min-h-[36px] px-3 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
                    active
                      ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 shrink-0" />
                  <span className="whitespace-nowrap">{tab.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Data Readiness Strip (shows missing steps if < min_required_score) */}
        {!readiness.is_ready && readiness.missing_steps.length > 0 && (
          <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Compass className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span>
                  Độ đầy đủ dữ liệu tạo lộ trình: {readiness.score}/{readiness.min_required_score} điểm tối thiểu
                </span>
              </div>
              <span className="text-[11px] font-semibold text-ink-muted">
                Hoàn thành 1–2 bước nhẹ để AI cá nhân hóa sâu hơn
              </span>
            </div>
            <p className="text-xs text-ink-muted">{readiness.summary_vi}</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {readiness.missing_steps.slice(0, 3).map((step) => (
                <Link
                  key={step.id}
                  href={step.web_route}
                  className="rounded-xl border border-border bg-surface p-3 hover:border-primary/50 transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-ink truncate">{step.title}</p>
                    <p className="text-[11px] text-ink-muted truncate mt-0.5">{step.cta_label}</p>
                  </div>
                  <ArrowRight className="w-4 h-4 text-primary shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* HORIZON 1: DAY — Sáng / Trưa – Chiều / Tối */}
        {horizon === "day" && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-ink-muted">
                Tiến độ Sáng · Trưa · Tối hôm nay ({roadmap.day.completed_count}/{roadmap.day.total_count} hoạt động)
              </span>
              <span className="font-bold text-primary">{pctDay}%</span>
            </div>
            <div className="h-2 w-full rounded-full bg-surface-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all duration-300"
                style={{ width: `${pctDay}%` }}
              />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {roadmap.day.slots.map((slot) => {
                const Icon = SLOT_ICONS[slot.key] || Sun;
                return (
                  <div
                    key={slot.key}
                    className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                      slot.is_current
                        ? "border-primary/50 bg-[var(--sage-soft)]/35 shadow-xs"
                        : "border-border bg-surface-muted/45"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <div
                          className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                            slot.is_current
                              ? "bg-primary text-[var(--primary-foreground)]"
                              : "bg-surface border border-border text-primary"
                          }`}
                        >
                          <Icon className="w-4 h-4" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm font-bold text-ink truncate">
                              {slot.label_vi}
                            </h3>
                            {slot.is_current && (
                              <span className="px-1.5 py-0.5 rounded-full bg-primary text-[var(--primary-foreground)] text-[9.5px] font-bold shrink-0">
                                Hiện tại
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-ink-muted">{slot.window_vi}</p>
                        </div>
                      </div>
                      <span className="text-[11px] font-bold text-primary shrink-0">
                        {slot.completed_count}/{slot.total_count}
                      </span>
                    </div>

                    <p className="text-[11.5px] text-ink-muted">{slot.theme_vi}</p>

                    <div className="space-y-2.5">
                      {slot.items.map((item: WellnessRoadmapSlotItem) => {
                        const isDone = item.status === "completed";
                        const isLifestyle = item.kind === "lifestyle";
                        return (
                          <div
                            key={`${slot.key}-${item.id}`}
                            className={`rounded-xl border p-3 space-y-2 transition-all ${
                              isDone
                                ? "border-primary/35 bg-primary/5 opacity-85"
                                : "border-border bg-surface hover:border-primary/40"
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  isLifestyle
                                    ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                    : "bg-[var(--sage-soft)] text-primary"
                                }`}
                              >
                                {isLifestyle ? (
                                  <>
                                    <Coffee className="w-3 h-3" />
                                    <span>Đời thường</span>
                                  </>
                                ) : (
                                  <>
                                    <Video className="w-3 h-3" />
                                    <span>Bài tập</span>
                                  </>
                                )}
                              </span>
                              <span className="inline-flex items-center gap-1 text-[10.5px] font-semibold text-ink-muted shrink-0">
                                <Clock className="w-3 h-3" /> {item.duration_minutes}p
                              </span>
                            </div>

                            <h4
                              className={`text-xs sm:text-[13px] font-bold leading-snug ${
                                isDone ? "line-through text-ink-muted" : "text-ink"
                              }`}
                            >
                              {item.title}
                            </h4>
                            <p className="text-[11px] text-ink-muted line-clamp-2 leading-relaxed">
                              {item.short_description || item.description_vi}
                            </p>

                            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                              {!isLifestyle && (
                                <button
                                  type="button"
                                  onClick={() => onOpenExercise(item)}
                                  className="min-h-[32px] px-2.5 py-1 rounded-lg border border-primary/35 bg-surface text-primary text-[11px] font-bold hover:bg-primary/10 inline-flex items-center gap-1"
                                >
                                  <PlayCircle className="w-3.5 h-3.5" />
                                  <span>Mở tập</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={busy || isDone}
                                onClick={() => onCompleteItem(item.id)}
                                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-[11px] font-bold inline-flex items-center gap-1 transition-opacity ${
                                  isDone
                                    ? "bg-primary/15 text-primary cursor-default"
                                    : "bg-primary text-[var(--primary-foreground)] hover:opacity-90 disabled:opacity-50"
                                }`}
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>{isDone ? "Đã hoàn thành" : "Đánh dấu xong"}</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* HORIZON 2: WEEK — 7 ngày Thứ 2 -> Chủ nhật */}
        {horizon === "week" && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
            {roadmap.week.days.map((d) => (
              <div
                key={d.local_day}
                className={`rounded-2xl border p-3 space-y-2 ${
                  d.is_today
                    ? "border-primary bg-[var(--sage-soft)]/45 ring-1 ring-primary/30"
                    : d.is_past
                      ? "border-border bg-surface-muted/40 opacity-80"
                      : "border-border bg-surface"
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-extrabold text-ink">{d.day_label_vi}</span>
                  {d.is_today && (
                    <span className="px-1.5 py-0.5 rounded-full bg-primary text-[var(--primary-foreground)] text-[9.5px] font-bold">
                      Hôm nay
                    </span>
                  )}
                </div>
                <p className="text-[11px] font-semibold text-primary leading-snug">
                  {d.focus_vi}
                </p>
                <div className="space-y-1.5 text-[10.5px] text-ink-muted pt-1 border-t border-border/60">
                  <p className="line-clamp-2">
                    <strong className="text-ink">Sáng:</strong> {d.morning_hint}
                  </p>
                  <p className="line-clamp-2">
                    <strong className="text-ink">Trưa:</strong> {d.midday_hint}
                  </p>
                  <p className="line-clamp-2">
                    <strong className="text-ink">Tối:</strong> {d.evening_hint}
                  </p>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* HORIZON 3: MONTH — 4 tuần tiến triển */}
        {horizon === "month" && (
          <div className="space-y-3">
            <p className="text-xs font-bold text-primary">
              Kế hoạch nhịp sinh học {roadmap.month.month_label_vi}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {roadmap.month.weeks.map((wk) => (
                <div
                  key={wk.week_number}
                  className={`rounded-2xl border p-4 space-y-2 ${
                    wk.is_current
                      ? "border-primary/50 bg-[var(--sage-soft)]/35"
                      : "border-border bg-surface-muted/40"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs sm:text-sm font-bold text-ink">{wk.title_vi}</h4>
                    {wk.is_current && (
                      <span className="px-2 py-0.5 rounded-full bg-primary text-[var(--primary-foreground)] text-[10px] font-bold shrink-0">
                        Tuần hiện tại
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted leading-relaxed">{wk.goal_vi}</p>
                  <p className="text-[11px] font-semibold text-primary">
                    Nhịp đề xuất: {wk.rhythm_vi}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}
      </Card>
    </section>
  );
}
