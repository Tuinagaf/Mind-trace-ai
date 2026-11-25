"use client";

import React from "react";
import Link from "next/link";
import { Sparkles, Heart, Brain, ArrowUpRight } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../shared/copy/vi";

export function WelcomeBanner() {
  const { user } = useAuth();
  const userName = user?.fullName || COPY_VI.dashboard.welcomeDefaultName;

  return (
    <Card className="relative overflow-hidden p-6 lg:p-8">
      {/* Decorative background glow circles */}
      <div className="absolute -top-12 -right-12 w-64 h-64 rounded-full bg-[#4A6B5D]/10 blur-3xl pointer-events-none" />
      <div className="absolute -bottom-10 -left-10 w-48 h-48 rounded-full bg-[#C98A6B]/10 blur-2xl pointer-events-none" />

      <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
        <div className="space-y-3 max-w-2xl">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#F3EFE9] border border-[#E6E1D8] text-[#4A6B5D] text-xs font-semibold">
            <Sparkles className="w-3.5 h-3.5 text-[#9A5D3F]" />
            <span>{COPY_VI.dashboard.welcomeEyebrow}</span>
          </div>

          <h1 className="text-2xl lg:text-3xl font-extrabold text-[#232925] tracking-tight">
            {COPY_VI.dashboard.welcomeGreeting} <span className="gradient-text-gold">{userName}</span>!
          </h1>

          <p className="text-sm text-[#646D67] leading-relaxed">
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
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium bg-[#FFFFFF] text-[#232925] border border-[#E6E1D8] hover:border-[#4A6B5D] transition-colors flex items-center gap-2"
            >
              <Sparkles className="w-4 h-4 text-[#9A5D3F]" />
              <span>{COPY_VI.dashboard.welcomeQuickAi}</span>
            </Link>

            <Link
              href="/tarot"
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium bg-[#F3EFE9] text-[#9A5D3F] border border-[#C98A6B]/40 hover:border-[#C98A6B] transition-colors flex items-center gap-2"
            >
              <span>{COPY_VI.dashboard.welcomeQuickTarot}</span>
            </Link>
          </div>
        </div>

        {/* Quick status badge on the right */}
        <div className="hidden lg:flex flex-col items-center justify-center p-5 rounded-2xl bg-[#FFFFFF] border border-[#E6E1D8] min-w-[200px] text-center">
          <div className="w-12 h-12 rounded-full bg-[#F3EFE9] border border-[#4A6B5D]/40 flex items-center justify-center mb-2">
            <Heart className="w-6 h-6 text-[#9A5D3F]" />
          </div>
          <p className="text-xs text-[#646D67]">{COPY_VI.dashboard.welcomeWeeklyIndex}</p>
          <p className="text-2xl font-bold text-[#4A6B5D] mt-0.5">78 / 100</p>
          <span className="text-[10px] text-[#4A6B5D] mt-1">{COPY_VI.dashboard.welcomeWeeklyDelta}</span>
        </div>
      </div>
    </Card>
  );
}

