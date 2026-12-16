"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Smile, CheckCircle, Flame, Activity, Clock } from "lucide-react";
import { cn } from "@/lib/utils";
import { Card } from "@/components/ui/Card";
import { apiClient } from "@/lib/apiClient";
import { COPY_VI } from "../../../../shared/copy/vi";
import { MoodIcon, type MoodScore } from "@/components/icons/MoodIcons";

interface MoodOption {
  score: MoodScore;
  label: string;
  color: string;
}

interface TodayCheckinItem {
  id: string;
  mood_score: number;
  mood_label: string;
  slot_label?: "morning" | "evening" | "other" | string;
  created_at?: string;
}

interface TimeSlotItem {
  key: string;
  label: string;
  range: string;
  completed: boolean;
  is_current: boolean;
}

interface TodayCheckinStatus {
  checkins_today: TodayCheckinItem[];
  next_allowed_at: string | null;
  can_checkin: boolean;
  used_today?: number;
  max_per_day?: number;
  slots?: TimeSlotItem[];
}

const DEFAULT_SLOTS: TimeSlotItem[] = [
  { key: "morning", label: COPY_VI.dashboard.slotMorning, range: "05:00 - 11:59", completed: false, is_current: false },
  { key: "noon", label: COPY_VI.dashboard.slotNoon, range: "12:00 - 13:59", completed: false, is_current: false },
  { key: "afternoon", label: COPY_VI.dashboard.slotAfternoon, range: "14:00 - 17:59", completed: false, is_current: false },
  { key: "evening", label: COPY_VI.dashboard.slotEvening, range: "18:00 - 23:59", completed: false, is_current: false },
];

const MOODS: MoodOption[] = [
  { score: 1, label: COPY_VI.dashboard.checkinMood1, color: "hover:border-accent" },
  { score: 2, label: COPY_VI.dashboard.checkinMood2, color: "hover:border-primary" },
  { score: 3, label: COPY_VI.dashboard.checkinMood3, color: "hover:border-primary" },
  { score: 4, label: COPY_VI.dashboard.checkinMood4, color: "hover:border-accent" },
  { score: 5, label: COPY_VI.dashboard.checkinMood5, color: "hover:border-primary" },
];

function extractHHmm(iso: string | null): string | null {
  if (!iso) return null;
  const m = iso.match(/T(\d{2}:\d{2})/);
  if (m) return m[1];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit", hour12: false });
}

