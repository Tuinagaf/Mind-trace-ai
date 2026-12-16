"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BatteryLow,
  BookOpen,
  BotMessageSquare,
  Calendar,
  CheckCircle2,
  Clock,
  HeartHandshake,
  History,
  PauseCircle,
  PlayCircle,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  Video,
  XCircle,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  ExercisePracticeModal,
  WELLNESS_CATEGORY_LABELS,
} from "@/components/wellness/ExercisePracticeModal";
import { MultiHorizonRoadmapSection } from "@/components/wellness/MultiHorizonRoadmapSection";
import {
  activateLowEnergyMode,
  addWellnessActivityToToday,
  customizeWellnessRoadmapByPrompt,
  getWellnessPlan,
  listWellnessVersions,
  pauseWellnessPlan,
  proposeMonthlyReview,
  proposeWeeklyReview,
  recordWellnessActivityFeedback,
  resolveWellnessAdjustment,
  resumeWellnessPlan,
  submitWellnessDailyCheckin,
  upsertWellnessBaseline,
  type WellnessActivity,
  type WellnessOverview,
  type WellnessVersionItem,
} from "@/lib/wellnessApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

type ActiveTab = "today" | "library" | "baseline" | "reviews" | "versions";

const FOCUS_OPTIONS = [
  { key: "calm_mind", label: COPY_VI.wellnessPlan.focusCalmMind },
  { key: "sleep_rest", label: COPY_VI.wellnessPlan.focusSleepRest },
  { key: "daily_rhythm", label: COPY_VI.wellnessPlan.focusDailyRhythm },
  { key: "emotional_clarity", label: COPY_VI.wellnessPlan.focusEmotionalClarity },
  { key: "social_connection", label: COPY_VI.wellnessPlan.focusSocialConnection },
] as const;

const LEGACY_EXERCISE_ALIASES: Record<string, string[]> = {
  "ex-breath-446": ["breath_446", "4-4-6"],
  "ex-grounding-54321": ["grounding_54321", "5-4-3-2-1"],
  "ex-sleep-winddown": ["breath_478_sleep", "4-7-8"],
  "ex-thought-reframe": ["priority_one_small_step", "nhận diện", "tái khung"],
};

