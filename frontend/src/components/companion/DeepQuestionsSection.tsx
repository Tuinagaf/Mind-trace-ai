"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { Sparkles, ShieldCheck, ArrowRight, RotateCcw, Lock } from "lucide-react";
import { ApiError } from "@/lib/apiClient";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";
import {
  DeepQuestionItem,
  DeepQuestionResult,
  getMyConsents,
  startDeepQuestions,
  answerDeepQuestion,
  getDeepQuestionsResult,
} from "./companionApi";

export function DeepQuestionsSection() {
  const copy = COPY_VI.companion.deepQuestions;

  const [checkingConsent, setCheckingConsent] = useState(true);
  const [hasConsent, setHasConsent] = useState(false);

  const [statement, setStatement] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [round, setRound] = useState(1);
  const [maxRounds, setMaxRounds] = useState(8);
  const [question, setQuestion] = useState<DeepQuestionItem | null>(null);
  const [result, setResult] = useState<DeepQuestionResult | null>(null);
  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const check = async () => {
      try {
        const res = await getMyConsents();
        const item = (res?.items || []).find((it) => it.key === "ai_deep_questions");
        if (active) setHasConsent(Boolean(item?.granted));
      } catch {
        if (active) setHasConsent(false);
      } finally {
        if (active) setCheckingConsent(false);
      }
    };
    void check();
    return () => {
      active = false;
    };
  }, []);

  const handleStart = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = statement.trim();
    if (!cleaned || starting) return;
    setStarting(true);
    setError(null);
    setResult(null);
    try {
      const res = await startDeepQuestions(cleaned);
      setSessionId(res.session_id);
      setRound(res.round || 1);
      setMaxRounds(res.max_rounds || 8);
      setQuestion(res.question);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        setHasConsent(false);
      }
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setStarting(false);
    }
  };

  const handleAnswer = async (optionCode: string) => {
    if (!sessionId || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await answerDeepQuestion(sessionId, optionCode);
      setRound(res.round || round);
      if (res.completed) {
        setQuestion(null);
        try {
          const fetched = await getDeepQuestionsResult(sessionId);
          setResult(fetched);
        } catch {
          if (res.result) setResult(res.result);
        }
      } else {
        setQuestion(res.question ?? null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  const handleReset = () => {
    setSessionId(null);
    setQuestion(null);
    setResult(null);
    setStatement("");
    setError(null);
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <h4 className="text-sm font-bold text-ink">{copy.title}</h4>
        </div>
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-surface-muted border border-border text-[11px] font-semibold text-ink">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>{copy.disclaimer}</span>
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs text-accent">
          {error}
        </p>
      )}

      {checkingConsent ? (
        <LoadingSkeleton lines={2} />
      ) : !hasConsent ? (
        <div className="rounded-xl border border-border bg-surface-muted p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2 text-xs text-ink-muted">
            <Lock className="w-4 h-4 text-primary shrink-0 mt-0.5" />
            <p>{copy.consentRequiredDesc}</p>
          </div>
          <Link
            href="/settings"
            className="min-h-[40px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 shrink-0"
          >
            <span>{copy.enableConsentBtn}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      ) : result ? (
        <div className="rounded-xl border border-border bg-surface-muted p-4 space-y-3">
          <h5 className="text-xs font-bold text-ink">{copy.resultTitle}</h5>
          <p className="text-xs text-ink leading-relaxed">{result.message}</p>
          {result.suggested_professionals && result.suggested_professionals.length > 0 && (
            <ul className="space-y-1.5">
              {result.suggested_professionals.map((pro) => (
                <li
                  key={pro.id}
                  className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-ink"
                >
                  {pro.display_name}
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-wrap items-center gap-2 pt-1">
            {result.referral_recommended && (
              <Link
                href="/experts"
                className="min-h-[38px] px-4 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>{copy.viewExpertsBtn}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[38px] px-3.5 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold text-ink inline-flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{copy.restartBtn}</span>
            </button>
          </div>
        </div>
      ) : question ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              {copy.roundPrefix} {round} / {maxRounds}
              {question.dimension_label_vi ? ` • ${question.dimension_label_vi}` : ""}
            </span>
            {submitting && <span>{copy.submittingBtn}</span>}
          </div>
          {question.empathy_vi && (
            <p className="text-xs italic text-ink-muted bg-surface-muted rounded-xl px-3.5 py-2.5 border border-border leading-relaxed">
              {question.empathy_vi}
            </p>
          )}
          <p className="text-xs font-semibold text-ink leading-relaxed">{question.question_vi}</p>
          <div className="grid grid-cols-1 gap-2">
            {(question.options || []).map((opt) => (
              <button
                key={opt.option_code}
                type="button"
                data-testid="deep-question-option-btn"
                disabled={submitting}
                onClick={() => void handleAnswer(opt.option_code)}
                className="min-h-[44px] w-full text-left px-3.5 py-2 rounded-xl border border-border bg-canvas hover:bg-surface-muted hover:border-primary text-xs font-medium text-ink transition-colors motion-reduce:transition-none disabled:opacity-50"
              >
                {opt.label_vi}
              </button>
            ))}
          </div>
        </div>
      ) : (
        <form onSubmit={handleStart} className="flex flex-col sm:flex-row gap-2">
          <input
            type="text"
            maxLength={500}
            value={statement}
            onChange={(e) => setStatement(e.target.value)}
            placeholder={copy.inputPlaceholder}
            className="flex-1 rounded-xl border border-border bg-canvas px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
          />
          <button
            type="submit"
            disabled={starting || !statement.trim()}
            className="min-h-[40px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold disabled:opacity-40 shrink-0"
          >
            {starting ? copy.startingBtn : copy.startBtn}
          </button>
        </form>
      )}
    </div>
  );
}
