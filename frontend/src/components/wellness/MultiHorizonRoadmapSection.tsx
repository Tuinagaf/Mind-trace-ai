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
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Sun,
  Sunrise,
  TrendingDown,
  TrendingUp,
  Video,
  Wand2,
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
  onSwapItem?: (activityId: string) => void;
  onAddSuggestedExercise?: (
    activityId: string,
    preferredSlot?: "morning" | "midday" | "evening"
  ) => void;
  onCustomizeByPrompt?: (prompt: string) => Promise<void>;
}

const SLOT_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  morning: Sunrise,
  midday: Sun,
  evening: Moon,
};

const QUICK_PROMPTS = [
  "Đổi buổi tối sang bài tập nhẹ giúp dễ ngủ hơn",
  "Buổi trưa mình bận họp, giảm còn bài ngắn 3 phút",
  "Thêm bài thở giảm lo âu và khởi động buổi sáng",
  "Hôm nay hơi mệt, chuyển cả 3 buổi sang nhịp thật nhẹ nhàng",
];

function sourceBadgeLabel(item: WellnessRoadmapSlotItem): string {
  if (item.kind === "lifestyle" || item.source === "lifestyle") return "Đời thường";
  if (item.source === "user_added") return "Bạn thêm";
  if (item.source === "ai_prompt") return "AI tùy chỉnh";
  return "AI chọn";
}

