"use client";

import React, { useState } from "react";
import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../shared/copy/vi";
import Link from "next/link";
import { Sparkles, Send, AlertCircle, RefreshCw, CheckCircle2, ArrowRight } from "lucide-react";
import { AIEmotionAnalysis } from "@/types";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";

export function AIAnalysisCard() {
  const [text, setText] = useState<string>(
    COPY_VI.dashboard.aiDefaultInput
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIEmotionAnalysis | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  const handleAnalyze = async () => {
    if (!text.trim()) return;
    setLoading(true);
    setErrorMsg(null);

    try {
      const data = await apiClient.post<AIEmotionAnalysis>("/ai/analyze-emotion", { text });
      setResult(data);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setErrorMsg(err.message);
        }
      }
      // Offline fallback
      setResult({
        sentiment: "negative",
        emotions: [
          { name: COPY_VI.dashboard.aiDemoSadness, confidence: 0.82 },
          { name: COPY_VI.dashboard.aiDemoAnxiety, confidence: 0.71 },
        ],
        topics: [COPY_VI.dashboard.aiDemoTopic1, COPY_VI.dashboard.aiDemoTopic2],
        stress_signals: [COPY_VI.dashboard.aiDemoStress1, COPY_VI.dashboard.aiDemoStress2],
        summary: COPY_VI.dashboard.aiDemoSummary,
        supportive_response: COPY_VI.dashboard.aiDemoSupport,
        disclaimer: COPY_VI.dashboard.aiDemoDisclaimer,
        is_mock: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between gap-2 pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 rounded-lg bg-primary/20 text-accent shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink truncate">{COPY_VI.dashboard.aiTitle}</h3>
              <p className="text-[11px] text-ink-muted truncate">{COPY_VI.dashboard.aiSubtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/ai-analysis"
              className="min-h-[38px] sm:min-h-[44px] inline-flex items-center text-[10px] font-semibold px-2.5 py-0.5 rounded-full bg-surface-muted text-primary border border-border hover:bg-primary hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              {COPY_VI.dashboard.aiOpenFull}
            </Link>
          </div>
        </div>

        {/* Input box */}
        <div className="space-y-2 mb-4">
          <label className="text-xs text-ink-muted font-medium block">
            {COPY_VI.dashboard.aiInputLabel}
          </label>
          <div className="space-y-2.5">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={COPY_VI.dashboard.aiInputPlaceholder}
              className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl p-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none resize-none"
            />
            <div className="flex justify-end">
              <button
                type="button"
                onClick={handleAnalyze}
                disabled={loading || !text.trim()}
                className="min-h-[40px] px-4 py-2 rounded-lg gradient-btn-primary text-xs font-semibold flex items-center gap-1.5 disabled:opacity-50"
              >
                {loading ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin motion-reduce:animate-none" />
                    <span>{COPY_VI.dashboard.aiAnalyzing}</span>
                  </>
                ) : (
                  <>
                    <Send className="w-3.5 h-3.5" />
                    <span>{COPY_VI.dashboard.aiAnalyzeBtn}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Output Visualization */}
        {result && (
          <div className="bg-surface-muted border border-border rounded-xl p-4 space-y-3 animate-in fade-in duration-300">
            {/* Top row: Sentiment & Engine indicator */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs text-ink-muted">{COPY_VI.dashboard.aiDominantSentiment}</span>
                <span
                  className={`px-2.5 py-0.5 rounded-md text-[11px] font-bold border ${
                    result.sentiment === "positive"
                      ? "bg-primary/10 text-primary border-primary/30"
                      : result.sentiment === "neutral"
                        ? "bg-surface-raised text-ink border-border"
                        : "bg-surface-muted text-accent border-accent"
                  }`}
                >
                  {result.sentiment === "positive"
                    ? COPY_VI.dashboard.aiPositiveLabel
                    : result.sentiment === "neutral"
                      ? COPY_VI.dashboard.aiNeutralLabel
                      : result.sentiment === "mixed"
                        ? COPY_VI.dashboard.aiMixedLabel
                        : COPY_VI.dashboard.aiNegativeLabel}
                </span>
              </div>
              {result.is_mock ? (
                <span className="text-[10px] text-accent bg-accent/10 border border-accent px-2 py-0.5 rounded">
                  {COPY_VI.dashboard.aiDemoBadge}
                </span>
              ) : (
                <span className="text-[10px] text-primary bg-primary/10 border border-primary/30 px-2 py-0.5 rounded font-semibold">
                  {COPY_VI.dashboard.aiLiveBadge}
                </span>
              )}
            </div>

            {/* Emotions breakdown with confidence bars */}
            <div>
              <p className="text-[11px] text-ink-muted font-semibold mb-1.5">{COPY_VI.dashboard.aiEmotionSpectrum}</p>
              <div className="space-y-1.5">
                {result.emotions.map((emo, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-ink">{emo.name}</span>
                      <span className="text-primary font-medium">{Math.round(emo.confidence * 100)}%</span>
                    </div>
                    <div className="w-full bg-surface-raised h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-primary h-full rounded-full transition-all duration-500 motion-reduce:transition-none"
                        style={{ width: `${emo.confidence * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Topics & Stress signals */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.topics.map((t, idx) => (
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-surface-muted text-ink-muted border border-border">
                  #{t}
                </span>
              ))}
              {result.stress_signals.map((s, idx) => (
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-surface-muted text-accent border border-accent">
                  ⚠️ {s}
                </span>
              ))}
            </div>

            {/* Supportive feedback */}
            <div className="p-2.5 rounded-lg bg-surface-muted border border-primary/30">
              <p className="text-[11px] text-ink leading-relaxed">
                💡 <span className="text-ink-muted">{result.supportive_response}</span>
              </p>
            </div>

            {/* Required Disclaimer */}
            <p className="text-[9px] text-ink-muted italic flex items-center gap-1 border-t border-border pt-2">
              <AlertCircle className="w-3 h-3 text-accent flex-shrink-0" />
              <span>{result.disclaimer}</span>
            </p>
          </div>
        )}
      </div>

      {!result && (
        <div className="p-3 rounded-xl bg-surface-muted border border-border flex items-center gap-2.5 text-xs text-ink-muted">
          <CheckCircle2 className="w-4 h-4 text-primary flex-shrink-0" />
          <span>{COPY_VI.dashboard.aiEmptyHint}</span>
        </div>
      )}
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </Card>
  );
}