export default function WellnessPlanPage() {
  const c = COPY_VI.wellnessPlan;
  const searchParams = useSearchParams();
  const exerciseQueryId = (searchParams?.get("exercise") || "").trim();
  const tabQuery = (searchParams?.get("tab") || "").trim();

  const [overview, setOverview] = useState<WellnessOverview | null>(null);
  const [versions, setVersions] = useState<WellnessVersionItem[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("today");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [activeExercise, setActiveExercise] = useState<WellnessActivity | null>(null);
  const [celebration, setCelebration] = useState<{
    outcome: "completed" | "skipped";
    encouragement_vi: string;
    completed_today_count: number;
    next_recommendations: WellnessActivity[];
  } | null>(null);
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryCategory, setLibraryCategory] = useState("all");

  // Daily check-in form state
  const [moodScore, setMoodScore] = useState(3);
  const [moodLabel, setMoodLabel] = useState("Bình thường");
  const [energyLevel, setEnergyLevel] = useState(3);
  const [availableMinutes, setAvailableMinutes] = useState(10);
  const [checkinNote, setCheckinNote] = useState("");

  // Baseline form state
  const [focusAreas, setFocusAreas] = useState<string[]>(["calm_mind", "daily_rhythm"]);
  const [dailyTimeMinutes, setDailyTimeMinutes] = useState(10);
  const [preferredPace, setPreferredPace] = useState<"ultra_gentle" | "gentle" | "moderate">("gentle");
  const [personalNote, setPersonalNote] = useState("");

  const syncBaselineFromOverview = useCallback((data: WellnessOverview) => {
    const np = data.plan?.needs_profile;
    if (np?.focus_areas && np.focus_areas.length > 0) {
      setFocusAreas(np.focus_areas);
    }
    if (typeof np?.daily_time_minutes === "number") {
      setDailyTimeMinutes(np.daily_time_minutes);
    }
    if (
      np?.preferred_pace === "ultra_gentle" ||
      np?.preferred_pace === "gentle" ||
      np?.preferred_pace === "moderate"
    ) {
      setPreferredPace(np.preferred_pace);
    }
    if (typeof np?.personal_note === "string") {
      setPersonalNote(np.personal_note);
    }
  }, []);

  const loadPlan = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await getWellnessPlan();
      setOverview(data);
      syncBaselineFromOverview(data);
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setLoading(false);
    }
  }, [c.loadError, syncBaselineFromOverview]);

  const loadVersions = useCallback(async () => {
    try {
      const res = await listWellnessVersions(20);
      setVersions(res.items || []);
    } catch {
      // Non-blocking
    }
  }, []);

  useEffect(() => {
    void loadPlan();
  }, [loadPlan]);

  useEffect(() => {
    if (
      tabQuery === "today" ||
      tabQuery === "library" ||
      tabQuery === "baseline" ||
      tabQuery === "reviews" ||
      tabQuery === "versions"
    ) {
      setActiveTab(tabQuery);
    }
  }, [tabQuery]);

  useEffect(() => {
    if (!overview || !exerciseQueryId) return;
    const allItems = [
      ...overview.activity_library,
      ...overview.daily_plan.activities,
    ];
    const aliases = LEGACY_EXERCISE_ALIASES[exerciseQueryId.toLowerCase()] || [];
    const found =
      allItems.find((a) => a.id === exerciseQueryId) ||
      allItems.find((a) => aliases.includes(a.id)) ||
      allItems.find((a) =>
        aliases.some((kw) => a.title.toLowerCase().includes(kw.toLowerCase()))
      );
    if (found) {
      if (
        tabQuery === "library" ||
        overview.activity_library.some((a) => a.id === found.id)
      ) {
        setActiveTab("library");
      }
      setActiveExercise(found);
    }
  }, [overview, exerciseQueryId, tabQuery]);

  useEffect(() => {
    if (activeTab === "versions") {
      void loadVersions();
    }
  }, [activeTab, loadVersions]);

  const handleDailyCheckin = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await submitWellnessDailyCheckin({
        mood_score: moodScore,
        mood_label: moodLabel.trim() || "Bình thường",
        energy_level: energyLevel,
        available_minutes: availableMinutes,
        note: checkinNote.trim() || undefined,
        wants_adjustment: true,
      });
      setNoticeMsg(res.message_vi);
      setCheckinNote("");
      await loadPlan();
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const handleResolveAdjustment = async (adjId: string, action: "apply" | "keep_current") => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await resolveWellnessAdjustment(adjId, { action });
      setOverview(res.overview);
      syncBaselineFromOverview(res.overview);
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const handleActivityFeedback = async (
    activityId: string,
    outcome: "completed" | "skipped" | "swapped"
  ) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await recordWellnessActivityFeedback(activityId, {
        outcome,
        fit_rating: outcome === "completed" ? "helpful" : "neutral",
      });
      if (res?.overview) {
        setOverview(res.overview);
        syncBaselineFromOverview(res.overview);
      } else {
        await loadPlan();
      }
      setActiveExercise(null);
      if (outcome === "swapped") {
        setNoticeMsg(
          res?.swapped_to?.title
            ? `Đã đổi sang bài tập phù hợp hơn: "${res.swapped_to.title}".`
            : "Đã đổi sang một bài tập khác phù hợp với năng lượng hôm nay của bạn."
        );
      } else {
        setCelebration({
          outcome,
          encouragement_vi:
            res?.encouragement_vi ||
            (outcome === "completed"
              ? "Tuyệt vời! Bạn vừa hoàn thành xong một bước tự chăm sóc rất đáng khen."
              : "Không sao cả — bạn có thể chọn một bài tập nhẹ hơn phù hợp với nhịp hôm nay nhé."),
          completed_today_count: res?.completed_today_count ?? 1,
          next_recommendations: Array.isArray(res?.next_recommendations) ? res.next_recommendations : [],
        });
      }
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const handleAddActivityToToday = async (
    activityId: string,
    openAfter = false,
    preferredSlot?: "morning" | "midday" | "evening"
  ) => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await addWellnessActivityToToday(activityId, preferredSlot);
      if (res?.overview) {
        setOverview(res.overview);
        syncBaselineFromOverview(res.overview);
      }
      setNoticeMsg(res.message_vi);
      setActiveTab("today");
      if (openAfter && res?.added_activity) {
        setActiveExercise(res.added_activity);
      }
    } catch {
      setErrorMsg("Không thể thêm bài tập vào lộ trình hôm nay lúc này.");
    } finally {
      setBusy(false);
    }
  };

  const handleCustomizeRoadmapByPrompt = async (prompt: string) => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await customizeWellnessRoadmapByPrompt(prompt);
      if (res?.overview) {
        setOverview(res.overview);
        syncBaselineFromOverview(res.overview);
      }
      setNoticeMsg(res.explanation_vi || res.message_vi);
    } catch {
      setErrorMsg("Không thể tùy chỉnh lộ trình bằng câu lệnh AI lúc này. Bạn thử lại nhé.");
    } finally {
      setBusy(false);
    }
  };

  const handleLowEnergy = async () => {
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await activateLowEnergyMode();
      setNoticeMsg(res.message_vi);
      setOverview(res.overview);
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePause = async () => {
    if (!overview) return;
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res =
        overview.plan.status === "paused"
          ? await resumeWellnessPlan()
          : await pauseWellnessPlan();
      setNoticeMsg(res.message_vi);
      setOverview(res.overview);
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveBaseline = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const updated = await upsertWellnessBaseline({
        focus_areas: focusAreas.length > 0 ? focusAreas : ["calm_mind"],
        daily_time_minutes: dailyTimeMinutes,
        preferred_pace: preferredPace,
        personal_note: personalNote.trim() || undefined,
      });
      setOverview(updated);
      syncBaselineFromOverview(updated);
      setActiveTab("today");
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const handleProposeReview = async (kind: "weekly" | "monthly") => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res =
        kind === "weekly"
          ? await proposeWeeklyReview(focusAreas)
          : await proposeMonthlyReview(focusAreas);
      setOverview(res.overview);
      setActiveTab("today");
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setBusy(false);
    }
  };

  const toggleFocusArea = (key: string) => {
    setFocusAreas((prev) =>
      prev.includes(key) ? prev.filter((item) => item !== key) : [...prev, key]
    );
  };

  if (loading && !overview) {
    return (
      <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
        <LoadingSkeleton lines={4} />
        <LoadingSkeleton lines={6} />
      </main>
    );
  }

  const isPaused = overview?.plan.status === "paused";
  const isLowEnergy = overview?.daily_plan.status === "low_energy_rest";
  const safety = overview?.safety;

  return (
    <div className="mx-auto max-w-5xl space-y-6 py-2 sm:py-4 pb-12">
      {/* Header & Action Toolbar (synced with live workers.dev calm layout) */}
      <header className="space-y-5 border-b border-border pb-6">
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <BrandLogo size="sm" showGlow />
            <div className="space-y-1">
              <p className="text-xs font-bold uppercase tracking-wider text-primary">
                LỘ TRÌNH TỰ CHĂM SÓC THÍCH ỨNG
              </p>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
                {c.pageTitle}
              </h1>
              <p className="text-sm text-ink-muted leading-relaxed">{c.pageSubtitle}</p>
            </div>
          </div>

          {overview && (
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-[var(--sage-soft)] text-primary border border-primary/25 text-xs font-semibold shrink-0 self-start whitespace-nowrap">
              <span>
                {isPaused
                  ? c.statusPaused
                  : isLowEnergy
                    ? c.statusLowEnergy
                    : c.statusActive}
              </span>
              <span>•</span>
              <span>
                {c.versionPrefix}
                {overview.plan.current_version}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            type="button"
            variant="secondary"
            disabled={busy}
            onClick={handleLowEnergy}
            aria-pressed={isLowEnergy}
            className={`min-h-[44px] flex items-center gap-2 rounded-xl text-sm transition-all motion-reduce:transition-none ${
              isLowEnergy
                ? "bg-sky-600 text-white border border-sky-600 shadow-md ring-2 ring-sky-400/40 hover:bg-sky-700"
                : "bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-500/25 hover:bg-sky-500/25"
            }`}
          >
            <BatteryLow className="w-4 h-4" />
            <span>{isLowEnergy ? `${c.lowEnergyBtn} (Đang bật)` : c.lowEnergyBtn}</span>
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={busy}
            onClick={() => setActiveTab("baseline")}
            className="min-h-[44px] flex items-center gap-2 rounded-xl text-sm motion-reduce:transition-none"
          >
            <Sliders className="w-4 h-4" />
            <span>Điều chỉnh kế hoạch</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            disabled={busy}
            onClick={handleTogglePause}
            aria-pressed={isPaused}
            className={`min-h-[44px] flex items-center gap-2 rounded-xl text-sm transition-all motion-reduce:transition-none ${
              isPaused
                ? "bg-amber-600 text-white border border-amber-600 shadow-md ring-2 ring-amber-400/40 hover:bg-amber-700"
                : "bg-[var(--sage-soft)]/70 border border-primary/25 text-primary hover:bg-[var(--sage-soft)]"
            }`}
          >
            {isPaused ? (
              <PlayCircle className="w-4 h-4 text-white" />
            ) : (
              <PauseCircle className="w-4 h-4 text-primary" />
            )}
            <span>{isPaused ? c.resumeBtn : c.pauseBtn}</span>
          </Button>
          <Link
            href="/companion"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-raised border border-border text-sm font-medium text-ink hover:border-primary inline-flex items-center gap-2 transition-colors motion-reduce:transition-none"
          >
            <BotMessageSquare className="w-4 h-4 text-primary" />
            <span>Trò chuyện với AI</span>
          </Link>
          <Link
            href="/experts"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-raised border border-border text-sm font-medium text-ink hover:border-primary inline-flex items-center gap-2 transition-colors motion-reduce:transition-none"
          >
            <HeartHandshake className="w-4 h-4 text-primary" />
            <span>Tìm chuyên gia</span>
          </Link>
          <Link
            href="/support-centers"
            className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-raised border border-border text-sm font-medium text-ink hover:border-primary inline-flex items-center gap-2 transition-colors motion-reduce:transition-none"
          >
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span>Cơ sở hỗ trợ tâm lý</span>
          </Link>
        </div>
      </header>

      {/* Non-diagnostic disclaimer */}
      {overview?.disclaimer_vi && (
        <Alert variant="info" className="text-sm leading-relaxed">
          {overview.disclaimer_vi}
        </Alert>
      )}

      {/* Safety Engine Banner */}
      {safety && (safety.is_crisis || safety.encourage_professional) && (
        <Alert
          variant={safety.is_crisis ? "crisis" : "warning"}
          className="space-y-3"
        >
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
            <div className="space-y-1">
              {safety.is_crisis && (
                <p className="text-xs font-bold">{c.crisisBannerTitle}</p>
              )}
              <p className="text-xs leading-relaxed">{safety.message_vi}</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <Link
              href="/experts"
              className="min-h-[44px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-opacity hover:opacity-90 motion-reduce:transition-none"
            >
              <HeartHandshake className="w-4 h-4" />
              <span>{c.encourageExpertBtn}</span>
            </Link>
          </div>
        </Alert>
      )}

      {/* Multi-signal transparent decision card (Đợt 2) */}
      {overview?.signal_decision && (
        <Card className="p-6 space-y-4 border-primary/25 bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-primary shrink-0" />
              <span>{c.signalCardTitle}</span>
            </h2>
            <Link
              href="/settings"
              className="text-xs font-semibold text-primary hover:underline whitespace-nowrap"
            >
              {c.signalManageConsentLink}
            </Link>
          </div>

          <p className="text-sm text-ink leading-relaxed">
            {overview.signal_decision.reason_vi}
          </p>

          {overview.signal_decision.signals_used.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-ink-muted">
                {c.signalSourcesLabel}
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {overview.signal_decision.signals_used.map((sig) => (
                  <div
                    key={sig.source}
                    className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs leading-relaxed"
                  >
                    <span className="font-bold text-ink">{sig.label_vi}: </span>
                    <span className="text-ink-muted">{sig.summary_vi}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {overview.signal_decision.preferred_categories.length > 0 && (
            <p className="text-xs text-ink-muted">
              <strong className="text-ink">{c.signalPreferredLabel}</strong>{" "}
              {overview.signal_decision.preferred_categories.join(", ")}
            </p>
          )}

          {overview.signal_decision.recommend_expert && (
            <div className="pt-1">
              <Link
                href={`/experts?topic=${encodeURIComponent("Căng thẳng")}&reason=${encodeURIComponent(
                  overview.signal_decision.reason_vi
                )}`}
                className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold inline-flex items-center gap-2 transition-opacity hover:opacity-90 motion-reduce:transition-none"
              >
                <HeartHandshake className="w-4 h-4" />
                <span>{c.encourageExpertBtn}</span>
              </Link>
            </div>
          )}
        </Card>
      )}

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {/* Tab Navigation */}
      <nav className="flex flex-wrap items-center gap-2.5 border-b border-border pb-4">
        {(
          [
            { id: "today", label: c.tabToday, icon: Sparkles },
            { id: "library", label: `Thư viện bài tập (${overview?.activity_library?.length ?? 24})`, icon: BookOpen },
            { id: "baseline", label: c.tabBaseline, icon: Sliders },
            { id: "reviews", label: c.tabReviews, icon: Calendar },
            { id: "versions", label: c.tabVersions, icon: History },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-colors motion-reduce:transition-none ${
                isActive
                  ? "bg-primary text-white shadow-sm"
                  : "bg-surface text-ink-muted border border-border hover:bg-surface-muted hover:text-ink"
              }`}
            >
              <Icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Smooth keyed tab transition */}
      <div key={activeTab} className="tab-panel-enter space-y-6">
      {/* TAB 1: TODAY */}
      {activeTab === "today" && overview && (
        <div className="space-y-6">
          {/* Multi-Horizon Sáng / Trưa / Tối • Ngày / Tuần / Tháng Roadmap + Prompt AI + 2 Mốc Tuần + Bài gợi ý ngoài lộ trình */}
          {overview.roadmap && (
            <MultiHorizonRoadmapSection
              roadmap={overview.roadmap}
              busy={busy}
              onOpenExercise={(act) => setActiveExercise(act)}
              onCompleteItem={(actId) => void handleActivityFeedback(actId, "completed")}
              onSwapItem={(actId) => void handleActivityFeedback(actId, "swapped")}
              onAddSuggestedExercise={(actId, slot) =>
                void handleAddActivityToToday(actId, false, slot)
              }
              onCustomizeByPrompt={handleCustomizeRoadmapByPrompt}
            />
          )}

          {/* Pending Adjustment Confirmation Cards */}
          {overview.pending_adjustments.length > 0 && (
            <section className="space-y-3">
              <h2 className="text-sm font-bold text-ink">{c.pendingTitle}</h2>
              {overview.pending_adjustments.map((adj) => (
                <Card key={adj.id} className="p-5 space-y-3 border-primary/40">
                  <p className="text-xs text-ink leading-relaxed">{adj.reason_vi}</p>
                  {adj.reflection_prompt_vi && (
                    <p className="text-xs italic text-ink-muted bg-surface-muted p-3 rounded-xl border border-border">
                      &ldquo;{adj.reflection_prompt_vi}&rdquo;
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => handleResolveAdjustment(adj.id, "apply")}
                      className="min-h-[44px] motion-reduce:transition-none"
                    >
                      {c.applyBtn}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => handleResolveAdjustment(adj.id, "keep_current")}
                      className="min-h-[44px] motion-reduce:transition-none"
                    >
                      {c.keepBtn}
                    </Button>
                  </div>
                </Card>
              ))}
            </section>
          )}

          {/* Encouragement & Next Recommendations Banner after completing/skipping */}
          {celebration && (
            <Card className="p-6 space-y-4 border-primary/40 bg-primary/5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1.5">
                  <div className="inline-flex items-center gap-2 text-xs font-bold text-primary">
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {celebration.outcome === "completed"
                        ? `Chúc mừng bạn đã hoàn thành! (${celebration.completed_today_count} hoạt động hôm nay)`
                        : "Lắng nghe nhịp độ của bạn"}
                    </span>
                  </div>
                  <p className="text-sm font-medium text-ink leading-relaxed">
                    {celebration.encouragement_vi}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setCelebration(null)}
                  className="text-xs font-semibold text-ink-muted hover:text-ink"
                >
                  Đóng
                </button>
              </div>

              {celebration.next_recommendations.length > 0 && (
                <div className="space-y-2.5 pt-2 border-t border-border">
                  <p className="text-xs font-bold text-ink">
                    Gợi ý hoạt động tiếp theo phù hợp với bạn:
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                    {celebration.next_recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="rounded-2xl border border-border bg-surface p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                            <span className="font-semibold text-primary">
                              {WELLNESS_CATEGORY_LABELS[rec.category] || rec.category}
                            </span>
                            <span>{rec.duration_minutes} phút</span>
                          </div>
                          <h4 className="text-sm font-bold text-ink leading-snug">{rec.title}</h4>
                          <p className="text-xs text-ink-muted line-clamp-2">
                            {rec.description_vi || rec.short_description}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <Button
                            type="button"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => setActiveExercise(rec)}
                            className="min-h-[36px] px-3 text-xs flex-1"
                          >
                            Xem & Tập
                          </Button>
                          <Button
                            type="button"
                            variant="primary"
                            disabled={busy}
                            onClick={() => void handleAddActivityToToday(rec.id, false)}
                            className="min-h-[36px] px-3 text-xs flex-1"
                          >
                            + Thêm hôm nay
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </Card>
          )}

          {/* Today's Progress Summary Bar */}
          {(() => {
            const totalActs = overview.daily_plan.activities.length;
            const doneActs = overview.daily_plan.activities.filter(
              (a) => a.status === "completed"
            ).length;
            const doneMinutes = overview.daily_plan.activities
              .filter((a) => a.status === "completed")
              .reduce((sum, a) => sum + (a.duration_minutes || 0), 0);
            const pct = totalActs > 0 ? Math.round((doneActs / totalActs) * 100) : 0;
            const allDone = totalActs > 0 && doneActs >= totalActs;
            return (
              <Card
                className={`p-5 md:p-6 space-y-3.5 transition-all ${
                  allDone ? "border-primary/50 bg-primary/5" : ""
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-bold text-ink">
                        {allDone
                          ? "🎉 Xuất sắc! Bạn đã hoàn thành toàn bộ lộ trình hôm nay"
                          : "Tiến độ chăm sóc hôm nay"}
                      </span>
                      <span className="text-xs font-extrabold px-2.5 py-0.5 rounded-full bg-primary/15 text-primary">
                        {pct}%
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {doneActs}/{totalActs} bài tập đã hoàn thành
                      {doneMinutes > 0 ? ` • ${doneMinutes} phút thực hành cho bản thân` : ""}
                      {overview.daily_plan.status === "low_energy_rest"
                        ? " • Đang ở chế độ Năng lượng thấp dịu nhẹ"
                        : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant={allDone ? "primary" : "secondary"}
                      onClick={() => setActiveTab("library")}
                      className="min-h-[38px] px-3.5 text-xs flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{allDone ? "Chọn thêm bài tập tự chọn" : "Thêm bài từ thư viện"}</span>
                    </Button>
                  </div>
                </div>
                <div className="h-2.5 w-full rounded-full bg-surface-muted overflow-hidden border border-border/60">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-500 ease-out"
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </Card>
            );
          })()}

          {/* Legacy Today Activities Grid — only shown if roadmap payload is unavailable */}
          {!overview.roadmap && (
          <section className="space-y-4">
            <h2 className="text-base font-bold text-ink">{c.todayActivitiesTitle}</h2>
            {overview.daily_plan.activities.length === 0 ? (
              <EmptyState
                title={c.emptyActivitiesTitle}
                description={c.emptyActivitiesDesc}
              />
            ) : (
              <div
                className={
                  overview.daily_plan.activities.length === 1
                    ? "grid grid-cols-1 gap-5"
                    : "grid grid-cols-1 md:grid-cols-2 gap-5"
                }
              >
                {overview.daily_plan.activities.map((act) => {
                  const isDone = act.status === "completed";
                  const isSkipped = act.status === "skipped";
                  return (
                    <Card
                      key={act.id}
                      className={`p-6 flex flex-col justify-between gap-5 ${
                        isDone ? "border-primary/40 bg-primary/5" : ""
                      }`}
                    >
                      <div className="space-y-2.5">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="space-y-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-muted text-primary border border-border">
                                {WELLNESS_CATEGORY_LABELS[act.category] || act.category}
                              </span>
                              {isDone && (
                                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/30">
                                  ✓ Đã hoàn thành
                                </span>
                              )}
                              {isSkipped && (
                                <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-muted text-ink-muted border border-border">
                                  Đã bỏ qua
                                </span>
                              )}
                              {act.video_url && (
                                <span className="inline-flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-primary border border-primary/25">
                                  <Video className="w-3 h-3" /> Video
                                </span>
                              )}
                            </div>
                            <h3 className="text-base font-bold text-ink leading-snug">
                              {act.title}
                            </h3>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-surface-muted text-primary border border-border shrink-0 whitespace-nowrap">
                            <Clock className="w-3.5 h-3.5" />
                            {act.duration_minutes} {c.durationSuffix}
                          </span>
                        </div>
                        <p className="text-sm text-ink-muted leading-relaxed">
                          {act.description_vi || act.short_description}
                        </p>
                        {(act.target_audiences || []).length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-0.5">
                            {(act.target_audiences || []).slice(0, 3).map((aud) => (
                              <span
                                key={aud}
                                className="rounded-md bg-surface-muted border border-border px-2 py-0.5 text-[11px] text-ink-muted"
                              >
                                {aud}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2.5 pt-4 border-t border-border">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setActiveExercise(act)}
                          className="min-h-[42px] px-4 flex items-center gap-1.5 text-sm motion-reduce:transition-none"
                        >
                          <Video className="w-4 h-4 text-primary" />
                          <span>Chi tiết & Video</span>
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={busy || isDone}
                          onClick={() => handleActivityFeedback(act.id, "completed")}
                          className="min-h-[42px] px-4 flex items-center gap-1.5 text-sm motion-reduce:transition-none"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                          <span>{isDone ? "Đã xong" : c.completeBtn}</span>
                        </Button>
                        {!isDone && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => handleActivityFeedback(act.id, "swapped")}
                              className="min-h-[42px] px-3.5 flex items-center gap-1.5 border border-border text-sm motion-reduce:transition-none"
                            >
                              <RefreshCw className="w-4 h-4 text-primary" />
                              <span>Đổi bài khác</span>
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => handleActivityFeedback(act.id, "skipped")}
                              className="min-h-[42px] px-3.5 flex items-center gap-1.5 border border-border text-sm motion-reduce:transition-none"
                            >
                              <XCircle className="w-4 h-4" />
                              <span>{c.skipBtn}</span>
                            </Button>
                          </>
                        )}
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
          )}

          {/* Time-of-Day Adaptive Recommendations Strip */}
          {overview.time_context &&
            overview.time_context.recommended_activities?.length > 0 && (
              <Card className="p-5 md:p-6 space-y-4 border-primary/25 bg-surface-raised">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide px-2.5 py-0.5 rounded-full bg-primary/10 text-primary">
                      <Sparkles className="w-3.5 h-3.5" />
                      {overview.time_context.label_vi} ({overview.time_context.window_vi})
                    </span>
                    <h2 className="text-base font-bold text-ink">
                      {overview.time_context.headline_vi}
                    </h2>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {overview.time_context.rationale_vi}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => {
                      setLibraryCategory("now");
                      setActiveTab("library");
                    }}
                    className="min-h-[36px] px-3.5 text-xs shrink-0"
                  >
                    Xem kho bài phù hợp lúc này →
                  </Button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {overview.time_context.recommended_activities.slice(0, 3).map((rec) => (
                    <div
                      key={`tod-${rec.id}`}
                      className="rounded-2xl border border-border bg-surface p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2 text-[11px] text-ink-muted">
                          <span className="font-semibold text-primary">
                            {WELLNESS_CATEGORY_LABELS[rec.category] || rec.category}
                          </span>
                          <span>{rec.duration_minutes} phút</span>
                        </div>
                        <h3 className="text-sm font-bold text-ink leading-snug">{rec.title}</h3>
                        <p className="text-xs text-ink-muted line-clamp-2">
                          {rec.description_vi || rec.short_description}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={busy}
                          onClick={() => setActiveExercise(rec)}
                          className="min-h-[36px] px-3 text-xs flex-1"
                        >
                          Xem & Tập
                        </Button>
                        <Button
                          type="button"
                          variant="primary"
                          disabled={busy}
                          onClick={() => void handleAddActivityToToday(rec.id, false)}
                          className="min-h-[36px] px-3 text-xs flex-1"
                        >
                          + Thêm hôm nay
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            )}

          {/* Daily Check-in Form */}
          <Card className="p-6 md:p-7 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <h2 className="text-base font-bold text-ink">{c.checkinTitle}</h2>
                <p className="text-sm text-ink-muted leading-relaxed">{c.checkinSubtitle}</p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: "Hơi quá tải", mood: 2, energy: 2, mins: 5 },
                  { label: "Mệt nhẹ", mood: 3, energy: 2, mins: 10 },
                  { label: "Ổn định", mood: 4, energy: 3, mins: 15 },
                  { label: "Tràn năng lượng", mood: 5, energy: 5, mins: 20 },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => {
                      setMoodScore(preset.mood);
                      setMoodLabel(preset.label);
                      setEnergyLevel(preset.energy);
                      setAvailableMinutes(preset.mins);
                    }}
                    className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                      moodLabel === preset.label && moodScore === preset.mood
                        ? "bg-primary/15 text-primary border-primary/40"
                        : "bg-surface-muted text-ink-muted border-border hover:border-primary/40 hover:text-ink"
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>
            <form onSubmit={handleDailyCheckin} className="space-y-5">
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                <div className="p-4 rounded-2xl bg-surface-muted/60 border border-border space-y-3">
                  <label className="text-sm font-semibold text-ink block">
                    {c.moodLabel}
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((score) => (
                      <button
                        key={score}
                        type="button"
                        onClick={() => setMoodScore(score)}
                        className={`h-11 min-h-[44px] rounded-xl text-sm font-bold border transition-colors motion-reduce:transition-none ${
                          moodScore === score
                            ? "bg-primary text-white border-primary shadow-sm"
                            : "bg-surface text-ink-muted border-border hover:border-primary hover:text-ink"
                        }`}
                      >
                        {score}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-surface-muted/60 border border-border space-y-3">
                  <label className="text-sm font-semibold text-ink block">
                    {c.energyLabel}
                  </label>
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 2, 3, 4, 5].map((lvl) => (
                      <button
                        key={lvl}
                        type="button"
                        onClick={() => setEnergyLevel(lvl)}
                        className={`h-11 min-h-[44px] rounded-xl text-sm font-bold border transition-colors motion-reduce:transition-none ${
                          energyLevel === lvl
                            ? "bg-primary text-white border-primary shadow-sm"
                            : "bg-surface text-ink-muted border-border hover:border-primary hover:text-ink"
                        }`}
                      >
                        {lvl}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-surface-muted/60 border border-border space-y-3 flex flex-col justify-between">
                  <label className="text-sm font-semibold text-ink block">
                    {c.minutesLabel}
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={60}
                    value={availableMinutes}
                    onChange={(e) => setAvailableMinutes(Number(e.target.value) || 10)}
                    className="w-full h-11 min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl px-4 text-sm font-medium text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-ink block">
                    {c.moodTextLabel}
                  </label>
                  <input
                    type="text"
                    value={moodLabel}
                    onChange={(e) => setMoodLabel(e.target.value)}
                    placeholder={c.moodTextPlaceholder}
                    className="w-full h-11 min-h-[44px] bg-surface-raised border border-[var(--border-strong)] rounded-xl px-4 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                  />
                </div>
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-ink block">
                    {c.noteLabel}
                  </label>
                  <input
                    type="text"
                    value={checkinNote}
                    onChange={(e) => setCheckinNote(e.target.value)}
                    placeholder={c.notePlaceholder}
                    className="w-full h-11 min-h-[44px] bg-surface-raised border border-[var(--border-strong)] rounded-xl px-4 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <Button
                  type="submit"
                  variant="primary"
                  disabled={busy}
                  className="min-h-[44px] motion-reduce:transition-none"
                >
                  {busy ? c.submittingBtn : c.submitCheckinBtn}
                </Button>
              </div>
            </form>
          </Card>
        </div>
      )}

      {/* TAB 1B: EXERCISE LIBRARY */}
      {activeTab === "library" && overview && (
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row gap-3 min-w-0">
            <input
              type="search"
              value={librarySearch}
              onChange={(e) => setLibrarySearch(e.target.value)}
              placeholder="Tìm bài tập theo chủ đề hoặc đối tượng (Sinh viên, Văn phòng, Mất ngủ, Lo âu...)"
              className="flex-1 min-w-0 min-h-[44px] rounded-xl border border-border bg-surface px-4 text-sm text-ink"
            />
            <select
              value={libraryCategory}
              onChange={(e) => setLibraryCategory(e.target.value)}
              className="w-full sm:w-auto max-w-full min-h-[44px] rounded-xl border border-border bg-surface px-3.5 text-sm text-ink"
            >
              <option value="all">Tất cả nhóm bài tập</option>
              {overview.time_context && (
                <option value="now">
                  ✦ Phù hợp với {overview.time_context.label_vi} lúc này
                </option>
              )}
              {Object.entries(WELLNESS_CATEGORY_LABELS).map(([k, lbl]) => (
                <option key={k} value={k}>
                  {lbl}
                </option>
              ))}
            </select>
          </div>

          {overview.time_context && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-4 py-3">
              <div className="space-y-0.5">
                <p className="text-xs font-bold text-primary">
                  ✦ Kho bài tập tự ưu tiên cho {overview.time_context.label_vi} ({overview.time_context.window_vi})
                </p>
                <p className="text-xs text-ink-muted">{overview.time_context.rationale_vi}</p>
              </div>
              <Button
                type="button"
                variant={libraryCategory === "now" ? "primary" : "secondary"}
                onClick={() =>
                  setLibraryCategory((prev) => (prev === "now" ? "all" : "now"))
                }
                className="min-h-[36px] px-3.5 text-xs shrink-0"
              >
                {libraryCategory === "now"
                  ? "Đang lọc: Phù hợp lúc này ✓"
                  : `Lọc bài cho ${overview.time_context.label_vi}`}
              </Button>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {[...(overview.activity_library || [])]
              .filter((item) => {
                if (libraryCategory === "now" && !item.recommended_for_now) return false;
                if (
                  libraryCategory !== "all" &&
                  libraryCategory !== "now" &&
                  item.category !== libraryCategory
                ) {
                  return false;
                }
                const q = librarySearch.trim().toLowerCase();
                if (!q) return true;
                return (
                  item.title.toLowerCase().includes(q) ||
                  (item.short_description || item.description_vi || "").toLowerCase().includes(q) ||
                  (item.target_audiences || []).some((a) => a.toLowerCase().includes(q))
                );
              })
              .sort(
                (a, b) =>
                  Number(b.time_match_priority || 0) - Number(a.time_match_priority || 0)
              )
              .map((item) => (
                <Card key={item.id} className="p-5 flex flex-col justify-between gap-4">
                  <div className="space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-muted text-primary border border-border">
                          {WELLNESS_CATEGORY_LABELS[item.category] || item.category}
                        </span>
                        {item.recommended_for_now && overview.time_context && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-primary/12 text-primary border border-primary/25">
                            ✦ Hợp {overview.time_context.label_vi.toLowerCase()}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 text-xs text-ink-muted">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5" /> {item.duration_minutes} phút
                        </span>
                        {item.video_url && (
                          <span className="inline-flex items-center gap-1 text-primary font-semibold">
                            <Video className="w-3.5 h-3.5" /> Video
                          </span>
                        )}
                      </div>
                    </div>
                    <h3 className="text-base font-bold text-ink leading-snug">{item.title}</h3>
                    <p className="text-xs text-ink-muted leading-relaxed">
                      {item.description_vi || item.short_description}
                    </p>
                    {(item.target_audiences || []).length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {(item.target_audiences || []).map((aud) => (
                          <span
                            key={aud}
                            className="rounded-md bg-surface-muted border border-border px-2 py-0.5 text-[11px] text-ink"
                          >
                            {aud}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border">
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busy}
                      onClick={() => setActiveExercise(item)}
                      className="min-h-[40px] px-3.5 text-xs flex-1 inline-flex items-center justify-center gap-1.5"
                    >
                      <Video className="w-3.5 h-3.5 text-primary" />
                      <span>Xem hướng dẫn & Tập</span>
                    </Button>
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busy}
                      onClick={() => void handleAddActivityToToday(item.id, false)}
                      className="min-h-[40px] px-3.5 text-xs flex-1 inline-flex items-center justify-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Thêm vào hôm nay</span>
                    </Button>
                  </div>
                </Card>
              ))}
          </div>
        </section>
      )}

      {/* TAB 2: BASELINE */}
      {activeTab === "baseline" && (
        <Card className="p-6 space-y-5">
          <div>
            <h2 className="text-sm font-bold text-ink">{c.baselineTitle}</h2>
            <p className="text-xs text-ink-muted mt-0.5">{c.baselineSubtitle}</p>
          </div>
          <form onSubmit={handleSaveBaseline} className="space-y-4">
            <div>
              <p className="text-xs font-medium text-ink-muted mb-2">{c.focusAreasLabel}</p>
              <div className="flex flex-wrap gap-2">
                {FOCUS_OPTIONS.map((opt) => {
                  const selected = focusAreas.includes(opt.key);
                  return (
                    <button
                      key={opt.key}
                      type="button"
                      onClick={() => toggleFocusArea(opt.key)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                        selected
                          ? "bg-primary text-white border-primary"
                          : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="text-xs font-medium text-ink-muted block mb-1.5">
                  {c.minutesLabel}
                </label>
                <input
                  type="number"
                  min={3}
                  max={60}
                  value={dailyTimeMinutes}
                  onChange={(e) => setDailyTimeMinutes(Number(e.target.value) || 10)}
                  className="w-full min-h-[44px] bg-surface-raised border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>

              <div>
                <label className="text-xs font-medium text-ink-muted block mb-1.5">
                  {c.paceLabel}
                </label>
                <select
                  value={preferredPace}
                  onChange={(e) =>
                    setPreferredPace(e.target.value as "ultra_gentle" | "gentle" | "moderate")
                  }
                  className="w-full min-h-[44px] bg-surface-raised border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                >
                  <option value="ultra_gentle">{c.paceUltraGentle}</option>
                  <option value="gentle">{c.paceGentle}</option>
                  <option value="moderate">{c.paceModerate}</option>
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-medium text-ink-muted block mb-1.5">
                {c.noteLabel}
              </label>
              <textarea
                rows={3}
                value={personalNote}
                onChange={(e) => setPersonalNote(e.target.value)}
                placeholder={c.notePlaceholder}
                className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl p-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none resize-none"
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                disabled={busy}
                className="min-h-[44px] motion-reduce:transition-none"
              >
                {busy ? c.submittingBtn : c.saveBaselineBtn}
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* TAB 3: WEEKLY & MONTHLY REVIEWS */}
      {activeTab === "reviews" && overview && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Card className="p-6 space-y-4">
            <h2 className="text-sm font-bold text-ink">{c.weeklyTitle}</h2>
            {overview.weekly_review?.summary_vi && (
              <p className="text-xs text-ink-muted leading-relaxed">
                {overview.weekly_review.summary_vi}
              </p>
            )}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink">{c.weeklyGoalsTitle}</p>
              {overview.plan.weekly_goals.map((g) => (
                <div key={g.id} className="p-3 rounded-xl bg-surface-muted border border-border text-xs text-ink">
                  {g.title}
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => handleProposeReview("weekly")}
              className="min-h-[44px] motion-reduce:transition-none"
            >
              {c.proposeWeeklyBtn}
            </Button>
          </Card>

          <Card className="p-6 space-y-4">
            <h2 className="text-sm font-bold text-ink">{c.monthlyTitle}</h2>
            {overview.monthly_review?.summary_vi && (
              <p className="text-xs text-ink-muted leading-relaxed">
                {overview.monthly_review.summary_vi}
              </p>
            )}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink">{c.monthlyGoalsTitle}</p>
              {overview.plan.monthly_goals.map((g) => (
                <div key={g.id} className="p-3 rounded-xl bg-surface-muted border border-border text-xs text-ink">
                  {g.title}
                </div>
              ))}
            </div>
            <Button
              type="button"
              variant="secondary"
              disabled={busy}
              onClick={() => handleProposeReview("monthly")}
              className="min-h-[44px] motion-reduce:transition-none"
            >
              {c.proposeMonthlyBtn}
            </Button>
          </Card>
        </div>
      )}

      {/* TAB 4: VERSION HISTORY */}
      {activeTab === "versions" && (
        <Card className="p-6 space-y-4">
          <h2 className="text-sm font-bold text-ink">{c.versionsTitle}</h2>
          {versions.length === 0 ? (
            <EmptyState
              title={c.emptyVersionsTitle}
              description={c.emptyVersionsDesc}
            />
          ) : (
            <ul className="space-y-2.5">
              {versions.map((v) => (
                <li
                  key={v.id}
                  className="p-3.5 rounded-xl bg-surface-muted border border-border flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="space-y-0.5 min-w-0 break-words flex-1">
                    <p className="text-xs font-bold text-ink">
                      {c.versionPrefix}
                      {v.version_number} · {v.change_source}
                    </p>
                    <p className="text-xs text-ink-muted">{v.summary_vi}</p>
                  </div>
                  {v.created_at && (
                    <span className="text-[10px] text-ink-muted shrink-0">
                      {new Date(v.created_at).toLocaleDateString("vi-VN")}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}
      </div>

      <ExercisePracticeModal
        activity={activeExercise}
        busy={busy}
        isCompleted={Boolean(
          activeExercise &&
            overview?.daily_plan.activities.some(
              (a) => a.id === activeExercise.id && a.status === "completed"
            )
        )}
        onClose={() => setActiveExercise(null)}
        onComplete={(id) => handleActivityFeedback(id, "completed")}
        onAddToToday={
          activeExercise &&
          !overview?.daily_plan.activities.some((a) => a.id === activeExercise.id)
            ? (id) => handleAddActivityToToday(id, false)
            : undefined
        }
      />
    </div>
  );
}
