"use client";

import React, { useEffect, useState } from "react";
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

  const handleCalculate = () => {
    if (!birthDate) return;
    const calculated = calculateNumerologyProfile(fullName, birthDate);
    setResult(calculated);
    setActiveTab("personality");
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

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-border pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[var(--sage-800)] text-xs font-semibold mb-1">
            <Compass className="w-4 h-4 text-[var(--sage-800)]" />
            <span>{NUM_COPY.s38}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-ink">{NUM_COPY.s39}</h1>
          <p className="text-xs text-ink-muted mt-1">{NUM_COPY.s40}</p>
        </div>

        <Link
          href="/vip"
          className={`inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none flex-shrink-0 ${
            isVip
              ? "bg-[var(--sage-soft)] border-primary/40 text-[var(--sage-800)]"
              : "bg-terra-soft border-accent/40 text-accent hover:bg-surface-muted"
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
      <div className="p-4 rounded-2xl bg-[var(--sage-soft)] border border-primary/30 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--sage-800)] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--sage-800)] leading-relaxed">
          <p className="font-semibold text-[var(--sage-800)] mb-0.5">{NUM_COPY.s41}</p>
          {NUM_COPY.s42} <strong>{NUM_COPY.s43}</strong> {NUM_COPY.s44}
        </div>
      </div>

      {/* Form Input */}
      <Card className="p-6 md:p-8 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="numerology-full-name"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {NUM_COPY.s45}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="numerology-full-name"
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={NUM_COPY.s46}
                className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="numerology-birth-date"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {NUM_COPY.s47}
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="numerology-birth-date"
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button
            type="button"
            onClick={handleCalculate}
            className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none"
          >
            <Sparkles className="w-4 h-4 text-accent" />
            <span>{NUM_COPY.s48}</span>
          </button>
        </div>
      </Card>

      {/* Results Display */}
      {result && activeProfile && (
        <Card className="p-6 md:p-8 space-y-6 motion-safe:animate-in motion-safe:fade-in duration-300">
          {/* Top Header */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-5 border-b border-border gap-4">
            <div className="space-y-1">
              <p className="text-[11px] text-[var(--sage-800)] font-semibold uppercase tracking-wider">
                {NUM_COPY.s49}{" "}
                {result.fullName ? `${result.fullName.toUpperCase()} • ` : ""}
                {NUM_COPY.birthDateMetaPrefix} {result.birthDate}
              </p>
              <h2 className="text-xl font-extrabold text-ink">{NUM_COPY.s50}</h2>
            </div>

            <div className="w-16 h-16 rounded-2xl bg-surface-muted border-2 border-primary/40 flex items-center justify-center flex-shrink-0">
              <span className="text-3xl font-black text-accent">
                {result.lifePathNumber}
              </span>
            </div>
          </div>

          {/* Detailed Calculation Steps */}
          <div className="p-4 rounded-xl bg-surface-muted border border-border space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--sage-800)]">
              <ListChecks className="w-4 h-4 text-primary" />
              <span>{NUM_COPY.stepsTitle}</span>
            </div>
            <div className="space-y-1 pl-6 text-xs text-ink-muted font-mono">
              <p>
                {NUM_COPY.step1Prefix} {result.digitSumExpression}
              </p>
              {result.reductionSteps.map((step, idx) => (
                <p key={idx}>
                  {NUM_COPY.stepPrefix} {idx + 2}: {NUM_COPY.stepReduceLabel}{" "}
                  {step.expression}
                </p>
              ))}
              <p className="text-ink font-semibold pt-0.5">
                {NUM_COPY.conclusionPrefix} {result.lifePathNumber}
                {result.isMasterLifePath ? ` ${NUM_COPY.masterNote}` : ""}
              </p>
            </div>
          </div>

          {/* Core Meaning */}
          <div className="space-y-2">
            <h3 className="text-xs font-bold text-ink-muted uppercase tracking-wider">
              {NUM_COPY.s51}
            </h3>
            <p className="text-sm text-ink leading-relaxed bg-surface-raised p-4 rounded-xl border border-border">
              {activeProfile.meaning}
            </p>
          </div>

          {/* Strengths & Growth Areas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-surface-muted border border-border space-y-2">
              <h4 className="text-xs font-bold text-[var(--sage-800)]">{NUM_COPY.s52}</h4>
              <ul className="space-y-1.5 text-xs text-ink-muted leading-relaxed">
                {activeProfile.strengths.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-surface-muted border border-border space-y-2">
              <h4 className="text-xs font-bold text-accent">{NUM_COPY.s53}</h4>
              <ul className="space-y-1.5 text-xs text-ink-muted leading-relaxed">
                {activeProfile.growths.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* 4 Core Numbers Summary */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            {[
              {
                title: NUM_COPY.coreNumbers.lifePathTitle,
                value: String(result.lifePathNumber),
                sub: NUM_COPY.coreNumbers.lifePathSub,
              },
              {
                title: NUM_COPY.coreNumbers.destinyTitle,
                value: result.destinyNumber ? String(result.destinyNumber) : "—",
                sub: NUM_COPY.coreNumbers.destinySub,
              },
              {
                title: NUM_COPY.coreNumbers.soulUrgeTitle,
                value: result.soulUrgeNumber ? String(result.soulUrgeNumber) : "—",
                sub: NUM_COPY.coreNumbers.soulUrgeSub,
              },
              {
                title: NUM_COPY.coreNumbers.personalityTitle,
                value: result.personalityNumber ? String(result.personalityNumber) : "—",
                sub: NUM_COPY.coreNumbers.personalitySub,
              },
            ].map((item) => (
              <div
                key={item.title}
                className="p-4 rounded-xl bg-surface-raised border border-border text-center space-y-1"
              >
                <p className="text-xs font-semibold text-ink-muted">{item.title}</p>
                <p className="text-2xl font-black text-ink">{item.value}</p>
                <p className="text-[11px] text-ink-muted">{item.sub}</p>
              </div>
            ))}
          </div>

          {/* Birth Chart 1 - 9 */}
          <div className="p-5 rounded-xl bg-surface-raised border border-border space-y-4">
            <div className="flex items-center gap-2 text-xs font-bold text-ink">
              <Grid3X3 className="w-4 h-4 text-primary" />
              <span>{NUM_COPY.birthChart.title}</span>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center gap-6">
              <div className="grid grid-cols-3 gap-2.5 w-full sm:w-64 flex-shrink-0">
                {result.birthChartCells.map((cell) => {
                  const isPresent = cell.count > 0;
                  return (
                    <div
                      key={cell.digit}
                      className={`rounded-xl py-3 px-2 text-center border transition-colors motion-reduce:transition-none ${
                        isPresent
                          ? "bg-[var(--sage-soft)] border-primary/40 text-[var(--sage-800)]"
                          : "bg-surface-muted/60 border-border text-ink-muted"
                      }`}
                    >
                      <div className="text-sm font-extrabold">
                        {cell.display ?? "—"}
                      </div>
                      <div className="text-[11px] mt-0.5 opacity-80">
                        {NUM_COPY.birthChart.numberPrefix} {cell.digit}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-2 text-xs leading-relaxed">
                <p className="text-ink">
                  <span className="font-semibold">
                    {NUM_COPY.birthChart.presentLabel}
                  </span>{" "}
                  <span className="font-bold text-[var(--sage-800)]">
                    {result.presentDigits.length > 0
                      ? result.presentDigits.join(", ")
                      : NUM_COPY.birthChart.noneText}
                  </span>
                </p>
                <p className="text-ink-muted">
                  <span>{NUM_COPY.birthChart.missingLabel}</span>{" "}
                  <span className="font-semibold text-ink">
                    {result.missingDigits.length > 0
                      ? result.missingDigits.join(", ")
                      : NUM_COPY.birthChart.noneText}
                  </span>
                </p>
              </div>
            </div>
          </div>

          {/* 5 Category Tabs */}
          <div className="space-y-4">
            <div
              role="tablist"
              aria-label={NUM_COPY.s39}
              className="flex flex-wrap gap-2"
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
                    className={`min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold border flex items-center gap-2 transition-colors motion-reduce:transition-none ${
                      isActive
                        ? "bg-primary text-primary-foreground border-primary"
                        : "bg-surface-raised text-ink border-[var(--border-strong)] hover:bg-surface-muted"
                    }`}
                  >
                    <Icon className="w-3.5 h-3.5" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>

            {/* Active Tab Panel */}
            <div
              role="tabpanel"
              className="p-5 rounded-xl bg-surface-raised border border-border space-y-3"
            >
              {activeTab === "personality" && (
                <>
                  <h4 className="text-sm font-bold text-ink">
                    {activeProfile.personalityTab.heading}
                  </h4>
                  <div className="space-y-2 text-xs text-ink-muted leading-relaxed">
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.actionTendency}
                      </strong>{" "}
                      {activeProfile.personalityTab.actionTendency}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.innerDesire}
                      </strong>{" "}
                      {activeProfile.personalityTab.innerDesire}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.outerExpression}
                      </strong>{" "}
                      {activeProfile.personalityTab.outerExpression}
                    </p>
                  </div>
                </>
              )}

              {activeTab === "career" && (
                <>
                  <h4 className="text-sm font-bold text-ink">
                    {activeProfile.careerTab.heading}
                  </h4>
                  <div className="space-y-2 text-xs text-ink-muted leading-relaxed">
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.careerStrength}
                      </strong>{" "}
                      {activeProfile.careerTab.careerStrength}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.careerDirection}
                      </strong>{" "}
                      {activeProfile.careerTab.careerDirection}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.financeMindset}
                      </strong>{" "}
                      {activeProfile.careerTab.financeMindset}
                    </p>
                  </div>
                </>
              )}

              {activeTab === "relationship" && (
                <>
                  <h4 className="text-sm font-bold text-ink">
                    {activeProfile.relationshipTab.heading}
                  </h4>
                  <div className="space-y-2 text-xs text-ink-muted leading-relaxed">
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.loveStyle}
                      </strong>{" "}
                      {activeProfile.relationshipTab.loveStyle}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.harmonyNote}
                      </strong>{" "}
                      {activeProfile.relationshipTab.harmonyNote}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.boundaryTip}
                      </strong>{" "}
                      {activeProfile.relationshipTab.boundaryTip}
                    </p>
                  </div>
                </>
              )}

              {activeTab === "cycles" && (
                <>
                  <h4 className="text-sm font-bold text-ink">
                    {activeProfile.cyclesTab.heading}
                  </h4>
                  <div className="space-y-2 text-xs text-ink-muted leading-relaxed">
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.growthCycle}
                      </strong>{" "}
                      {activeProfile.cyclesTab.growthCycle}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.currentFocus}
                      </strong>{" "}
                      {activeProfile.cyclesTab.currentFocus}
                    </p>
                    <p>
                      <strong className="text-ink">
                        {NUM_COPY.tabFieldLabels.mindfulReminder}
                      </strong>{" "}
                      {activeProfile.cyclesTab.mindfulReminder}
                    </p>
                  </div>
                </>
              )}

              {activeTab === "nameNumbers" && (
                <>
                  <h4 className="text-sm font-bold text-ink">
                    {NUM_COPY.tabFieldLabels.nameTabHeading}
                  </h4>
                  {result.destinyNumber ? (
                    <div className="space-y-2 text-xs text-ink-muted leading-relaxed">
                      <p>
                        <strong className="text-ink">
                          {NUM_COPY.tabFieldLabels.destinyExplain} ({result.destinyNumber})
                        </strong>{" "}
                        {NUM_COPY.shortNumberTraits[result.destinyNumber]}
                      </p>
                      {result.soulUrgeNumber && (
                        <p>
                          <strong className="text-ink">
                            {NUM_COPY.tabFieldLabels.soulUrgeExplain} ({result.soulUrgeNumber})
                          </strong>{" "}
                          {NUM_COPY.shortNumberTraits[result.soulUrgeNumber]}
                        </p>
                      )}
                      {result.personalityNumber && (
                        <p>
                          <strong className="text-ink">
                            {NUM_COPY.tabFieldLabels.personalityExplain} ({result.personalityNumber})
                          </strong>{" "}
                          {NUM_COPY.shortNumberTraits[result.personalityNumber]}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-ink-muted">
                      {NUM_COPY.tabFieldLabels.nameNoInputNote}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Reflection Prompt */}
          <div className="p-4 rounded-xl bg-surface-raised border border-border space-y-1.5">
            <h4 className="text-xs font-bold text-ink">{NUM_COPY.s54}</h4>
            <p className="text-xs text-ink-muted italic leading-relaxed">
              &ldquo;{activeProfile.question}&rdquo;
            </p>
          </div>

          {/* Privacy Footer (RULE.md 2.5 compliant) */}
          <div className="pt-3 border-t border-border flex items-start gap-2 text-[11px] text-ink-muted">
            <ShieldCheck className="w-4 h-4 text-[var(--sage-800)] flex-shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p>{NUM_COPY.privacyFooterNote}</p>
              <p className="italic">{NUM_COPY.s37}</p>
            </div>
          </div>
        </Card>
      )}

      {/* VIP Personal Report Section */}
      <Card className="p-6 md:p-8 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Crown className="w-4 h-4 text-accent flex-shrink-0" />
              <h2 className="text-base font-extrabold text-ink">
                {NUM_COPY.vip.sectionTitle}
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-terra-soft text-accent border border-accent/30">
                {NUM_COPY.vip.badgeLabel}
              </span>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed">
              {NUM_COPY.vip.sectionSubtitle}
            </p>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            <label
              htmlFor="numerology-vip-year"
              className="text-xs font-medium text-ink-muted whitespace-nowrap"
            >
              {NUM_COPY.vip.yearLabel}
            </label>
            <select
              id="numerology-vip-year"
              value={selectedYear}
              onChange={(e) => setSelectedYear(Number(e.target.value))}
              className="min-h-[38px] bg-surface-muted border border-[var(--border-strong)] rounded-xl px-3 py-1.5 text-xs font-semibold text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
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
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {/* Card 1: Birthday Number */}
          <div className="p-4 rounded-xl bg-surface-muted/70 border border-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-ink">{NUM_COPY.vip.birthdayTitle}</h3>
              {vipReport ? (
                <span className="text-base font-black text-primary">
                  {vipReport.birthdayNumber}
                </span>
              ) : (
                <Lock className="w-3.5 h-3.5 text-ink-muted flex-shrink-0" />
              )}
            </div>
            {vipReport ? (
              <div className="space-y-1.5 text-xs text-ink-muted leading-relaxed">
                <p className="font-mono text-[11px] text-ink">
                  {NUM_COPY.vip.formulaLabel} {vipReport.birthdayFormula}
                </p>
                <p>{NUM_COPY.shortNumberTraits[vipReport.birthdayNumber]}</p>
              </div>
            ) : (
              <p className="text-xs text-ink-muted leading-relaxed">
                {NUM_COPY.vip.birthdayLockedDesc}
              </p>
            )}
          </div>

          {/* Card 2: Personal Year */}
          <div className="p-4 rounded-xl bg-surface-muted/70 border border-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-ink">
                {NUM_COPY.vip.personalYearTitlePrefix} {selectedYear}
              </h3>
              {vipReport ? (
                <span className="text-base font-black text-primary">
                  {vipReport.personalYearNumber}
                </span>
              ) : (
                <Lock className="w-3.5 h-3.5 text-ink-muted flex-shrink-0" />
              )}
            </div>
            {vipReport ? (
              <div className="space-y-1.5 text-xs text-ink-muted leading-relaxed">
                <p className="font-mono text-[11px] text-ink">
                  {NUM_COPY.vip.formulaLabel} {vipReport.personalYearFormula}
                </p>
                <p>
                  {NUM_COPY.vip.personalYearMeanings[vipReport.personalYearNumber]}
                </p>
              </div>
            ) : (
              <p className="text-xs text-ink-muted leading-relaxed">
                {NUM_COPY.vip.personalYearLockedDesc}
              </p>
            )}
          </div>

          {/* Card 3: Personal Synthesis */}
          <div className="p-4 rounded-xl bg-surface-muted/70 border border-border space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-xs font-bold text-ink">
                {NUM_COPY.vip.synthesisTitle}
              </h3>
              {vipReport ? (
                <Sparkles className="w-3.5 h-3.5 text-accent flex-shrink-0" />
              ) : (
                <Lock className="w-3.5 h-3.5 text-ink-muted flex-shrink-0" />
              )}
            </div>
            {vipReport && result ? (
              <p className="text-xs text-ink-muted leading-relaxed">
                {NUM_COPY.vip.synthesisTemplatePrefix}{" "}
                <strong className="text-ink">{result.lifePathNumber}</strong>{" "}
                {NUM_COPY.vip.synthesisTemplateMid1}{" "}
                <strong className="text-ink">{vipReport.birthdayNumber}</strong>{" "}
                {NUM_COPY.vip.synthesisTemplateMid2}{" "}
                <strong className="text-ink">{vipReport.personalYearNumber}</strong>{" "}
                {NUM_COPY.vip.synthesisTemplateEnd}
              </p>
            ) : (
              <p className="text-xs text-ink-muted leading-relaxed">
                {NUM_COPY.vip.synthesisLockedDesc}
              </p>
            )}
          </div>
        </div>

        {/* Bottom VIP CTA Banner */}
        {!isVip ? (
          <div className="p-4 rounded-xl bg-surface-muted border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-ink-muted leading-relaxed">
              {NUM_COPY.vip.ctaPrefix}{" "}
              <strong className="text-ink">{NUM_COPY.vip.sectionTitle}</strong>{" "}
              {NUM_COPY.vip.ctaYearSuffix} {selectedYear}.
            </p>
            <Link
              href="/vip"
              className="inline-flex items-center justify-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold flex-shrink-0 transition-colors motion-reduce:transition-none"
            >
              <Crown className="w-4 h-4 text-accent" />
              <span>{NUM_COPY.vip.upgradeBtn}</span>
            </Link>
          </div>
        ) : !result ? (
          <div className="p-3.5 rounded-xl bg-[var(--sage-soft)] border border-primary/30 text-xs text-[var(--sage-800)]">
            {NUM_COPY.vip.calculatePrompt}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