export function MultiHorizonRoadmapSection({
  roadmap,
  busy = false,
  onOpenExercise,
  onCompleteItem,
  onSwapItem,
  onAddSuggestedExercise,
  onCustomizeByPrompt,
}: MultiHorizonRoadmapSectionProps) {
  const [horizon, setHorizon] = useState<"day" | "week" | "month">("day");
  const [promptInput, setPromptInput] = useState("");
  const [customizing, setCustomizing] = useState(false);

  const { overall, readiness, weekly_calibration: weeklyCal } = roadmap;
  const outsideSuggestions = roadmap.suggested_outside_roadmap || [];

  const pctDay =
    roadmap.day.total_count > 0
      ? Math.round((roadmap.day.completed_count / roadmap.day.total_count) * 100)
      : 0;

  const handleSubmitPrompt = async (e?: React.FormEvent, preset?: string) => {
    if (e) e.preventDefault();
    const text = (preset ?? promptInput).trim();
    if (!text || !onCustomizeByPrompt || customizing) return;
    setCustomizing(true);
    try {
      await onCustomizeByPrompt(text);
      setPromptInput("");
    } finally {
      setCustomizing(false);
    }
  };

  return (
    <section className="space-y-5">
      {/* Header Summary Card: Overall Score + Horizon Switcher */}
      <Card className="p-5 sm:p-6 space-y-5 border-primary/25 bg-surface">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5 min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold bg-[var(--sage-soft)] text-primary">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Lộ trình AI Đa khung thời gian</span>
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
          <div className="flex flex-wrap sm:inline-flex items-center p-1 rounded-2xl bg-surface-muted border border-border self-start w-full sm:w-auto max-w-full gap-1 sm:gap-0">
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
                  className={`min-h-[36px] flex-1 sm:flex-initial justify-center px-2.5 sm:px-3 py-1 rounded-xl text-xs font-bold inline-flex items-center gap-1.5 transition-all ${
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

        {/* 2 Mốc AI Tự Điều Chỉnh Hàng Tuần */}
        {weeklyCal && (
          <div className="rounded-2xl border border-border bg-surface-muted/55 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-ink">
                <Sparkles className="w-4 h-4 text-primary shrink-0" />
                <span>2 mốc AI tự điều chỉnh lộ trình mỗi {weeklyCal.interval_days} ngày</span>
                <span className="px-2 py-0.5 rounded-full bg-surface border border-border text-[11px] font-semibold text-ink-muted">
                  Mốc tạo lịch: <strong className="text-ink">{weeklyCal.baseline_score}/100</strong>
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-[11px] font-bold">
                  Chênh lệch hiện tại: {weeklyCal.delta >= 0 ? `+${weeklyCal.delta}` : weeklyCal.delta} điểm
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              <div className="rounded-xl border border-amber-500/35 bg-surface p-3 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0 mt-0.5">
                  <TrendingDown className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink">
                    Mốc thấp: ≤ {weeklyCal.drop_target_score}/100 (giảm ≥ {Math.abs(weeklyCal.drop_threshold_delta)} điểm)
                  </p>
                  <p className="text-[11px] text-ink-muted leading-relaxed mt-0.5">
                    AI tự hạ tải sang chế độ Phục hồi nhẹ nhàng với các bài thở &amp; nghỉ ngơi ngắn 2–5 phút.
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-primary/35 bg-surface p-3 flex items-start gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-[var(--sage-soft)] text-primary flex items-center justify-center shrink-0 mt-0.5">
                  <TrendingUp className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold text-ink">
                    Mốc cao: ≥ {weeklyCal.rise_target_score}/100 (tăng ≥ +{weeklyCal.rise_threshold_delta} điểm)
                  </p>
                  <p className="text-[11px] text-ink-muted leading-relaxed mt-0.5">
                    AI tự nâng cấp sang chế độ Duy trì &amp; Phát triển bền vững với bài tập sâu hơn.
                  </p>
                </div>
              </div>
            </div>

            {weeklyCal.last_adjustment?.summary_vi && (
              <div className="rounded-xl border border-primary/35 bg-[var(--sage-soft)]/50 px-3.5 py-2.5 text-xs text-ink leading-relaxed">
                <strong className="text-primary">Cập nhật tự động gần nhất:</strong>{" "}
                {weeklyCal.last_adjustment.summary_vi}
              </div>
            )}
          </div>
        )}

        {/* Tùy chỉnh lộ trình bằng câu lệnh AI (Prompt) */}
        {onCustomizeByPrompt && (
          <div className="rounded-2xl border border-primary/30 bg-[var(--sage-soft)]/25 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold text-ink">
                <Wand2 className="w-4 h-4 text-primary shrink-0" />
                <span>Sửa lộ trình bằng câu lệnh AI (Prompt)</span>
              </div>
              <span className="text-[11px] text-ink-muted">
                AI tự chọn lại bài tập phù hợp nhất vào đúng buổi Sáng · Trưa · Tối
              </span>
            </div>

            <form onSubmit={(e) => void handleSubmitPrompt(e)} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={promptInput}
                onChange={(e) => setPromptInput(e.target.value)}
                disabled={busy || customizing}
                placeholder="VD: Đổi buổi tối sang bài dễ ngủ, buổi trưa mình bận họp chỉ để bài 3 phút..."
                className="flex-1 min-w-0 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs sm:text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
              />
              <button
                type="submit"
                disabled={busy || customizing || !promptInput.trim()}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-bold inline-flex items-center justify-center gap-1.5 hover:opacity-90 disabled:opacity-50 shrink-0"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{customizing ? "AI đang xếp lại..." : "AI sửa lộ trình"}</span>
              </button>
            </form>

            <div className="flex flex-wrap gap-1.5">
              {QUICK_PROMPTS.map((q) => (
                <button
                  key={q}
                  type="button"
                  disabled={busy || customizing}
                  onClick={() => void handleSubmitPrompt(undefined, q)}
                  className="px-2.5 py-1 rounded-full border border-border bg-surface hover:border-primary/50 text-[11px] font-medium text-ink-muted hover:text-ink transition-colors disabled:opacity-50"
                >
                  ✦ {q}
                </button>
              ))}
            </div>

            {roadmap.last_prompt_customization?.explanation_vi && (
              <p className="text-[11.5px] text-primary font-medium leading-relaxed">
                ✓ {roadmap.last_prompt_customization.explanation_vi}
              </p>
            )}
          </div>
        )}

        {/* Data Readiness Strip */}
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

        {/* HORIZON 1: DAY — Sáng / Trưa – Chiều / Tối với ảnh minh họa */}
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

                    <div className="space-y-3">
                      {slot.items.map((item: WellnessRoadmapSlotItem) => {
                        const isDone = item.status === "completed";
                        const isLifestyle = item.kind === "lifestyle";
                        return (
                          <div
                            key={`${slot.key}-${item.id}`}
                            className={`rounded-xl border overflow-hidden transition-all ${
                              isDone
                                ? "border-primary/35 bg-primary/5 opacity-90"
                                : "border-border bg-surface hover:border-primary/45 shadow-xs"
                            }`}
                          >
                            {/* Ảnh minh họa trực quan cho từng mục trong Sáng / Trưa / Tối */}
                            <div className="relative h-28 w-full bg-surface-muted overflow-hidden">
                              {item.image_url ? (
                                // eslint-disable-next-line @next/next/no-img-element
                                <img
                                  src={item.image_url}
                                  alt={item.title}
                                  loading="lazy"
                                  className="h-full w-full object-cover transition-transform duration-300 hover:scale-105"
                                />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center bg-[var(--sage-soft)]">
                                  <Icon className="w-8 h-8 text-primary/60" />
                                </div>
                              )}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                              <div className="absolute top-2 left-2 flex items-center gap-1.5">
                                <span
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold backdrop-blur-sm ${
                                    isLifestyle
                                      ? "bg-amber-500/90 text-white"
                                      : "bg-primary/90 text-white"
                                  }`}
                                >
                                  {isLifestyle ? (
                                    <Coffee className="w-2.5 h-2.5" />
                                  ) : (
                                    <Video className="w-2.5 h-2.5" />
                                  )}
                                  <span>{sourceBadgeLabel(item)}</span>
                                </span>
                              </div>
                              <div className="absolute bottom-2 right-2">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-bold backdrop-blur-sm">
                                  <Clock className="w-2.5 h-2.5" />
                                  {item.duration_minutes} phút
                                </span>
                              </div>
                            </div>

                            <div className="p-3 space-y-2">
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

                              <div className="flex flex-wrap items-center gap-1.5 pt-1">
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
                                  <span>{isDone ? "Đã xong" : "Hoàn thành"}</span>
                                </button>
                                {!isLifestyle && !isDone && onSwapItem && (
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => onSwapItem(item.id)}
                                    title="Đổi sang bài tập khác"
                                    className="min-h-[32px] px-2 py-1 rounded-lg border border-border text-ink-muted hover:text-ink text-[11px] font-semibold inline-flex items-center gap-1"
                                  >
                                    <RefreshCw className="w-3 h-3" />
                                    <span>Đổi</span>
                                  </button>
                                )}
                              </div>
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

      {/* Bài tập gợi ý thêm (ngoài lộ trình AI) — tự xếp đúng buổi Sáng / Trưa / Tối khi bấm thêm */}
      {outsideSuggestions.length > 0 && (
        <Card className="p-5 sm:p-6 space-y-4 border-border bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-0.5">
              <h3 className="text-sm sm:text-base font-bold text-ink flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" />
                <span>Bài tập gợi ý thêm (ngoài lộ trình AI)</span>
              </h3>
              <p className="text-xs text-ink-muted">
                Khi bạn bấm thêm, hệ thống sẽ tự động xếp bài vào đúng nhóm Sáng, Trưa – Chiều hoặc Tối phù hợp nhất.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {outsideSuggestions.map((rec) => (
              <div
                key={`outside-${rec.id}`}
                className="rounded-2xl border border-border bg-surface-muted/35 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  <div className="relative h-28 w-full bg-surface-muted overflow-hidden">
                    {rec.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={rec.image_url}
                        alt={rec.title}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                    ) : null}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                    {rec.recommended_slot_label_vi && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full bg-surface/90 text-ink text-[10px] font-bold backdrop-blur-sm">
                        Phù hợp: {rec.recommended_slot_label_vi}
                      </span>
                    )}
                    <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-bold">
                      {rec.duration_minutes} phút
                    </span>
                  </div>
                  <div className="p-3.5 space-y-1.5">
                    <h4 className="text-sm font-bold text-ink leading-snug line-clamp-2">
                      {rec.title}
                    </h4>
                    <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                      {rec.short_description || rec.description_vi}
                    </p>
                  </div>
                </div>

                <div className="px-3.5 pb-3.5 flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onOpenExercise(rec)}
                    className="flex-1 min-w-[115px] min-h-[40px] px-2.5 py-1.5 rounded-xl border border-border bg-surface text-xs font-bold text-ink hover:border-primary/45 inline-flex items-center justify-center gap-1"
                  >
                    <PlayCircle className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>Xem &amp; Tập</span>
                  </button>
                  {onAddSuggestedExercise && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        onAddSuggestedExercise(rec.id, rec.recommended_slot)
                      }
                      className="flex-1 min-w-[130px] min-h-[40px] px-2.5 py-1.5 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-bold hover:opacity-90 disabled:opacity-50 inline-flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5 shrink-0" />
                      <span>Thêm vào lộ trình</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </Card>
      )}
    </section>
  );
}