export function EmotionalCheckinCard() {
  const queryClient = useQueryClient();
  const [selectedMood, setSelectedMood] = useState<number>(4);
  const [energyLevel, setEnergyLevel] = useState<number>(4);
  const [stressLevel, setStressLevel] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [todayCheckins, setTodayCheckins] = useState<TodayCheckinItem[]>([]);
  const [canCheckin, setCanCheckin] = useState<boolean>(true);
  const [nextAllowedAt, setNextAllowedAt] = useState<string | null>(null);
  const [timeSlots, setTimeSlots] = useState<TimeSlotItem[]>(DEFAULT_SLOTS);
  const [maxPerDay, setMaxPerDay] = useState<number>(2);
  const inFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const loadTodayStatus = useCallback(async () => {
    try {
      const res = await apiClient.get<TodayCheckinStatus>("/dashboard/checkin/today");
      if (res && typeof res.can_checkin === "boolean") {
        setTodayCheckins(Array.isArray(res.checkins_today) ? res.checkins_today : []);
        setCanCheckin(res.can_checkin);
        setNextAllowedAt(res.next_allowed_at ?? null);
        if (Array.isArray(res.slots) && res.slots.length === 4) {
          setTimeSlots(res.slots);
        }
        if (typeof res.max_per_day === "number") {
          setMaxPerDay(res.max_per_day);
        }
      }
    } catch {
      // Giữ trạng thái mặc định cho phép check-in nếu chưa đăng nhập hoặc lỗi mạng tạm thời
    }
  }, []);

  useEffect(() => {
    void loadTodayStatus();
  }, [loadTodayStatus]);

  const handleSave = async () => {
    if (inFlightRef.current || isSaving || isSaved || !canCheckin) return;
    inFlightRef.current = true;
    setIsSaving(true);
    setErrorMsg(null);
    const moodOption = MOODS.find((m) => m.score === selectedMood);
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    }

    try {
      await apiClient.post(
        "/dashboard/checkin",
        {
          mood_score: selectedMood,
          mood_label: moodOption?.label ?? COPY_VI.dashboard.checkinMood3,
          energy_level: energyLevel,
          stress_level: stressLevel,
          note: note.trim() ? note.trim() : null,
        },
        {
          headers: {
            "Idempotency-Key": idempotencyKeyRef.current,
          },
        }
      );
      idempotencyKeyRef.current = null;
      setIsSaved(true);
      setNote("");
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["dashboard", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard", "stress-summary"] }),
      ]);
      void loadTodayStatus();
      setTimeout(() => {
        setIsSaved(false);
      }, 3500);
    } catch {
      setIsSaved(false);
      setErrorMsg(COPY_VI.dashboard.checkinError);
      void loadTodayStatus();
    } finally {
      inFlightRef.current = false;
      setIsSaving(false);
    }
  };

  const handleMoodChange = (score: number) => {
    idempotencyKeyRef.current = null;
    setSelectedMood(score);
  };

  const handleEnergyChange = (level: number) => {
    idempotencyKeyRef.current = null;
    setEnergyLevel(level);
  };

  const handleStressChange = (level: number | null) => {
    idempotencyKeyRef.current = null;
    setStressLevel(level);
  };

  const handleNoteChange = (value: string) => {
    idempotencyKeyRef.current = null;
    setNote(value);
  };

  const nextHHmm = extractHHmm(nextAllowedAt);

  const slotBadgeLabel = (slot?: string): string => {
    if (slot === "morning") return COPY_VI.dashboard.checkinSlotMorningDone;
    if (slot === "evening") return COPY_VI.dashboard.checkinSlotEveningDone;
    return COPY_VI.dashboard.checkinSlotOtherDone;
  };

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary/20 text-primary shrink-0">
              <Smile className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink truncate">{COPY_VI.dashboard.checkinTitle}</h3>
              <p className="text-[11px] text-ink-muted truncate">{COPY_VI.dashboard.checkinSubtitle}</p>
            </div>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary border border-primary/25 shrink-0">
            {todayCheckins.length > 0
              ? `${todayCheckins.length}/${maxPerDay} ${COPY_VI.dashboard.checkinTodaySuffix}`
              : COPY_VI.dashboard.checkinDailyBadge}
          </span>
        </div>

        {/* 4 Time-of-Day Slot Pills (Sáng • Trưa • Chiều • Tối) */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
          {timeSlots.map((slot) => (
            <div
              key={slot.key}
              title={slot.range}
              className={cn(
                "rounded-xl border px-2 py-1.5 text-center text-[11px] font-medium transition-colors motion-reduce:transition-none",
                slot.completed
                  ? "bg-[var(--sage-soft)] border-primary/40 text-primary font-semibold"
                  : slot.is_current
                    ? "bg-sky-500/10 border-sky-500/40 text-sky-700 dark:text-sky-300 font-semibold"
                    : "bg-surface-raised border-border text-ink-muted"
              )}
            >
              <div className="flex items-center justify-center gap-1">
                {slot.completed && <CheckCircle className="w-3 h-3 shrink-0" />}
                <span>{slot.label}</span>
              </div>
            </div>
          ))}
        </div>

        {/* Today's recorded check-in slots */}
        {todayCheckins.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 mb-3">
            {todayCheckins.map((item) => (
              <span
                key={item.id}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-surface-muted border border-border text-[11px] font-semibold text-primary"
              >
                <CheckCircle className="w-3 h-3" />
                <span>{slotBadgeLabel(item.slot_label)}</span>
              </span>
            ))}
          </div>
        )}

        {/* 5 Mood Icons */}
        <p className="text-xs text-ink-muted mb-2 font-medium">{COPY_VI.dashboard.checkinStep1}</p>
        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5 sm:gap-2 mb-4">
          {MOODS.map((m) => {
            const isSelected = selectedMood === m.score;
            return (
              <button
                type="button"
                key={m.score}
                onClick={() => handleMoodChange(m.score)}
                className={cn(
                  "flex flex-col items-center justify-center p-1.5 sm:p-2.5 rounded-xl border transition-all text-center min-w-0",
                  isSelected
                    ? "bg-surface-muted border-primary text-ink scale-105"
                    : "bg-surface-raised border-[var(--border-strong)] text-ink-muted hover:bg-surface-muted hover:text-ink"
                )}
              >
                <span className="mb-1 flex items-center justify-center">
                  <MoodIcon score={m.score} selected={isSelected} />
                </span>
                <span className="text-[10px] font-medium capitalize truncate w-full">
                  {m.label}
                </span>
              </button>
            );
          })}
        </div>

        {/* Energy Level Slider */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1.5 font-medium">
            <span className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-accent" />
              {COPY_VI.dashboard.checkinStep2}
            </span>
            <span className="text-accent font-bold">{energyLevel} / 5</span>
          </div>
          <input
            type="range"
            min="1"
            max="5"
            value={energyLevel}
            onChange={(e) => handleEnergyChange(Number(e.target.value))}
            className="w-full accent-primary bg-surface-muted h-1.5 rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-[9px] text-ink-muted mt-1">
            <span>{COPY_VI.dashboard.checkinEnergyLow}</span>
            <span>{COPY_VI.dashboard.checkinEnergyMid}</span>
            <span>{COPY_VI.dashboard.checkinEnergyHigh}</span>
          </div>
        </div>

        {/* Self-reported Stress Level (1-5, optional) */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-ink-muted mb-1.5 font-medium">
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-accent" />
              {COPY_VI.dashboard.checkinStep3}
            </span>
            <span className="text-primary font-bold">
              {stressLevel !== null ? `${stressLevel} / 5` : COPY_VI.dashboard.checkinSkip}
            </span>
          </div>
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
            {[1, 2, 3, 4, 5].map((lvl) => (
              <button
                type="button"
                key={lvl}
                aria-label={`${COPY_VI.dashboard.checkinStressAriaPrefix} ${lvl}`}
                onClick={() => handleStressChange(lvl)}
                className={cn(
                  "min-h-[44px] py-1.5 rounded-lg text-xs font-medium border transition-colors",
                  stressLevel === lvl
                    ? "bg-surface-muted border-primary text-ink"
                    : "bg-surface-raised border-[var(--border-strong)] text-ink-muted hover:bg-surface-muted"
                )}
              >
                {lvl}
              </button>
            ))}
            <button
              type="button"
              onClick={() => handleStressChange(null)}
              className={cn(
                "min-h-[44px] py-1.5 rounded-lg text-[10px] font-medium border transition-colors",
                stressLevel === null
                  ? "bg-surface-muted border-primary text-ink"
                  : "bg-surface-raised border-[var(--border-strong)] text-ink-muted hover:bg-surface-muted"
              )}
            >
              {COPY_VI.dashboard.checkinNone}
            </button>
          </div>
        </div>

        {/* Note field */}
        <div className="mb-4">
          <input
            type="text"
            value={note}
            onChange={(e) => handleNoteChange(e.target.value)}
            placeholder={COPY_VI.dashboard.checkinNotePlaceholder}
            className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      <div className="space-y-2">
        {!canCheckin && (
          <div className="flex items-center justify-center gap-1.5 text-xs text-ink-muted bg-surface-muted border border-border rounded-xl px-3 py-2">
            <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
            <span>
              {nextHHmm
                ? `${COPY_VI.dashboard.checkinNextAllowedPrefix} ${nextHHmm}`
                : COPY_VI.dashboard.checkinDailyLimitReached}
            </span>
          </div>
        )}
        {errorMsg && (
          <p role="alert" className="text-xs text-accent mb-2 text-center">
            {errorMsg}
          </p>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || isSaved || !canCheckin}
          className={cn(
            "w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all disabled:opacity-50",
            isSaved ? "bg-surface-muted text-ink" : "gradient-btn-primary"
          )}
        >
          {isSaved ? (
            <>
              <CheckCircle className="w-4 h-4" />
              <span>{COPY_VI.dashboard.checkinSuccess}</span>
            </>
          ) : (
            <span>{isSaving ? COPY_VI.dashboard.checkinSaving : COPY_VI.dashboard.checkinSaveBtn}</span>
          )}
        </button>
      </div>
    </Card>
  );
}
