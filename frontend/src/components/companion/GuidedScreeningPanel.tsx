"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ClipboardCheck, ArrowRight, RotateCcw, ShieldCheck } from "lucide-react";
import { ApiError } from "@/lib/apiClient";
import { COPY_VI } from "../../../../shared/copy/vi";
import {
  ScreeningQuestion,
  ScreeningSessionResult,
  startScreeningSession,
  submitScreeningAnswer,
  getScreeningSessionResult,
} from "./companionApi";

export function GuidedScreeningPanel() {
  const copy = COPY_VI.companion.screening;

  const [sessionId, setSessionId] = useState<string | null>(null);
  const [question, setQuestion] = useState<ScreeningQuestion | null>(null);
  const [answeredCount, setAnsweredCount] = useState(0);
  const [maxRounds, setMaxRounds] = useState(6);
  const [result, setResult] = useState<ScreeningSessionResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleStart = async () => {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const res = await startScreeningSession();
      setSessionId(res.session.id);
      setQuestion(res.question);
      setAnsweredCount(0);
      setMaxRounds(res.max_rounds || 6);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setLoading(false);
    }
  };

  const handleSelectOption = async (optionCode: string) => {
    if (!sessionId || !question || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await submitScreeningAnswer(sessionId, question.item_code, optionCode);
      setAnsweredCount(res.answered_count);
      if (res.completed) {
        setQuestion(null);
        try {
          const fetched = await getScreeningSessionResult(sessionId);
          setResult(fetched);
        } catch {
          if (res.result) {
            setResult(res.result);
          }
        }
      } else {
        setQuestion(res.next_question ?? null);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setSubmitting(false);
    }
  };

  const levelLabel = (code: string): string => {
    if (code === "elevated") return copy.levelElevated;
    if (code === "moderate") return copy.levelModerate;
    return copy.levelLow;
  };

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4 astra-card">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex items-center gap-2">
          <ClipboardCheck className="w-5 h-5 text-primary shrink-0" />
          <h3 className="text-base font-bold text-ink">{copy.title}</h3>
        </div>
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-surface-muted border border-border text-xs font-semibold text-ink">
          <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
          <span>{copy.disclaimer}</span>
        </span>
      </div>

      {error && (
        <p role="alert" className="text-xs text-accent">
          {error}
        </p>
      )}

      {!sessionId && !result && (
        <div className="rounded-2xl border border-border bg-surface p-6 text-center space-y-4">
          <p className="text-sm text-ink-muted max-w-xl mx-auto leading-relaxed">
            {copy.introDescription}
          </p>
          <button
            type="button"
            disabled={loading}
            onClick={handleStart}
            className="min-h-[44px] px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-semibold disabled:opacity-50 transition-opacity motion-reduce:transition-none"
          >
            {loading ? copy.startingBtn : copy.startBtn}
          </button>
        </div>
      )}

      {question && !result && (
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
          <div className="flex items-center justify-between text-xs text-ink-muted">
            <span>
              {copy.progressPrefix} {answeredCount + 1} / {maxRounds}
            </span>
            {submitting && <span>{copy.submitting}</span>}
          </div>
          <p className="text-sm font-semibold text-ink leading-relaxed">
            {question.question_vi}
          </p>
          <div className="grid grid-cols-1 gap-2">
            {(question.options || []).map((opt) => (
              <button
                key={opt.option_code}
                type="button"
                data-testid="screening-option-btn"
                disabled={submitting}
                onClick={() => handleSelectOption(opt.option_code)}
                className="min-h-[44px] w-full text-left px-4 py-2.5 rounded-xl border border-border bg-canvas hover:bg-surface-muted hover:border-primary text-xs font-medium text-ink transition-colors motion-reduce:transition-none disabled:opacity-50"
              >
                {opt.label_vi}
              </button>
            ))}
          </div>
        </div>
      )}

      {result && (
        <div className="rounded-2xl border border-border bg-surface p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-ink">{copy.resultTitle}</h4>
            <span className="px-3 py-1 rounded-full bg-surface-muted border border-border text-xs font-semibold text-primary">
              {levelLabel(result.level_code)}
            </span>
          </div>

          {result.level_code === "elevated" && (
            <div className="rounded-xl border border-accent bg-surface-muted p-4 space-y-3">
              {result.message && (
                <p className="text-xs text-ink leading-relaxed font-medium">
                  {result.message}
                </p>
              )}
              <div className="space-y-2">
                <p className="text-xs font-bold text-ink">{copy.suggestedExpertsTitle}</p>
                {result.suggested_professionals && result.suggested_professionals.length > 0 ? (
                  <ul className="space-y-1.5">
                    {result.suggested_professionals.map((pro) => (
                      <li
                        key={pro.id}
                        className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-ink"
                      >
                        {pro.display_name}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-ink-muted">{copy.noExpertsHint}</p>
                )}
                <Link
                  href="/experts"
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold"
                >
                  <span>{copy.viewExpertsBtn}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          )}

          {result.scale_note && (
            <p className="text-[11px] text-ink-muted">
              {copy.scaleNotePrefix} {result.scale_note}
            </p>
          )}

          <div className="pt-2">
            <button
              type="button"
              onClick={handleStart}
              disabled={loading}
              className="min-h-[40px] px-4 py-2 rounded-xl border border-border bg-canvas text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-surface-muted transition-colors motion-reduce:transition-none"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{copy.restartBtn}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
