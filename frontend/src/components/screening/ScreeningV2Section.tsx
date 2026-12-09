"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  RefreshCw,
  ShieldAlert,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  getScreeningV2Registry,
  submitDass21Full,
  submitDass21Stress,
  submitQuickScreening,
  type Dass21FullResult,
  type Dass21StressResult,
  type QuickScreeningResult,
  type ScaleDefinition,
} from "@/lib/screeningV2Api";
import { COPY_VI } from "../../../../shared/copy/vi";

interface ScreeningV2SectionProps {
  onStartTier2?: (scaleCode: "PHQ-9" | "GAD-7", reusableAnswers: Record<string, number>) => void;
}

type ActiveScale = "PHQ-4" | "DASS-21-STRESS" | "DASS-21" | null;

export function ScreeningV2Section({ onStartTier2 }: ScreeningV2SectionProps) {
  const c = COPY_VI.screeningV2;

  const [phq4Scale, setPhq4Scale] = useState<ScaleDefinition | null>(null);
  const [dassScale, setDassScale] = useState<ScaleDefinition | null>(null);
  const [dassFullScale, setDassFullScale] = useState<ScaleDefinition | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [activeScale, setActiveScale] = useState<ActiveScale>(null);
  const [stepIndex, setStepIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [safetyValue, setSafetyValue] = useState<number | undefined>(undefined);
  const [submitting, setSubmitting] = useState(false);

  const [quickResult, setQuickResult] = useState<QuickScreeningResult | null>(null);
  const [dassResult, setDassResult] = useState<Dass21StressResult | null>(null);
  const [dassFullResult, setDassFullResult] = useState<Dass21FullResult | null>(null);

  useEffect(() => {
    let mounted = true;
    async function load() {
      setLoading(true);
      try {
        const res = await getScreeningV2Registry();
        if (!mounted) return;
        setPhq4Scale(res.scales["PHQ-4"] ?? null);
        setDassScale(res.scales["DASS-21-STRESS"] ?? null);
        setDassFullScale(res.scales["DASS-21"] ?? null);
      } catch {
        if (mounted) setErrorMsg(c.loadError);
      } finally {
        if (mounted) setLoading(false);
      }
    }
    void load();
    return () => {
      mounted = false;
    };
  }, [c.loadError]);

  const startScale = (code: "PHQ-4" | "DASS-21-STRESS" | "DASS-21") => {
    setActiveScale(code);
    setStepIndex(0);
    setAnswers({});
    setSafetyValue(undefined);
    setQuickResult(null);
    setDassResult(null);
    setDassFullResult(null);
    setErrorMsg(null);
  };

  const resetAll = () => {
    setActiveScale(null);
    setStepIndex(0);
    setAnswers({});
    setSafetyValue(undefined);
    setQuickResult(null);
    setDassResult(null);
    setDassFullResult(null);
    setErrorMsg(null);
  };

  const currentDef =
    activeScale === "PHQ-4"
      ? phq4Scale
      : activeScale === "DASS-21-STRESS"
        ? dassScale
        : activeScale === "DASS-21"
          ? dassFullScale
          : null;
  const totalSteps = currentDef
    ? currentDef.questions.length + (activeScale === "PHQ-4" && currentDef.safety_item ? 1 : 0)
    : 0;
  const isSafetyStep =
    activeScale === "PHQ-4" &&
    currentDef !== null &&
    Boolean(currentDef.safety_item) &&
    stepIndex === currentDef.questions.length;
  const currentQuestion =
    currentDef && !isSafetyStep ? currentDef.questions[stepIndex] : null;
  const selectedVal = isSafetyStep
    ? safetyValue
    : currentQuestion
      ? answers[currentQuestion.id]
      : undefined;
  const isLastStep = totalSteps > 0 && stepIndex === totalSteps - 1;

  const handleSelectOption = (value: number) => {
    if (isSafetyStep) {
      setSafetyValue(value);
    } else if (currentQuestion) {
      setAnswers((prev) => ({ ...prev, [currentQuestion.id]: value }));
    }
  };

  const handleNextOrSubmit = async () => {
    if (selectedVal === undefined || !activeScale) return;
    if (!isLastStep) {
      setStepIndex((prev) => prev + 1);
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      if (activeScale === "PHQ-4") {
        const res = await submitQuickScreening(answers, safetyValue);
        setQuickResult(res);
      } else if (activeScale === "DASS-21") {
        const res = await submitDass21Full(answers);
        setDassFullResult(res);
      } else {
        const res = await submitDass21Stress(answers);
        setDassResult(res);
      }
      setActiveScale(null);
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <LoadingSkeleton lines={3} />;
  }

  if (!phq4Scale && !dassScale && !dassFullScale) {
    return <EmptyState title={c.emptyTitle} description={c.emptyDesc} />;
  }

  const subscaleLabel = (sub?: string) => {
    if (sub === "depression") return c.subscaleDepression;
    if (sub === "anxiety") return c.subscaleAnxiety;
    if (sub === "stress") return c.subscaleStress;
    return sub;
  };

  return (
    <section className="space-y-5">
      <div className="space-y-1">
        <h2 className="text-base font-bold text-ink">{c.sectionTitle}</h2>
        <p className="text-sm text-ink-muted leading-relaxed">{c.sectionSubtitle}</p>
      </div>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}

      {/* Selection Cards */}
      {!activeScale && !quickResult && !dassResult && !dassFullResult && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {phq4Scale && (
            <Card className="p-6 flex flex-col justify-between gap-5 border-primary/25">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                    <Sparkles className="w-3.5 h-3.5 shrink-0" />
                    <span>{phq4Scale.code}</span>
                  </span>
                  <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                    {c.tier1Badge}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink leading-snug">{phq4Scale.title}</h3>
                <p className="text-sm text-ink-muted leading-relaxed">{phq4Scale.description}</p>
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={() => startScale("PHQ-4")}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 motion-reduce:transition-none"
              >
                <span>{c.startPhq4Btn}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Button>
            </Card>
          )}

          {dassScale && (
            <Card className="p-6 flex flex-col justify-between gap-5 border-primary/25">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>{dassScale.code}</span>
                  </span>
                  <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                    {c.dassBadge}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink leading-snug">{dassScale.title}</h3>
                <p className="text-sm text-ink-muted leading-relaxed">{dassScale.description}</p>
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={() => startScale("DASS-21-STRESS")}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 motion-reduce:transition-none"
              >
                <span>{c.startDassBtn}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Button>
            </Card>
          )}

          {dassFullScale && (
            <Card className="p-6 flex flex-col justify-between gap-5 border-primary/25">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 inline-flex items-center gap-1.5 whitespace-nowrap shrink-0">
                    <Activity className="w-3.5 h-3.5 shrink-0" />
                    <span>{dassFullScale.code}</span>
                  </span>
                  <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                    {c.dassFullBadge}
                  </span>
                </div>
                <h3 className="text-base font-bold text-ink leading-snug">{dassFullScale.title}</h3>
                <p className="text-sm text-ink-muted leading-relaxed">
                  {dassFullScale.description}
                </p>
              </div>
              <Button
                type="button"
                variant="primary"
                onClick={() => startScale("DASS-21")}
                className="w-full min-h-[44px] flex items-center justify-center gap-2 motion-reduce:transition-none"
              >
                <span>{c.startDassFullBtn}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </Button>
            </Card>
          )}
        </div>
      )}

      {/* Active Quiz Flow */}
      {activeScale && currentDef && (
        <Card className="p-6 space-y-5">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-primary">{currentDef.code}</span>
              <span className="text-ink-muted">
                {c.questionCounter} {stepIndex + 1} / {totalSteps}
              </span>
            </div>
            <div className="w-full bg-canvas h-2 rounded-full overflow-hidden border border-border">
              <div
                className="bg-primary h-full transition-all duration-300 motion-reduce:transition-none"
                style={{ width: `${((stepIndex + 1) / totalSteps) * 100}%` }}
              />
            </div>
          </div>

          <div className="py-3 border-y border-border space-y-2">
            {isSafetyStep && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-muted text-accent border border-accent">
                <ShieldAlert className="w-3.5 h-3.5" />
                <span>{c.safetyBadge}</span>
              </span>
            )}
            {!isSafetyStep && activeScale === "DASS-21" && currentQuestion?.subscale && (
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/25">
                {subscaleLabel(currentQuestion.subscale)}
              </span>
            )}
            <h3 className="text-base font-bold text-ink leading-snug">
              {isSafetyStep ? currentDef.safety_item?.text : currentQuestion?.text}
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {currentDef.options.map((opt) => {
              const chosen = selectedVal === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectOption(opt.value)}
                  className={`min-h-[44px] p-3.5 rounded-xl border text-left text-xs font-medium transition-colors motion-reduce:transition-none ${
                    chosen
                      ? "bg-primary/10 border-primary text-ink font-semibold"
                      : "bg-surface-muted border-border text-ink-muted hover:text-ink hover:border-primary/50"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                onClick={resetAll}
                className="min-h-[44px] motion-reduce:transition-none"
              >
                {c.cancelBtn}
              </Button>
              {stepIndex > 0 && (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setStepIndex((prev) => prev - 1)}
                  className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>{c.prevBtn}</span>
                </Button>
              )}
            </div>
            <Button
              type="button"
              variant="primary"
              disabled={selectedVal === undefined || submitting}
              onClick={handleNextOrSubmit}
              className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
            >
              <span>{submitting ? c.submittingBtn : isLastStep ? c.submitBtn : c.nextBtn}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Button>
          </div>
        </Card>
      )}

      {/* PHQ-4 Result */}
      {quickResult && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <span className="text-xs font-bold text-primary">{quickResult.questionnaire_code}</span>
              <h3 className="text-lg font-extrabold text-ink mt-0.5">
                {quickResult.score} / {quickResult.max_score} · {quickResult.severity_label_vi}
              </h3>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="px-3 py-1 rounded-xl bg-surface-muted border border-border text-ink">
                {c.phq2Label}: <strong>{quickResult.phq2_score}/6</strong>
              </span>
              <span className="px-3 py-1 rounded-xl bg-surface-muted border border-border text-ink">
                {c.gad2Label}: <strong>{quickResult.gad2_score}/6</strong>
              </span>
            </div>
          </div>

          {quickResult.is_crisis_signal && (
            <Alert variant="crisis" className="space-y-2">
              <p className="text-xs font-bold">{c.crisisTitle}</p>
              <p className="text-xs">{c.crisisDesc}</p>
              <Link
                href="/experts"
                className="inline-flex min-h-[44px] items-center px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold"
              >
                {c.connectExpertBtn}
              </Link>
            </Alert>
          )}

          <p className="text-xs text-ink leading-relaxed">{quickResult.interpretation_vi}</p>

          <div className="space-y-1.5">
            {quickResult.recommendations_vi.map((rec, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-ink-muted">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>{rec}</span>
              </div>
            ))}
          </div>

          {quickResult.recommended_tier2.length > 0 && onStartTier2 && (
            <div className="p-4 rounded-xl bg-surface-muted border border-primary/30 space-y-2.5">
              <p className="text-xs font-semibold text-ink">{c.recommendedTier2Heading}</p>
              <div className="flex flex-wrap gap-2">
                {quickResult.recommended_tier2.map((code) => (
                  <Button
                    key={code}
                    type="button"
                    variant="primary"
                    onClick={() =>
                      onStartTier2(code as "PHQ-9" | "GAD-7", quickResult.reusable_answers)
                    }
                    className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
                  >
                    <span>
                      {c.continuePrefix} {code}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Button>
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end pt-2 border-t border-border">
            <Button
              type="button"
              variant="secondary"
              onClick={resetAll}
              className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{c.retryBtn}</span>
            </Button>
          </div>
        </Card>
      )}

      {/* DASS-21 Stress Result */}
      {dassResult && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <span className="text-xs font-bold text-primary">{dassResult.questionnaire_code}</span>
              <h3 className="text-lg font-extrabold text-ink mt-0.5">
                {dassResult.score} / {dassResult.max_score} · {dassResult.severity_label_vi}
              </h3>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="px-3 py-1 rounded-xl bg-surface-muted border border-border text-ink">
                {c.rawScoreLabel}: <strong>{dassResult.raw_score}/21</strong>
              </span>
              <span className="px-3 py-1 rounded-xl bg-primary/10 border border-primary/25 text-primary">
                {c.normalizedScoreLabel}: <strong>{dassResult.score}/42</strong>
              </span>
            </div>
          </div>

          <p className="text-xs text-ink leading-relaxed">{dassResult.interpretation_vi}</p>

          <div className="space-y-1.5">
            {dassResult.recommendations_vi.map((rec, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-ink-muted">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>{rec}</span>
              </div>
            ))}
          </div>

          <div className="flex justify-end pt-2 border-t border-border">
            <Button
              type="button"
              variant="secondary"
              onClick={resetAll}
              className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{c.retryBtn}</span>
            </Button>
          </div>
        </Card>
      )}

      {/* Full 21-item DASS-21 Result */}
      {dassFullResult && (
        <Card className="p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
            <div>
              <span className="text-xs font-bold text-primary">
                {dassFullResult.questionnaire_code}
              </span>
              <h3 className="text-base font-extrabold text-ink mt-0.5">
                {c.dassFullSummaryTitle}
              </h3>
            </div>
            <span className="px-3 py-1 rounded-xl text-xs font-semibold bg-primary/10 border border-primary/25 text-primary">
              {dassFullResult.severity_label_vi}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {(["depression", "anxiety", "stress"] as const).map((key) => {
              const sub = dassFullResult.subscales[key];
              return (
                <div
                  key={key}
                  className="p-4 rounded-xl bg-surface-muted border border-border space-y-1.5"
                >
                  <p className="text-xs font-bold text-ink">{sub.label_vi}</p>
                  <p className="text-xl font-extrabold text-primary">
                    {sub.score} / {sub.max_score}
                  </p>
                  <p className="text-[11px] font-semibold text-ink-muted">
                    {sub.severity_label_vi} ({c.rawScoreLabel}: {sub.raw_score}/21)
                  </p>
                </div>
              );
            })}
          </div>

          <p className="text-xs text-ink leading-relaxed">{dassFullResult.interpretation_vi}</p>

          <div className="space-y-1.5">
            {dassFullResult.recommendations_vi.map((rec, idx) => (
              <div key={idx} className="flex items-start gap-2 text-xs text-ink-muted">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                <span>{rec}</span>
              </div>
            ))}
          </div>

          <p className="text-[11px] text-ink-muted italic">{dassFullResult.disclaimer_vi}</p>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
            <Link
              href={`/experts?topic=${encodeURIComponent("Căng thẳng")}&reason=${encodeURIComponent(
                `Kết quả DASS-21 (${dassFullResult.severity_label_vi}): ${dassFullResult.interpretation_vi}`
              )}`}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-white hover:opacity-95 transition-opacity motion-reduce:transition-none"
            >
              <span>{c.connectExpertBtn}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Button
              type="button"
              variant="secondary"
              onClick={resetAll}
              className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{c.retryBtn}</span>
            </Button>
          </div>
        </Card>
      )}
    </section>
  );
}
