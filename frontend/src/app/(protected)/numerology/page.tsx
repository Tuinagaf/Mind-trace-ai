"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  Briefcase,
  Calendar,
  CheckCircle2,
  Compass,
  Crown,
  Grid3X3,
  Hash,
  Heart,
  ListChecks,
  Lock,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  User,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { apiClient } from "@/lib/apiClient";
import {
  calculateNumerologyProfile,
  calculateVipNumerology,
  type NumerologyCalculation,
} from "@/lib/numerology";
import { COPY_VI } from "../../../../../shared/copy/vi";
import { NUMEROLOGY_DETAIL_VI } from "../../../../../shared/copy/numerology";

type NumerologyTabKey =
  | "personality"
  | "career"
  | "relationship"
  | "cycles"
  | "nameNumbers";

interface VipStatusResponse {
  is_vip?: boolean;
}

const NUM_COPY = { ...COPY_VI.numerology, ...NUMEROLOGY_DETAIL_VI };
const VIP_YEARS = [2025, 2026, 2027, 2028] as const;

export default function NumerologyPage() {
  const [birthDate, setBirthDate] = useState("1996-08-15");
  const [fullName, setFullName] = useState<string>(NUM_COPY.s1);
  const [result, setResult] = useState<NumerologyCalculation | null>(null);
  const [activeTab, setActiveTab] = useState<NumerologyTabKey>("personality");
  const [selectedYear, setSelectedYear] = useState<number>(2026);
  const [isVip, setIsVip] = useState<boolean>(false);

  const resultsRef = useRef<HTMLDivElement | null>(null);
  const tabsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    apiClient
      .get<VipStatusResponse>("/api/v1/vip/status")
      .then((data) => {
        if (active) setIsVip(Boolean(data?.is_vip));
      })
      .catch(() => {
        if (active) setIsVip(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const scrollToElement = (el: HTMLElement | null) => {
    if (!el || typeof window === "undefined") return;
    const prefersReduced = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    el.scrollIntoView?.({
      behavior: prefersReduced ? "auto" : "smooth",
      block: "start",
    });
  };

  const handleCalculate = () => {
    if (!birthDate) return;
    const calculated = calculateNumerologyProfile(fullName, birthDate);
    setResult(calculated);
    setActiveTab("personality");
    requestAnimationFrame(() => {
      scrollToElement(resultsRef.current);
    });
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    handleCalculate();
  };

  const handleCoreCardClick = (targetTab: NumerologyTabKey) => {
    setActiveTab(targetTab);
    scrollToElement(tabsRef.current);
  };

  const activeProfile = result ? NUM_COPY.profiles[result.lifePathNumber] : null;
  const vipReport =
    isVip && result ? calculateVipNumerology(result.birthDate, selectedYear) : null;

  const tabs: Array<{
    key: NumerologyTabKey;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { key: "personality", label: NUM_COPY.tabs.personality, icon: User },
    { key: "career", label: NUM_COPY.tabs.career, icon: Briefcase },
    { key: "relationship", label: NUM_COPY.tabs.relationship, icon: Heart },
    { key: "cycles", label: NUM_COPY.tabs.cycles, icon: TrendingUp },
    { key: "nameNumbers", label: NUM_COPY.tabs.nameNumbers, icon: Hash },
  ];

  const coreNumberCards = result
    ? [
        {
          id: "lifePath",
          title: NUM_COPY.coreNumbers.lifePathTitle,
          value: String(result.lifePathNumber),
          sub: NUM_COPY.coreNumbers.lifePathSub,
          targetTab: "personality" as NumerologyTabKey,
          cardStyle:
            "bg-[var(--soft-green)]/70 border-primary/35 hover:border-primary/70",
          badgeStyle:
            "bg-[var(--soft-green)] text-[var(--soft-green-text)] ring-1 ring-primary/25",
          titleStyle: "text-[var(--soft-green-text)]",
        },
        {
          id: "destiny",
          title: NUM_COPY.coreNumbers.destinyTitle,
          value: result.destinyNumber ? String(result.destinyNumber) : "—",
          sub: NUM_COPY.coreNumbers.destinySub,
          targetTab: "nameNumbers" as NumerologyTabKey,
          cardStyle:
            "bg-[var(--terra-soft)]/70 border-accent/35 hover:border-accent/70",
          badgeStyle:
            "bg-[var(--terra-soft)] text-[var(--terra-600)] dark:text-[var(--accent-gold)] ring-1 ring-accent/25",
          titleStyle: "text-[var(--terra-600)] dark:text-[var(--accent-gold)]",
        },
        {
          id: "soulUrge",
          title: NUM_COPY.coreNumbers.soulUrgeTitle,
          value: result.soulUrgeNumber ? String(result.soulUrgeNumber) : "—",
          sub: NUM_COPY.coreNumbers.soulUrgeSub,
          targetTab: "nameNumbers" as NumerologyTabKey,
          cardStyle:
            "bg-[var(--soft-blue)]/70 border-[var(--blue-accent)]/35 hover:border-[var(--blue-accent)]/70",
          badgeStyle:
            "bg-[var(--soft-blue)] text-[var(--soft-blue-text)] ring-1 ring-[var(--blue-accent)]/25",
          titleStyle: "text-[var(--soft-blue-text)]",
        },
        {
          id: "personality",
          title: NUM_COPY.coreNumbers.personalityTitle,
          value: result.personalityNumber ? String(result.personalityNumber) : "—",
          sub: NUM_COPY.coreNumbers.personalitySub,
          targetTab: "nameNumbers" as NumerologyTabKey,
          cardStyle:
            "bg-surface-muted/90 border-[var(--border-strong)]/70 hover:border-primary/60",
          badgeStyle:
            "bg-surface-raised text-ink ring-1 ring-[var(--border-strong)]/60",
          titleStyle: "text-ink",
        },
      ]
    : [];

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-14">
      {/* Header */}
      <div className="border-b border-border pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 text-[var(--soft-green-text)] text-xs font-semibold tracking-wide uppercase">
            <Compass className="w-4 h-4 text-primary" />
            <span>{NUM_COPY.s38}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
            {NUM_COPY.s39}
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">{NUM_COPY.s40}</p>
        </div>

        <Link
          href="/vip"
          className={`inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl text-sm font-semibold border transition-all duration-200 active:scale-[0.98] motion-reduce:transition-none motion-reduce:transform-none flex-shrink-0 ${
            isVip
              ? "bg-[var(--soft-green)] border-primary/35 text-[var(--soft-green-text)] hover:border-primary/60"
              : "bg-[var(--terra-soft)] border-accent/40 text-[var(--terra-600)] dark:text-[var(--accent-gold)] hover:border-accent/70 hover:shadow-sm"
          }`}
        >
          {isVip ? (
            <CheckCircle2 className="w-4 h-4 text-primary" />
          ) : (
            <Crown className="w-4 h-4 text-accent" />
          )}
          <span>{isVip ? NUM_COPY.vip.activeBadge : NUM_COPY.vip.upgradeBtn}</span>
        </Link>
      </div>

      {/* Mandatory Disclaimer */}
      <div className="p-4 rounded-2xl bg-[var(--soft-green)]/80 border border-primary/25 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-primary flex-shrink-0 mt-0.5" />
        <div className="text-sm text-[var(--soft-green-text)] leading-relaxed">
          <p className="font-bold text-[var(--soft-green-text)] mb-0.5">{NUM_COPY.s41}</p>
          {NUM_COPY.s42} <strong>{NUM_COPY.s43}</strong> {NUM_COPY.s44}
        </div>
      </div>

      {/* Form Input */}
      <Card className="p-6 md:p-8">
        <form onSubmit={handleFormSubmit} className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="numerology-full-name"
                className="text-sm text-ink font-semibold block mb-1.5"
              >
                {NUM_COPY.s45}
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="numerology-full-name"
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder={NUM_COPY.s46}
                  className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all motion-reduce:transition-none"
                />
              </div>
            </div>

            <div>
              <label
                htmlFor="numerology-birth-date"
                className="text-sm text-ink font-semibold block mb-1.5"
              >
                {NUM_COPY.s47}
              </label>
              <div className="relative">
                <Calendar className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="numerology-birth-date"
                  type="date"
                  value={birthDate}
                  onChange={(e) => setBirthDate(e.target.value)}
                  className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-10 pr-3.5 py-2.5 text-sm text-ink tabular-nums placeholder:text-ink-muted focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all motion-reduce:transition-none"
                />
              </div>
            </div>
          </div>

          <div className="pt-1">
            <button
              type="submit"
              className="w-full min-h-[46px] py-3 px-5 rounded-xl gradient-btn-primary text-sm font-semibold flex items-center justify-center gap-2 shadow-sm hover:shadow-md active:scale-[0.99] transition-all duration-200 motion-reduce:transition-none motion-reduce:transform-none"
            >
              <Sparkles className="w-4 h-4 text-primary-foreground" />
              <span>{NUM_COPY.s48}</span>
            </button>
          </div>
        </form>
      </Card>

      {/* Results Display */}
      {result && activeProfile && (
        <div ref={resultsRef} className="scroll-mt-6">
          <Card className="p-6 md:p-8 space-y-7 motion-safe:animate-in motion-safe:fade-in duration-300">
            {/* Hero Life Path Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-border gap-5">
              <div className="space-y-1.5">
                <p className="text-xs text-[var(--soft-green-text)] font-semibold uppercase tracking-wider tabular-nums">
                  {NUM_COPY.s49}{" "}
                  {result.fullName ? `${result.fullName.toUpperCase()} • ` : ""}
                  {NUM_COPY.birthDateMetaPrefix} {result.birthDate}
                </p>
                <h2 className="text-xl sm:text-2xl font-extrabold text-ink tracking-tight">
                  {NUM_COPY.s50}
                </h2>
              </div>

              <div className="w-20 h-20 rounded-2xl bg-[var(--soft-green)] border-2 border-primary/40 shadow-sm flex items-center justify-center flex-shrink-0 ring-4 ring-primary/10">
                <span className="text-4xl font-extrabold text-[var(--soft-green-text)] tabular-nums leading-none">
                  {result.lifePathNumber}
                </span>
              </div>
            </div>

            {/* Detailed Calculation Steps */}
            <div className="p-5 rounded-2xl bg-surface-muted/80 border border-border space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-[var(--soft-green-text)]">
                <ListChecks className="w-4 h-4 text-primary" />
                <span>{NUM_COPY.stepsTitle}</span>
              </div>
              <div className="space-y-1.5 pl-6 text-sm text-ink-muted tabular-nums leading-relaxed">
                <p>
                  {NUM_COPY.step1Prefix}{" "}
                  <span className="font-medium text-ink">{result.digitSumExpression}</span>
                </p>
                {result.reductionSteps.map((step, idx) => (
                  <p key={idx}>
                    {NUM_COPY.stepPrefix} {idx + 2}: {NUM_COPY.stepReduceLabel}{" "}
                    <span className="font-medium text-ink">{step.expression}</span>
                  </p>
                ))}
                <p className="text-[var(--soft-green-text)] font-bold pt-1">
                  {NUM_COPY.conclusionPrefix} {result.lifePathNumber}
                  {result.isMasterLifePath ? ` ${NUM_COPY.masterNote}` : ""}
                </p>
              </div>
            </div>

            {/* Core Meaning */}
            <div className="space-y-2.5">
              <h3 className="text-xs font-bold text-ink-muted uppercase tracking-wider">
                {NUM_COPY.s51}
              </h3>
              <p className="text-sm sm:text-[15px] text-ink leading-relaxed bg-surface-raised p-5 rounded-2xl border border-border">
                {activeProfile.meaning}
              </p>
            </div>

            {/* Strengths & Growth Areas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-5 rounded-2xl bg-[var(--soft-green)]/45 border border-primary/25 space-y-2.5">
                <h4 className="text-sm font-bold text-[var(--soft-green-text)]">
                  {NUM_COPY.s52}
                </h4>
                <ul className="space-y-2 text-sm text-ink leading-relaxed">
                  {activeProfile.strengths.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-2 w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-5 rounded-2xl bg-[var(--terra-soft)]/55 border border-accent/25 space-y-2.5">
                <h4 className="text-sm font-bold text-[var(--terra-600)] dark:text-[var(--accent-gold)]">
                  {NUM_COPY.s53}
                </h4>
                <ul className="space-y-2 text-sm text-ink leading-relaxed">
                  {activeProfile.growths.map((item, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span
                        aria-hidden="true"
                        className="mt-2 w-1.5 h-1.5 rounded-full bg-accent flex-shrink-0"
                      />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {/* 4 Core Numbers Summary (Interactive + Distinct Calm Wellness Palette) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              {coreNumberCards.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleCoreCardClick(item.targetTab)}
                  className={`group p-4 rounded-2xl border text-center space-y-2 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 motion-reduce:transition-none motion-reduce:transform-none ${item.cardStyle}`}
                >
                  <p className={`text-xs font-bold tracking-wide ${item.titleStyle}`}>
                    {item.title}
                  </p>
                  <div className="flex justify-center">
                    <span
                      className={`inline-flex items-center justify-center min-w-[3.25rem] h-12 px-3 rounded-xl text-2xl font-extrabold tabular-nums transition-transform duration-200 group-hover:scale-105 motion-reduce:transform-none ${item.badgeStyle}`}
                    >
                      {item.value}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted leading-snug">{item.sub}</p>
                </button>
              ))}
            </div>

            {/* Birth Chart 1 - 9 */}
            <div className="p-5 sm:p-6 rounded-2xl bg-surface-raised border border-border space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold text-ink">
                <Grid3X3 className="w-4 h-4 text-primary" />
                <span>{NUM_COPY.birthChart.title}</span>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-6">
                <div className="grid grid-cols-3 gap-2.5 w-full sm:w-72 flex-shrink-0">
                  {result.birthChartCells.map((cell) => {
                    const isPresent = cell.count > 0;
                    return (
                      <div
                        key={cell.digit}
                        className={`rounded-xl py-3 px-2 text-center border transition-all duration-200 motion-reduce:transition-none ${
                          isPresent
                            ? "bg-[var(--soft-green)] border-primary/40 text-[var(--soft-green-text)] shadow-sm hover:-translate-y-0.5 motion-reduce:transform-none"
                            : "bg-surface-muted/60 border-border text-ink-muted/80"
                        }`}
                      >
                        <div className="text-base font-extrabold tabular-nums tracking-wide">
                          {cell.display ?? "—"}
                        </div>
                        <div className="text-xs mt-0.5 font-medium opacity-80">
                          {NUM_COPY.birthChart.numberPrefix} {cell.digit}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="space-y-2.5 text-sm leading-relaxed">
                  <p className="text-ink">
                    <span className="font-semibold">
                      {NUM_COPY.birthChart.presentLabel}
                    </span>{" "}
                    <span className="font-bold text-[var(--soft-green-text)] tabular-nums">
                      {result.presentDigits.length > 0
                        ? result.presentDigits.join(", ")
                        : NUM_COPY.birthChart.noneText}
                    </span>
                  </p>
                  <p className="text-ink-muted">
                    <span>{NUM_COPY.birthChart.missingLabel}</span>{" "}
                    <span className="font-semibold text-ink tabular-nums">
                      {result.missingDigits.length > 0
                        ? result.missingDigits.join(", ")
                        : NUM_COPY.birthChart.noneText}
                    </span>
                  </p>
                </div>
              </div>
            </div>

            {/* 5 Category Tabs — Segmented Pill Navigation */}
            <div ref={tabsRef} className="space-y-4 scroll-mt-6">
              <div
                role="tablist"
                aria-label={NUM_COPY.s39}
                className="p-1.5 rounded-2xl bg-surface-muted/90 border border-border grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-1.5"
              >
                {tabs.map((tab) => {
                  const Icon = tab.icon;
                  const isActive = activeTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setActiveTab(tab.key)}
                      className={`min-h-[42px] px-3 py-2 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 transition-all duration-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 motion-reduce:transition-none motion-reduce:transform-none ${
                        isActive
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "bg-transparent text-ink-muted hover:bg-surface-raised hover:text-ink"
                      }`}
                    >
                      <Icon className="w-4 h-4 flex-shrink-0" />
                      <span className="truncate">{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Tab Panel */}
              <div
                role="tabpanel"
                key={activeTab}
                className="p-5 sm:p-6 rounded-2xl bg-surface-raised border border-border space-y-4 motion-safe:animate-in motion-safe:fade-in duration-200"
              >
                {activeTab === "personality" && (
                  <>
                    <h4 className="text-base font-bold text-ink">
                      {activeProfile.personalityTab.heading}
                    </h4>
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-primary space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-green-text)]">
                          {NUM_COPY.tabFieldLabels.actionTendency}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.personalityTab.actionTendency}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-accent space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--terra-600)] dark:text-[var(--accent-gold)]">
                          {NUM_COPY.tabFieldLabels.innerDesire}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.personalityTab.innerDesire}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-[var(--blue-accent)] space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-blue-text)]">
                          {NUM_COPY.tabFieldLabels.outerExpression}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.personalityTab.outerExpression}
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {activeTab === "career" && (
                  <>
                    <h4 className="text-base font-bold text-ink">
                      {activeProfile.careerTab.heading}
                    </h4>
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-primary space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-green-text)]">
                          {NUM_COPY.tabFieldLabels.careerStrength}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.careerTab.careerStrength}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-accent space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--terra-600)] dark:text-[var(--accent-gold)]">
                          {NUM_COPY.tabFieldLabels.careerDirection}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.careerTab.careerDirection}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-[var(--blue-accent)] space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-blue-text)]">
                          {NUM_COPY.tabFieldLabels.financeMindset}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.careerTab.financeMindset}
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {activeTab === "relationship" && (
                  <>
                    <h4 className="text-base font-bold text-ink">
                      {activeProfile.relationshipTab.heading}
                    </h4>
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-primary space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-green-text)]">
                          {NUM_COPY.tabFieldLabels.loveStyle}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.relationshipTab.loveStyle}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-accent space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--terra-600)] dark:text-[var(--accent-gold)]">
                          {NUM_COPY.tabFieldLabels.harmonyNote}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.relationshipTab.harmonyNote}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-[var(--blue-accent)] space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-blue-text)]">
                          {NUM_COPY.tabFieldLabels.boundaryTip}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.relationshipTab.boundaryTip}
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {activeTab === "cycles" && (
                  <>
                    <h4 className="text-base font-bold text-ink">
                      {activeProfile.cyclesTab.heading}
                    </h4>
                    <div className="space-y-3">
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-primary space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-green-text)]">
                          {NUM_COPY.tabFieldLabels.growthCycle}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.cyclesTab.growthCycle}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-accent space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--terra-600)] dark:text-[var(--accent-gold)]">
                          {NUM_COPY.tabFieldLabels.currentFocus}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.cyclesTab.currentFocus}
                        </p>
                      </div>
                      <div className="p-4 rounded-xl bg-surface-muted/60 border-l-2 border-[var(--blue-accent)] space-y-1">
                        <p className="text-xs font-bold uppercase tracking-wide text-[var(--soft-blue-text)]">
                          {NUM_COPY.tabFieldLabels.mindfulReminder}
                        </p>
                        <p className="text-sm text-ink leading-relaxed">
                          {activeProfile.cyclesTab.mindfulReminder}
                        </p>
                      </div>
                    </div>
                  </>
                )}

                {activeTab === "nameNumbers" && (
                  <>
                    <h4 className="text-base font-bold text-ink">
                      {NUM_COPY.tabFieldLabels.nameTabHeading}
                    </h4>
                    {result.destinyNumber ? (
                      <div className="space-y-3">
                        <div className="p-4 rounded-xl bg-[var(--terra-soft)]/50 border border-accent/25 space-y-1">
                          <p className="text-sm font-bold text-[var(--terra-600)] dark:text-[var(--accent-gold)] tabular-nums">
                            {NUM_COPY.tabFieldLabels.destinyExplain} ({result.destinyNumber})
                          </p>
                          <p className="text-sm text-ink leading-relaxed">
                            {NUM_COPY.shortNumberTraits[result.destinyNumber]}
                          </p>
                        </div>
                        {result.soulUrgeNumber && (
                          <div className="p-4 rounded-xl bg-[var(--soft-blue)]/50 border border-[var(--blue-accent)]/25 space-y-1">
                            <p className="text-sm font-bold text-[var(--soft-blue-text)] tabular-nums">
                              {NUM_COPY.tabFieldLabels.soulUrgeExplain} ({result.soulUrgeNumber})
                            </p>
                            <p className="text-sm text-ink leading-relaxed">
                              {NUM_COPY.shortNumberTraits[result.soulUrgeNumber]}
                            </p>
                          </div>
                        )}
                        {result.personalityNumber && (
                          <div className="p-4 rounded-xl bg-surface-muted/80 border border-border space-y-1">
                            <p className="text-sm font-bold text-ink tabular-nums">
                              {NUM_COPY.tabFieldLabels.personalityExplain} (
                              {result.personalityNumber})
                            </p>
                            <p className="text-sm text-ink leading-relaxed">
                              {NUM_COPY.shortNumberTraits[result.personalityNumber]}
                            </p>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="text-sm text-ink-muted">
                        {NUM_COPY.tabFieldLabels.nameNoInputNote}
                      </p>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* Reflection Prompt */}
            <div className="p-5 rounded-2xl bg-[var(--soft-blue)]/45 border border-[var(--blue-accent)]/25 space-y-1.5">
              <h4 className="text-sm font-bold text-[var(--soft-blue-text)]">
                {NUM_COPY.s54}
              </h4>
              <p className="text-sm text-ink italic leading-relaxed">
                &ldquo;{activeProfile.question}&rdquo;
              </p>
            </div>

            {/* Privacy Footer (RULE.md 2.5 compliant) */}
            <div className="pt-4 border-t border-border flex items-start gap-2.5 text-xs text-ink-muted">
              <ShieldCheck className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
              <div className="space-y-1 leading-relaxed">
                <p>{NUM_COPY.privacyFooterNote}</p>
                <p className="italic">{NUM_COPY.s37}</p>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* VIP Personal Report Section */}
      <Card className="p-6 md:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Crown className="w-4 h-4 text-accent flex-shrink-0" />
              <h2 className="text-lg font-extrabold text-ink">
                {NUM_COPY.vip.sectionTitle}
              </h2>
              <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold uppercase tracking-wider bg-[var(--terra-soft)] text-[var(--terra-600)] dark:text-[var(--accent-gold)] border border-accent/30">
                {NUM_COPY.vip.badgeLabel}
              </span>
            </div>
            <p className="text-sm text-ink-muted leading-relaxed">
              {NUM_COPY.vip.sectionSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <label
              htmlFor="numerology-vip-year"
              className="text-sm font-medium text-ink-muted whitespace-nowrap"
            >
              {NUM_COPY.vip.yearLabel}
            </label>
            <select
              id="numerology-vip-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="min-h-[40px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3.5 py-1.5 text-sm font-semibold text-ink tabular-nums focus:outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all motion-reduce:transition-none"
            >
              {VIP_YEARS.map((yr) => (
                <option key={yr} value={yr}>
                  {NUM_COPY.vip.yearOptionPrefix} {yr}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* 3 VIP Sub-cards */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {/* Card 1: Birthday Number */}
          <div className="p-5 rounded-2xl bg-surface-muted/75 border border-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">{NUM_COPY.vip.birthdayTitle}</h3>
              {vipReport ? (
                <span className="inline-flex items-center justify-center min-w-[2.25rem] h-8 px-2 rounded-lg bg-[var(--soft-green)] text-[var(--soft-green-text)] text-base font-extrabold tabular-nums">
                  {vipReport.birthdayNumber}
                </span>
              ) : (
                <Lock className="w-4 h-4 text-ink-muted flex-shrink-0" />
              )}
            </div>
            {vipReport ? (
              <div className="space-y-1.5 text-sm text-ink-muted leading-relaxed">
                <p className="text-xs font-semibold text-ink tabular-nums">
                  {NUM_COPY.vip.formulaLabel} {vipReport.birthdayFormula}
                </p>
                <p>{NUM_COPY.shortNumberTraits[vipReport.birthdayNumber]}</p>
              </div>
            ) : (
              <p className="text-sm text-ink-muted leading-relaxed">
                {NUM_COPY.vip.birthdayLockedDesc}
              </p>
            )}
          </div>

          {/* Card 2: Personal Year */}
          <div className="p-5 rounded-2xl bg-surface-muted/75 border border-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">
                {NUM_COPY.vip.personalYearTitlePrefix} {selectedYear}
              </h3>
              {vipReport ? (
                <span className="inline-flex items-center justify-center min-w-[2.25rem] h-8 px-2 rounded-lg bg-[var(--soft-blue)] text-[var(--soft-blue-text)] text-base font-extrabold tabular-nums">
                  {vipReport.personalYearNumber}
                </span>
              ) : (
                <Lock className="w-4 h-4 text-ink-muted flex-shrink-0" />
              )}
            </div>
            {vipReport ? (
              <div className="space-y-1.5 text-sm text-ink-muted leading-relaxed">
                <p className="text-xs font-semibold text-ink tabular-nums">
                  {NUM_COPY.vip.formulaLabel} {vipReport.personalYearFormula}
                </p>
                <p>
                  {NUM_COPY.vip.personalYearMeanings[vipReport.personalYearNumber]}
                </p>
              </div>
            ) : (
              <p className="text-sm text-ink-muted leading-relaxed">
                {NUM_COPY.vip.personalYearLockedDesc}
              </p>
            )}
          </div>

          {/* Card 3: Personal Synthesis */}
          <div className="p-5 rounded-2xl bg-surface-muted/75 border border-border space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-sm font-bold text-ink">
                {NUM_COPY.vip.synthesisTitle}
              </h3>
              {vipReport ? (
                <Sparkles className="w-4 h-4 text-accent flex-shrink-0" />
              ) : (
                <Lock className="w-4 h-4 text-ink-muted flex-shrink-0" />
              )}
            </div>
            {vipReport && result ? (
              <p className="text-sm text-ink-muted leading-relaxed">
                {NUM_COPY.vip.synthesisTemplatePrefix}{" "}
                <strong className="text-ink tabular-nums">{result.lifePathNumber}</strong>{" "}
                {NUM_COPY.vip.synthesisTemplateMid1}{" "}
                <strong className="text-ink tabular-nums">{vipReport.birthdayNumber}</strong>{" "}
                {NUM_COPY.vip.synthesisTemplateMid2}{" "}
                <strong className="text-ink tabular-nums">{vipReport.personalYearNumber}</strong>{" "}
                {NUM_COPY.vip.synthesisTemplateEnd}
              </p>
            ) : (
              <p className="text-sm text-ink-muted leading-relaxed">
                {NUM_COPY.vip.synthesisLockedDesc}
              </p>
            )}
          </div>
        </div>

        {/* Bottom VIP CTA Banner */}
        {!isVip ? (
          <div className="p-4 sm:p-5 rounded-2xl bg-[var(--terra-soft)]/50 border border-accent/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-sm text-ink leading-relaxed">
              {NUM_COPY.vip.ctaPrefix}{" "}
              <strong className="text-ink">{NUM_COPY.vip.sectionTitle}</strong>{" "}
              {NUM_COPY.vip.ctaYearSuffix} {selectedYear}.
            </p>
            <Link
              href="/vip"
              className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl gradient-btn-primary text-sm font-semibold flex-shrink-0 shadow-sm hover:shadow-md active:scale-[0.98] transition-all duration-200 motion-reduce:transition-none motion-reduce:transform-none"
            >
              <Crown className="w-4 h-4 text-primary-foreground" />
              <span>{NUM_COPY.vip.upgradeBtn}</span>
            </Link>
          </div>
        ) : !result ? (
          <div className="p-4 rounded-2xl bg-[var(--soft-green)] border border-primary/30 text-sm text-[var(--soft-green-text)]">
            {NUM_COPY.vip.calculatePrompt}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
