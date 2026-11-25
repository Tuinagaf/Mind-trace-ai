"use client";

import React, { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Smile, CheckCircle, Flame, Activity } from "lucide-react";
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

const MOODS: MoodOption[] = [
  { score: 1, label: COPY_VI.dashboard.checkinMood1, color: "hover:border-[#9A5D3F]" },
  { score: 2, label: COPY_VI.dashboard.checkinMood2, color: "hover:border-[#4A6B5D]" },
  { score: 3, label: COPY_VI.dashboard.checkinMood3, color: "hover:border-[#4A6B5D]" },
  { score: 4, label: COPY_VI.dashboard.checkinMood4, color: "hover:border-[#9A5D3F]" },
  { score: 5, label: COPY_VI.dashboard.checkinMood5, color: "hover:border-[#4A6B5D]" },
];

export function EmotionalCheckinCard() {
  const queryClient = useQueryClient();
  const [selectedMood, setSelectedMood] = useState<number>(4);
  const [energyLevel, setEnergyLevel] = useState<number>(4);
  const [stressLevel, setStressLevel] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const inFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string | null>(null);

  const handleSave = async () => {
    if (inFlightRef.current || isSaving || isSaved) return;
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
      await queryClient.invalidateQueries({ queryKey: ["dashboard", "overview"] });
      setTimeout(() => {
        setIsSaved(false);
      }, 3500);
    } catch {
      setIsSaved(false);
      setErrorMsg(COPY_VI.dashboard.checkinError);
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

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#4A6B5D]/20 text-[#4A6B5D]">
              <Smile className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#232925]">{COPY_VI.dashboard.checkinTitle}</h3>
              <p className="text-[11px] text-[#646D67]">{COPY_VI.dashboard.checkinSubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#10B981]/20 text-[#4A6B5D] border border-[#10B981]/40">
            {COPY_VI.dashboard.checkinDailyBadge}
          </span>
        </div>

        {/* 5 Mood Emojis */}
        <p className="text-xs text-[#646D67] mb-2 font-medium">{COPY_VI.dashboard.checkinStep1}</p>
        <div className="grid grid-cols-5 gap-2 mb-4">
          {MOODS.map((m) => {
            const isSelected = selectedMood === m.score;
            return (
              <button
                type="button"
                key={m.score}
                onClick={() => handleMoodChange(m.score)}
                className={cn(
                  "flex flex-col items-center justify-center p-2.5 rounded-xl border transition-all text-center",
                  isSelected
                    ? "bg-[#F3EFE9] border-[#4A6B5D] text-[#232925] scale-105"
                    : "bg-[#FFFFFF] border-[var(--border-strong)] text-[#646D67] hover:bg-[#F3EFE9] hover:text-[#232925]"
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
          <div className="flex items-center justify-between text-xs text-[#646D67] mb-1.5 font-medium">
            <span className="flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#9A5D3F]" />
              {COPY_VI.dashboard.checkinStep2}
            </span>
            <span className="text-[#9A5D3F] font-bold">{energyLevel} / 5</span>
          </div>
          <input
            type="range"
            min="1"
            max="5"
            value={energyLevel}
            onChange={(e) => handleEnergyChange(Number(e.target.value))}
            className="w-full accent-[#4A6B5D] bg-[#F3EFE9] h-1.5 rounded-lg cursor-pointer"
          />
          <div className="flex justify-between text-[9px] text-[#646D67] mt-1">
            <span>{COPY_VI.dashboard.checkinEnergyLow}</span>
            <span>{COPY_VI.dashboard.checkinEnergyMid}</span>
            <span>{COPY_VI.dashboard.checkinEnergyHigh}</span>
          </div>
        </div>

        {/* Self-reported Stress Level (1-5, optional) */}
        <div className="mb-4">
          <div className="flex items-center justify-between text-xs text-[#646D67] mb-1.5 font-medium">
            <span className="flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-[#9A5D3F]" />
              {COPY_VI.dashboard.checkinStep3}
            </span>
            <span className="text-[#4A6B5D] font-bold">
              {stressLevel !== null ? `${stressLevel} / 5` : COPY_VI.dashboard.checkinSkip}
            </span>
          </div>
          <div className="grid grid-cols-6 gap-1.5">
            {[1, 2, 3, 4, 5].map((lvl) => (
              <button
                type="button"
                key={lvl}
                aria-label={`${COPY_VI.dashboard.checkinStressAriaPrefix} ${lvl}`}
                onClick={() => handleStressChange(lvl)}
                className={cn(
                  "min-h-[44px] py-1.5 rounded-lg text-xs font-medium border transition-colors",
                  stressLevel === lvl
                    ? "bg-[#F3EFE9] border-[#4A6B5D] text-[#232925]"
                    : "bg-[#FFFFFF] border-[var(--border-strong)] text-[#646D67] hover:bg-[#F3EFE9]"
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
                  ? "bg-[#F3EFE9] border-[#4A6B5D] text-[#232925]"
                  : "bg-[#FFFFFF] border-[var(--border-strong)] text-[#646D67] hover:bg-[#F3EFE9]"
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
            className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
          />
        </div>
      </div>

      <div>
        {errorMsg && (
          <p role="alert" className="text-xs text-red-400 mb-2 text-center">
            {errorMsg}
          </p>
        )}
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving || isSaved}
          className={cn(
            "w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all",
            isSaved ? "bg-[#10B981] text-white" : "gradient-btn-primary"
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
