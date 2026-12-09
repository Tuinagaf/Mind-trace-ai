"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BatteryLow,
  BotMessageSquare,
  Calendar,
  CheckCircle2,
  Clock,
  HeartHandshake,
  History,
  PauseCircle,
  PlayCircle,
  ShieldAlert,
  ShieldCheck,
  Sliders,
  Sparkles,
  XCircle,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  activateLowEnergyMode,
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
  type WellnessOverview,
  type WellnessVersionItem,
} from "@/lib/wellnessApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

type ActiveTab = "today" | "baseline" | "reviews" | "versions";

const FOCUS_OPTIONS = [
  { key: "calm_mind", label: COPY_VI.wellnessPlan.focusCalmMind },
  { key: "sleep_rest", label: COPY_VI.wellnessPlan.focusSleepRest },
  { key: "daily_rhythm", label: COPY_VI.wellnessPlan.focusDailyRhythm },
  { key: "emotional_clarity", label: COPY_VI.wellnessPlan.focusEmotionalClarity },
  { key: "social_connection", label: COPY_VI.wellnessPlan.focusSocialConnection },
] as const;

export default function WellnessPlanPage() {
  const c = COPY_VI.wellnessPlan;

  const [overview, setOverview] = useState<WellnessOverview | null>(null);
  const [versions, setVersions] = useState<WellnessVersionItem[]>([]);
  const [activeTab, setActiveTab] = useState<ActiveTab>("today");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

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

  const handleActivityFeedback = async (activityId: string, outcome: "completed" | "skipped") => {
    setBusy(true);
    setErrorMsg(null);
    try {
      const res = await recordWellnessActivityFeedback(activityId, {
        outcome,
        fit_rating: outcome === "completed" ? "helpful" : "neutral",
      });
      setOverview(res.overview);
    } catch {
      setErrorMsg(c.loadError);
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
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6 pb-12">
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
            className="min-h-[44px] flex items-center gap-2 rounded-xl bg-sky-500/15 text-sky-800 dark:text-sky-200 border border-sky-500/25 hover:bg-sky-500/20 text-sm motion-reduce:transition-none"
          >
            <BatteryLow className="w-4 h-4" />
            <span>{c.lowEnergyBtn}</span>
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
            className="min-h-[44px] flex items-center gap-2 rounded-xl bg-[var(--sage-soft)]/70 border border-primary/25 text-primary text-sm motion-reduce:transition-none"
          >
            {isPaused ? (
              <PlayCircle className="w-4 h-4 text-primary" />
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

          {/* Today's Activities */}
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
                {overview.daily_plan.activities.map((act) => (
                  <Card key={act.id} className="p-6 flex flex-col justify-between gap-5">
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <h3 className="text-base font-bold text-ink leading-snug">
                          {act.title}
                        </h3>
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-surface-muted text-primary border border-border shrink-0 whitespace-nowrap">
                          <Clock className="w-3.5 h-3.5" />
                          {act.duration_minutes} {c.durationSuffix}
                        </span>
                      </div>
                      <p className="text-sm text-ink-muted leading-relaxed">
                        {act.description_vi}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 pt-4 border-t border-border">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busy}
                        onClick={() => handleActivityFeedback(act.id, "completed")}
                        className="min-h-[44px] px-5 flex items-center gap-2 text-sm motion-reduce:transition-none"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        <span>{c.completeBtn}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => handleActivityFeedback(act.id, "skipped")}
                        className="min-h-[44px] px-5 flex items-center gap-2 border border-border text-sm motion-reduce:transition-none"
                      >
                        <XCircle className="w-4 h-4" />
                        <span>{c.skipBtn}</span>
                      </Button>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>

          {/* Daily Check-in Form */}
          <Card className="p-6 md:p-7 space-y-5">
            <div className="space-y-1">
              <h2 className="text-base font-bold text-ink">{c.checkinTitle}</h2>
              <p className="text-sm text-ink-muted leading-relaxed">{c.checkinSubtitle}</p>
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
                  className="p-3.5 rounded-xl bg-surface-muted border border-border flex items-start justify-between gap-3"
                >
                  <div className="space-y-0.5">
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
    </main>
  );
}
