"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../../shared/copy/vi";
import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  History,
  ClipboardCheck,
  Sparkles,
  Calendar,
  Filter,
  ArrowRight,
  Server,
  Lock,
  Smile,
  ShieldAlert,
  ChevronRight
} from "lucide-react";
import { formatDateVi } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";

interface HistoryEntry {
  id: string;
  type: "screening" | "ai" | "checkin";
  title: string;
  score: string;
  result: string;
  color: string;
  date: string;
  desc: string;
  isMock: boolean;
  questionnaireCode?: string;
  isCrisis?: boolean;
}

export default function HistoryPage() {
  const { user, isAuthenticated } = useAuth();
  const [filter, setFilter] = useState<"all" | "screening" | "ai">("all");
  const [historyList, setHistoryList] = useState<HistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  // Default baseline historical records (demonstration)
  const defaultHistory: HistoryEntry[] = [
    {
      id: "h_01",
      type: "screening",
      questionnaireCode: "PHQ-9",
      title: COPY_VI.history.s1,
      score: "6 / 27",
      result: COPY_VI.history.s2,
      color: "text-accent",
      date: "2026-11-10T14:30:00Z",
      desc: COPY_VI.history.s3,
      isMock: true,
    },
    {
      id: "h_02",
      type: "ai",
      title: COPY_VI.history.s4,
      score: "Sadness 82%, Anxiety 71%",
      result: COPY_VI.history.s5,
      color: "text-accent",
      date: "2026-11-09T20:15:00Z",
      desc: COPY_VI.history.s6,
      isMock: true,
    },
    {
      id: "h_03",
      type: "screening",
      questionnaireCode: "GAD-7",
      title: COPY_VI.history.s7,
      score: "4 / 21",
      result: COPY_VI.history.s8,
      color: "text-primary",
      date: "2026-11-04T09:00:00Z",
      desc: COPY_VI.history.s9,
      isMock: true,
    },
  ];

  useEffect(() => {
    let isMounted = true;
    async function fetchResults() {
      if (!isAuthenticated) {
        setHistoryList(defaultHistory);
        return;
      }

      setIsLoading(true);
      setErrorMsg(null);
      try {
        const [screeningRes, aiRes] = await Promise.allSettled([
          apiClient.get<any[]>("/questionnaires/user/results"),
          apiClient.get<any[]>("/ai/user/results?limit=50"),
        ]);

        const combined: HistoryEntry[] = [];
        let syncedAny = false;

        if (screeningRes.status === "fulfilled" && Array.isArray(screeningRes.value)) {
          syncedAny = true;
          for (const d of screeningRes.value) {
            combined.push({
              id: d.id,
              type: "screening",
              questionnaireCode: d.questionnaire_code,
              title: `${COPY_VI.history.screeningPrefix} ${d.questionnaire_code}`,
              score: `${d.score} / ${d.max_score}`,
              result: d.severity_label_vi || d.severity_level,
              color: d.score >= 10 ? "text-accent" : "text-primary",
              date: d.created_at,
              desc: d.interpretation_vi || COPY_VI.history.s10,
              isMock: false,
              isCrisis: Boolean(d.is_crisis_signal),
            });
          }
        } else if (screeningRes.status === "rejected" && screeningRes.reason instanceof ApiError && isMounted) {
          if (screeningRes.reason.is_crisis_signal) {
            setCrisisMessage(screeningRes.reason.message);
            setCrisisOpen(true);
          } else {
            setErrorMsg(screeningRes.reason.message);
          }
        }

        if (aiRes.status === "fulfilled" && Array.isArray(aiRes.value)) {
          syncedAny = true;
          for (const r of aiRes.value) {
            const topEmos = Array.isArray(r.emotions)
              ? r.emotions
                  .slice(0, 2)
                  .map((e: any) => `${e.name} ${Math.round((Number(e.confidence) || 0) * 100)}%`)
                  .join(", ")
              : "";
            const sentiment = String(r.sentiment || "neutral").toLowerCase();
            const resultLabel =
              sentiment === "positive"
                ? COPY_VI.history.aiPositiveResult
                : sentiment === "neutral"
                  ? COPY_VI.history.aiNeutralResult
                  : sentiment === "mixed"
                    ? COPY_VI.history.aiMixedResult
                    : COPY_VI.history.aiNegativeResult;
            combined.push({
              id: r.id,
              type: "ai",
              title: COPY_VI.history.aiLiveTitle,
              score: topEmos || resultLabel,
              result: resultLabel,
              color: sentiment === "positive" || sentiment === "neutral" ? "text-primary" : "text-accent",
              date: r.created_at || new Date().toISOString(),
              desc: r.summary || r.supportive_response || COPY_VI.history.s10,
              isMock: Boolean(r.is_mock),
              isCrisis: Array.isArray(r.stress_signals) && r.stress_signals.includes("crisis_signal"),
            });
          }
        }

        if (syncedAny && isMounted) {
          combined.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
          setHistoryList(combined);
          setIsUsingApi(true);
          setIsLoading(false);
          return;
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
      }

      if (isMounted) {
        setHistoryList(defaultHistory);
        setIsUsingApi(false);
        setIsLoading(false);
      }
    }

    fetchResults();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const filtered = historyList.filter((item) => {
    if (filter === "all") return true;
    return item.type === filter;
  });

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-border gap-4">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold mb-1">
            <History className="w-4 h-4" />
            <span>{COPY_VI.history.s11}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-ink">{COPY_VI.history.s12}</h1>
          <p className="text-xs text-ink-muted mt-1">
            
            {COPY_VI.history.s13}
          </p>
        </div>

        {/* Filter chips */}
        <div className="flex flex-wrap items-center gap-1.5 bg-surface-raised p-1 rounded-xl border border-border self-start sm:self-auto max-w-full">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === "all" ? "bg-surface-muted text-ink border border-primary" : "text-ink-muted"
            }`}
          >
            
            {COPY_VI.history.s14}
          </button>
          <button
            type="button"
            onClick={() => setFilter("screening")}
            className={`min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === "screening" ? "bg-surface-muted text-ink border border-primary" : "text-ink-muted"
            }`}
          >
            
            {COPY_VI.history.s15}
          </button>
          <button
            type="button"
            onClick={() => setFilter("ai")}
            className={`min-h-[40px] sm:min-h-[36px] px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === "ai" ? "bg-surface-muted text-ink border border-primary" : "text-ink-muted"
            }`}
          >
            
            {COPY_VI.history.s16}
          </button>
        </div>
      </div>

      {/* Private Data Banner if not logged in */}
      {!isAuthenticated && (
        <div className="p-4 rounded-xl bg-surface-muted border border-primary/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3">
            <Lock className="w-5 h-5 text-accent flex-shrink-0" />
            <div className="text-xs text-ink-muted">
              <span className="font-bold text-ink">{COPY_VI.history.s17} </span>
              
              {COPY_VI.history.s18}
            </div>
          </div>
          <a
            href="/login"
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-surface-muted transition-colors whitespace-nowrap"
          >
            
            {COPY_VI.history.s19}
          </a>
        </div>
      )}

      {/* Status indicator bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted px-1">
        <span>{COPY_VI.history.s20} {filtered.length}  {COPY_VI.history.s21}</span>
        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] px-2 py-0.5 rounded border flex items-center gap-1 ${
              isUsingApi
                ? "bg-surface-muted/15 text-[var(--sage-800)] border-border/30"
                : "bg-accent/10 text-accent border-accent"
            }`}
          >
            <Server className="w-3 h-3" />
            <span>{isUsingApi ? COPY_VI.history.s22 : COPY_VI.history.s23}</span>
          </span>
        </div>
      </div>

      {/* History Items List */}
      {filtered.length === 0 ? (
        <div className="astra-card p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center mx-auto text-primary">
            <History className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink">{COPY_VI.history.s24}</h3>
            <p className="text-xs text-ink-muted">
              
              {COPY_VI.history.s25}
            </p>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/screening"
              className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              
              {COPY_VI.history.s26}
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="astra-card p-5 space-y-3 hover:border-primary/50 transition-colors"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {item.type === "screening" ? (
                    <span className="p-2 rounded-xl bg-primary/20 text-primary">
                      <ClipboardCheck className="w-4 h-4" />
                    </span>
                  ) : (
                    <span className="p-2 rounded-xl bg-primary/20 text-accent">
                      <Sparkles className="w-4 h-4" />
                    </span>
                  )}
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-sm font-bold text-ink">{item.title}</h3>
                      {item.isMock ? (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-accent/10 text-accent border border-accent">
                          
                          {COPY_VI.history.s27}
                        </span>
                      ) : (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-surface-muted/15 text-[var(--sage-800)] border border-border/30">
                          
                          {COPY_VI.history.s28}
                        </span>
                      )}
                      {item.isCrisis && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-surface-muted text-accent border border-accent font-bold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" />  {COPY_VI.history.s29}
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-ink-muted flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" />
                      {formatDateVi(item.date)}
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right pl-10 sm:pl-0">
                  <span className={`text-xs font-bold ${item.color}`}>{item.score}</span>
                  <p className="text-[11px] font-medium text-ink-muted">{item.result}</p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-surface-muted border border-border text-xs text-ink-muted leading-relaxed">
                {item.desc}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Navigation Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl bg-surface border border-border shadow-sm">
        <div className="space-y-1 text-center sm:text-left">
          <h4 className="text-sm font-bold text-ink">{COPY_VI.history.s30}</h4>
          <p className="text-xs text-ink-muted">
            
            {COPY_VI.history.s31}
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center sm:justify-end gap-3">
          <Link
            href="/screening"
            className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md"
          >
            <span>{COPY_VI.history.s32}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/ai-analysis"
            className="px-4 py-2 rounded-xl text-xs font-medium bg-surface-muted text-ink border border-border hover:border-primary transition-colors"
          >
            
            {COPY_VI.history.s33}
          </Link>
        </div>
      </div>
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}
