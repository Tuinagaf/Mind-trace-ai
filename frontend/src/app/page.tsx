"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowRight,
  BookOpen,
  BotMessageSquare,
  Brain,
  CheckCircle2,
  Flame,
  Frown,
  Heart,
  Layers,
  LayoutDashboard,
  Lock,
  LogIn,
  PhoneCall,
  PlayCircle,
  ShieldCheck,
  Smile,
  Sparkles,
  Wind,
  Zap,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Card } from "@/components/ui/Card";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { COPY_VI } from "../../../shared/copy/vi";

export default function LandingPage() {
  const { isAuthenticated } = useAuth();
  const [activeTab, setActiveTab] = useState<"mood" | "experience">("mood");
  const [selectedMood, setSelectedMood] = useState<number>(0);

  const moods = [
    {
      id: 0,
      label: COPY_VI.landing.moodCalmLabel,
      icon: Wind,
      aiMessage: COPY_VI.landing.moodCalmMsg,
      recommendPath: "/dashboard",
      recommendAction: COPY_VI.landing.moodCalmAction,
    },
    {
      id: 1,
      label: COPY_VI.landing.moodStressedLabel,
      icon: Zap,
      aiMessage: COPY_VI.landing.moodStressedMsg,
      recommendPath: "/companion",
      recommendAction: COPY_VI.landing.moodStressedAction,
    },
    {
      id: 2,
      label: COPY_VI.landing.moodSadLabel,
      icon: Frown,
      aiMessage: COPY_VI.landing.moodSadMsg,
      recommendPath: "/screening",
      recommendAction: COPY_VI.landing.moodSadAction,
    },
    {
      id: 3,
      label: COPY_VI.landing.moodAnxiousLabel,
      icon: Flame,
      aiMessage: COPY_VI.landing.moodAnxiousMsg,
      recommendPath: "/screening",
      recommendAction: COPY_VI.landing.moodAnxiousAction,
    },
    {
      id: 4,
      label: COPY_VI.landing.moodHopefulLabel,
      icon: Smile,
      aiMessage: COPY_VI.landing.moodHopefulMsg,
      recommendPath: "/journal",
      recommendAction: COPY_VI.landing.moodHopefulAction,
    },
  ];

  const experiences = [
    {
      id: "companion",
      title: COPY_VI.landing.expCompanionTitle,
      desc: COPY_VI.landing.expCompanionDesc,
      icon: BotMessageSquare,
      badge: COPY_VI.landing.expCompanionBadge,
      href: "/companion",
    },
    {
      id: "screening",
      title: COPY_VI.landing.expScreeningTitle,
      desc: COPY_VI.landing.expScreeningDesc,
      icon: Brain,
      badge: COPY_VI.landing.expScreeningBadge,
      href: "/screening",
    },
    {
      id: "analysis",
      title: COPY_VI.landing.expAnalysisTitle,
      desc: COPY_VI.landing.expAnalysisDesc,
      icon: Activity,
      badge: COPY_VI.landing.expAnalysisBadge,
      href: "/ai-analysis",
    },
    {
      id: "tarot",
      title: COPY_VI.landing.expTarotTitle,
      desc: COPY_VI.landing.expTarotDesc,
      icon: Layers,
      badge: COPY_VI.landing.expTarotBadge,
      href: "/tarot",
    },
  ];

  const currentMood = moods[selectedMood];

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col relative overflow-x-clip">
      {/* Subtle ambient Calm Wellness glow */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-1/2 -translate-x-1/2 w-[720px] h-[320px] rounded-full bg-primary/10 blur-3xl"
      />

      {/* Sticky Top Header */}
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md transition-colors duration-200 motion-reduce:transition-none">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-18 py-3 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <BrandLogo size="md" />
            <div>
              <div className="flex items-center gap-1.5">
                <span className="font-bold text-sm sm:text-base tracking-wide text-ink">
                  {COPY_VI.nav.brandName}
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/25">
                  {COPY_VI.nav.brandBadge}
                </span>
              </div>
              <p className="text-[11px] text-ink-muted hidden sm:block">
                {COPY_VI.nav.brandTagline}
              </p>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-1 text-xs font-medium text-ink-muted">
            <Link
              href="/screening"
              className="px-3 py-2 rounded-xl hover:bg-surface-muted hover:text-ink transition-colors motion-reduce:transition-none"
            >
              {COPY_VI.landing.navScreening}
            </Link>
            <Link
              href="/companion"
              className="px-3 py-2 rounded-xl hover:bg-surface-muted hover:text-ink transition-colors motion-reduce:transition-none"
            >
              {COPY_VI.landing.navCompanion}
            </Link>
            <Link
              href="/experts"
              className="px-3 py-2 rounded-xl hover:bg-surface-muted hover:text-ink transition-colors motion-reduce:transition-none"
            >
              {COPY_VI.landing.navExperts}
            </Link>
            <Link
              href="/community"
              className="px-3 py-2 rounded-xl hover:bg-surface-muted hover:text-ink transition-colors motion-reduce:transition-none"
            >
              {COPY_VI.landing.navCommunity}
            </Link>
            <Link
              href="/knowledge"
              className="px-3 py-2 rounded-xl hover:bg-surface-muted hover:text-ink transition-colors motion-reduce:transition-none"
            >
              {COPY_VI.knowledge.pageTitle}
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="min-h-[44px] px-4 py-2 rounded-full gradient-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>{COPY_VI.landing.enterAppCta}</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="min-h-[44px] px-4 py-2 rounded-full border border-border bg-surface-raised text-xs font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none"
                >
                  <LogIn className="w-4 h-4 text-primary" />
                  <span>{COPY_VI.landing.loginCta}</span>
                </Link>
                <Link
                  href="/register"
                  className="min-h-[44px] px-4 py-2 rounded-full gradient-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <span>{COPY_VI.landing.registerCta}</span>
                </Link>
              </>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 space-y-16 relative z-10">
        {/* 2-Column Calm Wellness Hero */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-7 space-y-5 text-center lg:text-left">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-surface border border-border text-xs font-semibold text-primary">
              <ShieldCheck className="w-4 h-4 shrink-0" />
              <span>{COPY_VI.landing.badge}</span>
            </div>

            <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-ink leading-tight tracking-tight">
              <span className="block">{COPY_VI.landing.heroTitle}</span>
              <span className="block mt-1.5 text-primary text-2xl sm:text-3xl font-bold">
                {COPY_VI.landing.heroHighlight}
              </span>
            </h1>

            <p className="text-sm sm:text-base text-ink-muted leading-relaxed max-w-xl mx-auto lg:mx-0">
              {COPY_VI.landing.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-3 pt-1">
              {isAuthenticated ? (
                <Link
                  href="/dashboard"
                  className="min-h-[44px] px-6 py-2.5 rounded-full gradient-btn-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span>{COPY_VI.landing.enterAppCta}</span>
                </Link>
              ) : (
                <>
                  <Link
                    href="/register"
                    className="min-h-[44px] px-6 py-2.5 rounded-full gradient-btn-primary text-xs sm:text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <span>{COPY_VI.landing.registerCta}</span>
                    <ArrowRight className="w-4 h-4" />
                  </Link>
                  <Link
                    href="/login"
                    className="min-h-[44px] px-5 py-2.5 rounded-full border border-border bg-surface-raised text-xs sm:text-sm font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-2 transition-colors motion-reduce:transition-none"
                  >
                    <span>{COPY_VI.landing.loginCta}</span>
                  </Link>
                </>
              )}
              <a
                href="#how-it-works"
                className="min-h-[44px] px-5 py-2.5 rounded-full border border-border bg-surface text-xs sm:text-sm font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-2 transition-colors motion-reduce:transition-none"
              >
                <PlayCircle className="w-4 h-4 text-primary" />
                <span>{COPY_VI.landing.howItWorksCta}</span>
              </a>
            </div>

            <div className="flex flex-wrap items-center justify-center lg:justify-start gap-x-5 gap-y-2 pt-2 text-xs text-ink-muted">
              <div className="flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                <span>{COPY_VI.landing.trustScreening}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Lock className="w-4 h-4 text-primary shrink-0" />
                <span>{COPY_VI.landing.trustPrivacy}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-primary shrink-0" />
                <span>{COPY_VI.landing.trustSafety}</span>
              </div>
            </div>
          </div>

          {/* Right Column: Serene Brand Showcase */}
          <div className="lg:col-span-5 flex items-center justify-center">
            <div className="relative w-64 h-64 sm:w-80 sm:h-80 flex flex-col items-center justify-center select-none">
              <div
                aria-hidden="true"
                className="absolute inset-4 rounded-full bg-primary/10 blur-2xl"
              />
              <div
                aria-hidden="true"
                className="absolute inset-3 rounded-full border border-primary/20"
              />
              <div
                aria-hidden="true"
                className="absolute inset-9 rounded-full border border-border"
              />
              <div className="relative z-10 w-40 h-40 sm:w-52 sm:h-52 flex items-center justify-center">
                <BrandLogo size="xl" className="w-full h-full" />
              </div>
              <div
                aria-hidden="true"
                className="relative z-10 -mt-2 w-40 h-6 rounded-full bg-surface-muted border border-border shadow-sm"
              />
            </div>
          </div>
        </section>

        {/* Central Interactive Hub */}
        <section id="how-it-works" className="scroll-mt-24">
          <Card className="p-6 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab("mood")}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors motion-reduce:transition-none ${
                  activeTab === "mood"
                    ? "bg-primary text-white"
                    : "bg-surface-muted text-ink-muted hover:text-ink border border-border"
                }`}
              >
                {COPY_VI.landing.hubTabMood}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("experience")}
                className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold transition-colors motion-reduce:transition-none ${
                  activeTab === "experience"
                    ? "bg-primary text-white"
                    : "bg-surface-muted text-ink-muted hover:text-ink border border-border"
                }`}
              >
                {COPY_VI.landing.hubTabExperience}
              </button>
            </div>

            {activeTab === "mood" ? (
              <div className="space-y-6">
                <div className="text-center space-y-1">
                  <h2 className="text-lg sm:text-xl font-bold text-ink">
                    {COPY_VI.landing.hubMoodTitle}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {COPY_VI.landing.hubMoodSubtitle}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  {moods.map((m) => {
                    const Icon = m.icon;
                    const isSelected = selectedMood === m.id;
                    return (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setSelectedMood(m.id)}
                        className={`p-3.5 rounded-2xl border flex flex-col items-center justify-center gap-2 text-center transition-colors motion-reduce:transition-none ${
                          isSelected
                            ? "bg-primary/10 border-primary text-ink font-semibold"
                            : "bg-canvas border-border text-ink-muted hover:bg-surface-muted hover:text-ink"
                        }`}
                      >
                        <div
                          className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                            isSelected ? "bg-primary text-white" : "bg-surface-muted text-primary"
                          }`}
                        >
                          <Icon className="w-5 h-5" />
                        </div>
                        <span className="text-xs leading-snug">{m.label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="p-5 rounded-2xl bg-canvas border border-border space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-primary" />
                      <span className="text-xs font-bold text-ink">
                        {COPY_VI.landing.hubAiLabel}
                      </span>
                    </div>
                    <span className="text-[11px] font-semibold text-primary">
                      ● {currentMood.label}
                    </span>
                  </div>

                  <p className="text-xs sm:text-sm text-ink leading-relaxed italic bg-surface p-4 rounded-xl border border-border">
                    &ldquo;{currentMood.aiMessage}&rdquo;
                  </p>

                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 pt-1">
                    <span className="text-[11px] text-ink-muted">
                      {COPY_VI.landing.hubFooterNote}
                    </span>
                    <Link
                      href={isAuthenticated ? currentMood.recommendPath : "/login"}
                      className="w-full sm:w-auto min-h-[44px] gradient-btn-primary px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-2"
                    >
                      <span>{currentMood.recommendAction}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="text-center space-y-1">
                  <h2 className="text-lg sm:text-xl font-bold text-ink">
                    {COPY_VI.landing.hubExpTitle}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    {COPY_VI.landing.hubExpSubtitle}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {experiences.map((exp) => {
                    const Icon = exp.icon;
                    return (
                      <Link
                        key={exp.id}
                        href={isAuthenticated ? exp.href : "/login"}
                        className="p-4 rounded-2xl bg-canvas border border-border hover:border-primary/50 transition-colors motion-reduce:transition-none flex items-start gap-3.5 group"
                      >
                        <div className="w-10 h-10 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                          <Icon className="w-5 h-5 text-primary" />
                        </div>
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex items-center justify-between gap-2">
                            <h3 className="text-sm font-bold text-ink group-hover:text-primary transition-colors motion-reduce:transition-none">
                              {exp.title}
                            </h3>
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-primary/10 text-primary shrink-0">
                              {exp.badge}
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted leading-relaxed">
                            {exp.desc}
                          </p>
                          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary pt-1">
                            <span>{COPY_VI.landing.hubExpCta}</span>
                            <ArrowRight className="w-3 h-3" />
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </Card>
        </section>

        {/* Core 3 Feature Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-5 space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
              <BookOpen className="w-5 h-5 text-primary" />
            </div>
            <h2 className="text-sm font-bold text-ink">{COPY_VI.landing.featureJournalTitle}</h2>
            <p className="text-xs text-ink-muted leading-relaxed">{COPY_VI.landing.featureJournalDesc}</p>
          </Card>
          <Card className="p-5 space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
              <Brain className="w-5 h-5 text-primary" />
            </div>
            <h2 className="text-sm font-bold text-ink">{COPY_VI.landing.featureScreeningTitle}</h2>
            <p className="text-xs text-ink-muted leading-relaxed">{COPY_VI.landing.featureScreeningDesc}</p>
          </Card>
          <Card className="p-5 space-y-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary/10 flex items-center justify-center">
              <Heart className="w-5 h-5 text-primary" />
            </div>
            <h2 className="text-sm font-bold text-ink">{COPY_VI.landing.featureCompanionTitle}</h2>
            <p className="text-xs text-ink-muted leading-relaxed">{COPY_VI.landing.featureCompanionDesc}</p>
          </Card>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="max-w-6xl mx-auto px-4 py-4 flex items-center justify-center gap-2 text-xs text-ink-muted">
          <PhoneCall className="w-4 h-4 text-primary shrink-0" />
          <span>{COPY_VI.landing.crisisNote}</span>
        </div>
      </footer>
    </div>
  );
}
