"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  ClipboardList,
  AlertCircle,
  ShieldAlert,
  ArrowRight,
  ArrowLeft,
  CheckCircle,
  RefreshCw,
  PhoneCall,
  Sparkles,
  History,
  CheckCircle2,
  Server
} from "lucide-react";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import { ScreeningV2Section } from "@/components/screening/ScreeningV2Section";
import { Questionnaire, ScreeningResult } from "@/types";
import { COPY_VI } from "../../../../../shared/copy/vi";
import { CRISIS_HOTLINE_VI } from "@/lib/utils";

const EMPTY_QUESTIONNAIRE: Questionnaire = {
  id: "",
  code: "PHQ-9",
  title: "",
  description: "",
  disclaimer: "",
  estimatedMinutes: 0,
  questionsCount: 0,
  questions: [],
  options: [],
};

export default function ScreeningPage() {
  const [questionnaires, setQuestionnaires] = useState<Questionnaire[]>([]);
  const [selectedQuestionnaire, setSelectedQuestionnaire] = useState<Questionnaire>(EMPTY_QUESTIONNAIRE);
  const [inProgress, setInProgress] = useState(false);
  const [currentQuestionIndex, setCurrentQuestionIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [result, setResult] = useState<ScreeningResult | null>(null);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>(COPY_VI.screening.sourceDefault);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  // Attempt to fetch questionnaires list from backend API on mount
  useEffect(() => {
    let isMounted = true;
    async function loadQuestionnaires() {
      try {
        const data = await apiClient.get<any[]>("/questionnaires");
        if (Array.isArray(data) && data.length > 0 && isMounted) {
          setIsUsingApi(true);
          setDataSourceLabel(COPY_VI.screening.sourceApi);
        }
      } catch (err) {
        if (err instanceof ApiError && isMounted) {
          if (err.is_crisis_signal) {
            setCrisisMessage(err.message);
            setCrisisOpen(true);
          } else {
            setErrorMsg(err.message);
          }
        }
        // Fallback to local standardized questionnaires
        if (isMounted) {
          setIsUsingApi(false);
          setDataSourceLabel(COPY_VI.screening.sourceMock);
        }
      }
    }
    loadQuestionnaires();
    return () => {
      isMounted = false;
    };
  }, []);

  const startTest = (q: Questionnaire, prefilledAnswers?: Record<string, number>) => {
    setSelectedQuestionnaire(q);
    setAnswers(prefilledAnswers ?? {});
    setCurrentQuestionIndex(0);
    setResult(null);
    setInProgress(true);
  };

  const handleStartTier2FromQuick = (
    scaleCode: "PHQ-9" | "GAD-7",
    reusableAnswers: Record<string, number>
  ) => {
    const target = questionnaires.find((item) => item.code === scaleCode);
    if (!target) return;
    const prefix = scaleCode === "PHQ-9" ? "phq9_" : "gad7_";
    const filtered: Record<string, number> = {};
    for (const [k, v] of Object.entries(reusableAnswers)) {
      if (k.startsWith(prefix)) filtered[k] = v;
    }
    startTest(target, filtered);
  };

  const handleSelectOption = (questionId: string, value: number) => {
    setAnswers((prev) => ({
      ...prev,
      [questionId]: value,
    }));
  };

  const currentQ = selectedQuestionnaire.questions[currentQuestionIndex];
  const isLastQuestion = currentQuestionIndex === selectedQuestionnaire.questions.length - 1;
  const currentAnswer = currentQ ? answers[currentQ.id] : undefined;

  const nextQuestion = () => {
    if (currentAnswer === undefined) return;
    if (isLastQuestion) {
      handleSubmitTest();
    } else {
      setCurrentQuestionIndex((prev) => prev + 1);
    }
  };

  const prevQuestion = () => {
    if (currentQuestionIndex > 0) {
      setCurrentQuestionIndex((prev) => prev - 1);
    }
  };

  const handleSubmitTest = async () => {
    setIsSubmitting(true);

    // Calculate sum of score
    let totalScore = 0;
    Object.values(answers).forEach((val) => {
      totalScore += val;
    });

    // Check crisis signal (PHQ-9 question 9 > 0)
    const isCrisis =
      selectedQuestionnaire.code === "PHQ-9" &&
      (answers["phq9_9"] ?? 0) > 0;

    // Try submitting to backend API if available
    try {
      const apiData = await apiClient.post<any>(`/questionnaires/${selectedQuestionnaire.code}/submit`, { answers });
      setResult({
        id: apiData.id,
        questionnaireCode: apiData.questionnaire_code,
        questionnaireTitle: selectedQuestionnaire.title,
        score: apiData.score,
        maxScore: apiData.max_score,
        severityLevel: apiData.severity_level,
        severityLabelVi: apiData.severity_label_vi,
        interpretationVi: apiData.interpretation_vi,
        recommendationsVi: apiData.recommendations_vi,
        isCrisisSignal: apiData.is_crisis_signal,
        createdAt: apiData.created_at,
        is_mock: false,
      } as ScreeningResult);
      if (apiData.is_crisis_signal) {
        setCrisisOpen(true);
      }
      setIsUsingApi(true);
      setInProgress(false);
      setIsSubmitting(false);
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setErrorMsg(err.message);
        }
      }
      // Fallback to strict local evaluation if API is offline
    }

    // Local clinical rule-based calculation (Standard PHQ-9 & GAD-7)
    let severityLevel: ScreeningResult["severityLevel"] = "minimal";
    let severityLabelVi: string = COPY_VI.screening.minimalSeverity;
    let interpretationVi: string =
      COPY_VI.screening.minimalInterp;
    let recommendationsVi: string[] = [
      COPY_VI.screening.minimalRec1,
      COPY_VI.screening.minimalRec2,
    ];

    if (selectedQuestionnaire.code === "PHQ-9") {
      if (totalScore >= 20) {
        severityLevel = "severe";
        severityLabelVi = COPY_VI.screening.phqSevereSeverity;
        interpretationVi =
          COPY_VI.screening.phqSevereInterp;
        recommendationsVi = [
          COPY_VI.screening.phqSevereRec1,
          COPY_VI.screening.phqSevereRec2,
          COPY_VI.screening.phqSevereRec3,
        ];
      } else if (totalScore >= 15) {
        severityLevel = "moderately_severe";
        severityLabelVi = COPY_VI.screening.phqModSevereSeverity;
        interpretationVi =
          COPY_VI.screening.phqModSevereInterp;
        recommendationsVi = [
          COPY_VI.screening.phqModSevereRec1,
          COPY_VI.screening.phqModSevereRec2,
          COPY_VI.screening.phqModSevereRec3,
        ];
      } else if (totalScore >= 10) {
        severityLevel = "moderate";
        severityLabelVi = COPY_VI.screening.phqModSeverity;
        interpretationVi =
          COPY_VI.screening.phqModInterp;
        recommendationsVi = [
          COPY_VI.screening.phqModRec1,
          COPY_VI.screening.phqModRec2,
          COPY_VI.screening.phqModRec3,
        ];
      } else if (totalScore >= 5) {
        severityLevel = "mild";
        severityLabelVi = COPY_VI.screening.phqMildSeverity;
        interpretationVi =
          COPY_VI.screening.phqMildInterp;
        recommendationsVi = [
          COPY_VI.screening.phqMildRec1,
          COPY_VI.screening.phqMildRec2,
          COPY_VI.screening.phqMildRec3,
        ];
      }
    } else if (selectedQuestionnaire.code === "GAD-7") {
      if (totalScore >= 15) {
        severityLevel = "severe";
        severityLabelVi = COPY_VI.screening.gadSevereSeverity;
        interpretationVi = COPY_VI.screening.gadSevereInterp;
        recommendationsVi = [
          COPY_VI.screening.gadSevereRec1,
          COPY_VI.screening.gadSevereRec2,
        ];
      } else if (totalScore >= 10) {
        severityLevel = "moderate";
        severityLabelVi = COPY_VI.screening.gadModSeverity;
        interpretationVi = COPY_VI.screening.gadModInterp;
        recommendationsVi = [
          COPY_VI.screening.gadModRec1,
          COPY_VI.screening.gadModRec2,
        ];
      } else if (totalScore >= 5) {
        severityLevel = "mild";
        severityLabelVi = COPY_VI.screening.gadMildSeverity;
        interpretationVi = COPY_VI.screening.gadMildInterp;
        recommendationsVi = [
          COPY_VI.screening.gadMildRec1,
          COPY_VI.screening.gadMildRec2,
        ];
      }
    }

    const calculated: ScreeningResult = {
      id: "scr_" + Date.now(),
      questionnaireCode: selectedQuestionnaire.code,
      questionnaireTitle: selectedQuestionnaire.title,
      score: totalScore,
      maxScore: selectedQuestionnaire.questions.length * 3,
      severityLevel,
      severityLabelVi,
      interpretationVi,
      recommendationsVi,
      isCrisisSignal: isCrisis,
      createdAt: new Date().toISOString(),
      is_mock: true,
    };

    setResult(calculated);
    setInProgress(false);
    setIsSubmitting(false);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Page Header */}
      <div className="border-b border-border pb-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold mb-1">
            <ClipboardList className="w-4 h-4" />
            <span>{COPY_VI.screening.eyebrow}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-ink">{COPY_VI.screening.pageTitle}</h1>
          <p className="text-xs text-ink-muted mt-1">
            {COPY_VI.screening.pageSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
              isUsingApi
                ? "bg-surface-muted/15 text-primary border-border/30"
                : "bg-surface-muted/10 text-accent border-accent"
            }`}
          >
            <Server className="w-3 h-3" />
            <span>{isUsingApi ? COPY_VI.screening.statusApi : COPY_VI.screening.statusLocal}</span>
          </span>
        </div>
      </div>

      {/* Clinical Disclaimer Banner */}
      <div className="p-4 rounded-2xl bg-surface-muted border border-accent flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-accent flex-shrink-0 mt-0.5" />
        <div className="text-xs text-ink-muted leading-relaxed">
          <p className="font-semibold text-ink mb-0.5">{COPY_VI.screening.medicalBannerTitle}</p>
          {COPY_VI.screening.medicalBannerPrefix} <strong>{COPY_VI.screening.medicalBannerStrong}</strong> {COPY_VI.screening.medicalBannerSuffix}
        </div>
      </div>

      {/* State 1: Choose Questionnaire */}
      {!inProgress && !result && (
        <div className="space-y-6">
          <ScreeningV2Section onStartTier2={handleStartTier2FromQuick} />

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
            <h2 className="text-base font-bold text-ink">{COPY_VI.screening.listHeading}</h2>
            <Link
              href="/history"
              className="min-h-[44px] text-sm font-medium text-primary hover:underline inline-flex items-center gap-1.5 transition-colors"
            >
              <History className="w-4 h-4" />
              <span>{COPY_VI.screening.historyLink}</span>
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* PHQ-9 Card */}
            <div className="astra-card p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 whitespace-nowrap">
                    Thang PHQ-9
                  </span>
                  <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                    {COPY_VI.screening.phqMeta}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-ink">{questionnaires[0]?.title ?? "PHQ-9"}</h3>
                {questionnaires[0]?.description && (
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {questionnaires[0].description}
                  </p>
                )}
                <div className="text-xs text-ink bg-primary/5 p-3.5 rounded-xl border border-primary/20 leading-relaxed">
                  {COPY_VI.screening.phqRec}
                </div>
              </div>
              <button
                onClick={() => questionnaires[0] && startTest(questionnaires[0])}
                className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
              >
                <span>{COPY_VI.screening.startPhq}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>

            {/* GAD-7 Card */}
            <div className="astra-card p-6 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold px-2.5 py-1 rounded-lg bg-primary/10 text-primary border border-primary/25 whitespace-nowrap">
                    Thang GAD-7
                  </span>
                  <span className="text-xs font-medium text-ink-muted whitespace-nowrap">
                    {COPY_VI.screening.gadMeta}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-ink">{questionnaires[1]?.title ?? "GAD-7"}</h3>
                {questionnaires[1]?.description && (
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {questionnaires[1].description}
                  </p>
                )}
                <div className="text-xs text-ink bg-primary/5 p-3.5 rounded-xl border border-primary/20 leading-relaxed">
                  {COPY_VI.screening.gadRec}
                </div>
              </div>
              <button
                onClick={() => questionnaires[1] && startTest(questionnaires[1])}
                className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold flex items-center justify-center gap-2"
              >
                <span>{COPY_VI.screening.startGad}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* State 2: One-Question-At-A-Time Quiz */}
      {inProgress && currentQ && (
        <div className="astra-card p-6 md:p-8 space-y-6">
          {/* Progress Header */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-primary">{selectedQuestionnaire.code}</span>
              <span className="text-ink-muted">
                {COPY_VI.screening.questionPrefix} {currentQuestionIndex + 1} / {selectedQuestionnaire.questions.length}
              </span>
            </div>
            {/* Progress Bar */}
            <div className="w-full bg-canvas h-2 rounded-full overflow-hidden border border-border">
              <div
                className="bg-primary h-full transition-all duration-300 motion-reduce:transition-none"
                style={{
                  width: `${((currentQuestionIndex + 1) / selectedQuestionnaire.questions.length) * 100}%`,
                }}
              />
            </div>
          </div>

          {/* Question Text */}
          <div className="py-4 border-y border-border space-y-2">
            <p className="text-xs text-ink-muted">{COPY_VI.screening.questionPrompt}</p>
            <h2 className="text-base md:text-lg font-bold text-ink leading-snug">
              {currentQ.text}
            </h2>
            {currentQ.subText && (
              <p className="text-xs text-ink-muted italic">{currentQ.subText}</p>
            )}
          </div>

          {/* 4 Standard Clinical Options */}
          <div className="space-y-2.5">
            {selectedQuestionnaire.options.map((opt) => {
              const isSelected = currentAnswer === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => handleSelectOption(currentQ.id, opt.value)}
                  className={`w-full p-4 rounded-xl text-left text-xs font-medium border transition-all flex items-center justify-between ${
                    isSelected
                      ? "bg-surface-muted border-primary text-ink"
                      : "bg-surface border-border text-ink-muted hover:bg-surface-muted hover:text-ink"
                  }`}
                >
                  <span>{opt.label}</span>
                  <div
                    className={`w-5 h-5 rounded-full border flex items-center justify-center ${
                      isSelected ? "border-primary bg-primary" : "border-border"
                    }`}
                  >
                    {isSelected && <span className="w-2 h-2 rounded-full bg-white" />}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Navigation Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-border">
            <button
              type="button"
              onClick={prevQuestion}
              disabled={currentQuestionIndex === 0}
              className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-medium border border-[var(--border-strong)] text-ink-muted hover:text-ink hover:bg-surface-muted disabled:opacity-30 flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
              <span>{COPY_VI.screening.prevQuestion}</span>
            </button>

            <button
              type="button"
              onClick={nextQuestion}
              disabled={currentAnswer === undefined || isSubmitting}
              className="min-h-[44px] px-5 sm:px-6 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-2 disabled:opacity-40 ml-auto"
            >
              {isSubmitting ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>{COPY_VI.screening.calculating}</span>
                </>
              ) : (
                <>
                  <span>{isLastQuestion ? COPY_VI.screening.finishAndView : COPY_VI.screening.nextQuestion}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </>
              )}
            </button>
          </div>
        </div>
      )}

      {/* State 3: Screening Results View */}
      {result && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Crisis signal warning if question 9 was positive */}
          {result.isCrisisSignal && (
            <div className="p-5 rounded-2xl bg-surface-muted border-2 border-accent space-y-3 shadow-lg">
              <div className="flex items-center gap-2 text-accent font-bold text-sm">
                <ShieldAlert className="w-6 h-6 animate-pulse" />
                <span>{COPY_VI.screening.crisisTitle}</span>
              </div>
              <p className="text-xs text-ink leading-relaxed">
                {COPY_VI.screening.crisisBody}
              </p>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <a
                  href={`tel:${CRISIS_HOTLINE_VI.phone}`}
                  className="px-4 py-2 rounded-xl bg-accent text-white font-bold text-xs flex items-center gap-2 shadow-md hover:opacity-90"
                >
                  <PhoneCall className="w-4 h-4" />
                  <span>{COPY_VI.screening.crisisCallPrefix} {CRISIS_HOTLINE_VI.phone} {COPY_VI.screening.crisisCallSuffix}</span>
                </a>
              </div>
            </div>
          )}

          {/* Main Result Card */}
          <div className="astra-card p-6 md:p-8 space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between pb-4 border-b border-border gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-[11px] font-semibold text-primary uppercase tracking-wider">
                    {COPY_VI.screening.resultPrefix} {result.questionnaireCode}
                  </span>
                  {(result as any).is_mock && (
                    <span className="text-[10px] px-2 py-0.5 rounded bg-surface-muted/10 text-accent border border-accent">
                      {COPY_VI.screening.mockBadge}
                    </span>
                  )}
                </div>
                <h2 className="text-xl font-bold text-ink mt-1">{result.questionnaireTitle}</h2>
              </div>
              <div className="text-right">
                <span className="text-xs text-ink-muted">{COPY_VI.screening.totalScoreLabel}</span>
                <p className="text-3xl font-extrabold text-accent">
                  {result.score} <span className="text-sm font-normal text-ink-muted">/ {result.maxScore}</span>
                </p>
              </div>
            </div>

            {/* Severity Pill */}
            <div className="p-4 rounded-xl bg-canvas border border-border flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="text-xs text-ink-muted">{COPY_VI.screening.severityLabel}</span>
                <p className="text-sm font-bold text-ink mt-0.5">{result.severityLabelVi}</p>
              </div>
              <span className="px-3 py-1 rounded-full text-xs font-semibold bg-surface-muted text-primary border border-primary">
                Rule-Based Clinical Standard
              </span>
            </div>

            {/* Clinical Interpretation */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider">{COPY_VI.screening.detailHeading}</h4>
              <p className="text-xs text-ink leading-relaxed bg-surface-muted p-4 rounded-xl border border-border">
                {result.interpretationVi}
              </p>
            </div>

            {/* Recommendations */}
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-ink-muted uppercase tracking-wider">{COPY_VI.screening.actionsHeading}</h4>
              <div className="space-y-2">
                {result.recommendationsVi.map((rec, idx) => (
                  <div key={idx} className="flex items-start gap-2.5 text-xs text-ink">
                    <CheckCircle className="w-4 h-4 text-primary flex-shrink-0 mt-0.5" />
                    <span>{rec}</span>
                  </div>
                ))}
              </div>
            </div>

            {/* AI Supportive Insight (Clear Separation) */}
            <div className="p-4 rounded-xl bg-surface-muted border border-primary/30 space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-primary">
                <Sparkles className="w-4 h-4 text-accent" />
                <span>{COPY_VI.screening.aiPerspectiveTitle}</span>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                {COPY_VI.screening.aiPerspectiveQuote}
              </p>
            </div>

            {/* Actions */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-border">
              <button
                type="button"
                onClick={() => {
                  setResult(null);
                  setInProgress(false);
                }}
                className="px-4 py-2 rounded-xl text-xs font-medium border border-[var(--border-strong)] text-ink hover:bg-surface-muted flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{COPY_VI.screening.retryAnotherBtn}</span>
              </button>

              <Link
                href="/history"
                className="px-4 py-2 rounded-xl text-xs font-semibold gradient-btn-primary flex items-center gap-1.5"
              >
                <History className="w-3.5 h-3.5" />
                <span>{COPY_VI.screening.viewHistoryBtn}</span>
              </Link>
            </div>
          </div>
        </div>
      )}
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}
