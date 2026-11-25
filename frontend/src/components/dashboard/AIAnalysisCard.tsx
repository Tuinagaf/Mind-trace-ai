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
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#4A6B5D]/20 text-[#9A5D3F]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#232925]">{COPY_VI.dashboard.aiTitle}</h3>
              <p className="text-[11px] text-[#646D67]">{COPY_VI.dashboard.aiSubtitle}</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/ai-analysis"
              className="min-h-[44px] inline-flex items-center text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F3EFE9] text-[#4A6B5D] border border-[#E6E1D8] hover:bg-[#4A6B5D] hover:text-white transition-colors"
            >
              {COPY_VI.dashboard.aiOpenFull}
            </Link>
          </div>
        </div>

        {/* Input box */}
        <div className="space-y-2 mb-4">
          <label className="text-xs text-[#646D67] font-medium block">
            {COPY_VI.dashboard.aiInputLabel}
          </label>
          <div className="relative">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder={COPY_VI.dashboard.aiInputPlaceholder}
              className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl p-3 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D] resize-none"
            />
            <button
              onClick={handleAnalyze}
              disabled={loading || !text.trim()}
              className="absolute right-3 bottom-3 min-h-[44px] px-3 py-1.5 rounded-lg gradient-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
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

        {/* Output Visualization */}
        {result && (
          <div className="bg-[#FAF8F5] border border-[#E6E1D8] rounded-xl p-4 space-y-3 animate-in fade-in duration-300">
            {/* Top row: Sentiment & Mock indicator */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#646D67]">{COPY_VI.dashboard.aiDominantSentiment}</span>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#F3EFE9] text-[#9A5D3F] border border-[#9A5D3F] uppercase">
                  {result.sentiment === "negative" ? COPY_VI.dashboard.aiNegativeLabel : result.sentiment}
                </span>
              </div>
              {result.is_mock && (
                <span className="text-[10px] text-[#9A5D3F] bg-[#C98A6B]/10 border border-[#9A5D3F] px-2 py-0.5 rounded">
                  {COPY_VI.dashboard.aiDemoBadge}
                </span>
              )}
            </div>

            {/* Emotions breakdown with confidence bars */}
            <div>
              <p className="text-[11px] text-[#646D67] font-semibold mb-1.5">{COPY_VI.dashboard.aiEmotionSpectrum}</p>
              <div className="space-y-1.5">
                {result.emotions.map((emo, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#232925]">{emo.name}</span>
                      <span className="text-[#4A6B5D] font-medium">{Math.round(emo.confidence * 100)}%</span>
                    </div>
                    <div className="w-full bg-[#FFFFFF] h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-[#4A6B5D] to-[#6B8CAE] h-full rounded-full transition-all duration-500"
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
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#F3EFE9] text-[#646D67] border border-[#E6E1D8]">
                  #{t}
                </span>
              ))}
              {result.stress_signals.map((s, idx) => (
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#F3EFE9] text-[#9A5D3F] border border-[#9A5D3F]">
                  ⚠️ {s}
                </span>
              ))}
            </div>

            {/* Supportive feedback */}
            <div className="p-2.5 rounded-lg bg-[#F3EFE9] border border-[#4A6B5D]/30">
              <p className="text-[11px] text-[#232925] leading-relaxed">
                💡 <span className="text-[#646D67]">{result.supportive_response}</span>
              </p>
            </div>

            {/* Required Disclaimer */}
            <p className="text-[9px] text-[#646D67] italic flex items-center gap-1 border-t border-[#E6E1D8] pt-2">
              <AlertCircle className="w-3 h-3 text-[#9A5D3F] flex-shrink-0" />
              <span>{result.disclaimer}</span>
            </p>
          </div>
        )}
      </div>

      {!result && (
        <div className="p-3 rounded-xl bg-[#F3EFE9] border border-[#E6E1D8] flex items-center gap-2.5 text-xs text-[#646D67]">
          <CheckCircle2 className="w-4 h-4 text-[#4A6B5D] flex-shrink-0" />
          <span>{COPY_VI.dashboard.aiEmptyHint}</span>
        </div>
      )}
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </Card>
  );
}
