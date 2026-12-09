"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, Brain, ArrowUpRight } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { apiClient } from "@/lib/apiClient";
import { Card } from "@/components/ui/Card";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { COPY_VI } from "../../../../shared/copy/vi";

interface CalmOverviewResp {
  weekly_mood_average?: number | null;
  checkins_count?: number;
  mood_trends?: Array<{ date: string; mood: number | null }>;
}

export function WelcomeBanner() {
  const { user } = useAuth();
  const userName = user?.fullName || COPY_VI.dashboard.welcomeDefaultName;
  const [calmIndex, setCalmIndex] = useState<number | null>(null);
  const [checkinsCount, setCheckinsCount] = useState<number>(0);

  useEffect(() => {
    let active = true;
    async function loadCalm() {
      if (!user?.id) return;
      try {
        const res = await apiClient.get<CalmOverviewResp>("/dashboard/overview");
        if (!active || !res) return;
        const count = Number(res.checkins_count ?? 0);
        setCheckinsCount(count);
        if (count > 0 && typeof res.weekly_mood_average === "number") {
          const moodPct = (res.weekly_mood_average / 5) * 75;
          const activeDays = Array.isArray(res.mood_trends)
            ? res.mood_trends.filter((t) => typeof t.mood === "number").length
            : 1;
          const consistencyPct = (Math.min(7, activeDays) / 7) * 25;
          setCalmIndex(Math.max(0, Math.min(100, Math.round(moodPct + consistencyPct))));
        } else {
          setCalmIndex(null);
        }
      } catch {
        // Keep empty state gracefully
      }
    }
    void loadCalm();
    return () => {
      active = false;
    };
  }, [user?.id]);

  return (
    <Card className="relative overflow-hidden p-6 lg:p-8">
      {/* Decorative background glow circles */}
      <div className="absolute -top-12 -right-12 w-64 h-64 rounded-full bg-primary/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-10 -left-10 w-48 h-48 rounded-full bg-accent/10 blur-2xl pointer-events-none" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface-muted border border-border text-primary text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-accent" />
            <span>{COPY_VI.dashboard.welcomeEyebrow}</span>
          </div>

          <h1 className="text-2xl lg:text-3xl font-extrabold text-ink tracking-tight">
            {COPY_VI.dashboard.welcomeGreeting} <span className="gradient-text-gold">{userName}</span>!
          </h1>

          <p className="text-sm text-ink-muted leading-relaxed">
            {COPY_VI.dashboard.welcomePrompt}
          </p>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/screening"
              className="gradient-btn-primary min-h-[44px] px-4 py-2 rounded-xl text-xs flex items-center gap-2"
            >
              <Brain className="w-4 h-4" />
              <span>{COPY_VI.dashboard.welcomeQuickScreening}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>

            <Link
              href="/ai-analysis"
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium bg-surface-raised text-ink border border-border hover:border-primary transition-colors motion-reduce:transition-none flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-accent" />
              <span>{COPY_VI.dashboard.welcomeQuickAi}</span>
            </Link>

            <Link
              href="/tarot"
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium bg-surface-muted text-accent border border-accent/40 hover:border-accent transition-colors motion-reduce:transition-none flex items-center gap-2"
            >
              <span>{COPY_VI.dashboard.welcomeQuickTarot}</span>
            </Link>
          </div>
        </div>

        {/* Real Weekly Calm Index card */}
        <div className="hidden lg:flex flex-col items-center justify-center p-5 rounded-2xl bg-surface-raised border border-border min-w-[210px] text-center shadow-sm">
          <BrandLogo size="md" showGlow className="mb-2.5" />
          <p className="text-xs text-ink-muted">{COPY_VI.dashboard.welcomeWeeklyIndex}</p>
          <p className="text-2xl font-bold text-primary mt-0.5">
            {calmIndex !== null ? `${calmIndex} / 100` : "— / 100"}
          </p>
          <span className="text-[10px] text-ink-muted mt-1">
            {calmIndex !== null && checkinsCount > 0
              ? `${COPY_VI.dashboard.welcomeCalmFromPrefix} ${checkinsCount} ${COPY_VI.dashboard.welcomeCalmFromSuffix}`
              : COPY_VI.dashboard.welcomeCalmEmpty}
          </span>
        </div>
      </div>
    </Card>
  );
}
