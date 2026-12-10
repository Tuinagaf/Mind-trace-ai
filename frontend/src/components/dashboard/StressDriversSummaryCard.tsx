"use client";

import React from "react";
import Link from "next/link";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCircle2,
  MessageSquareHeart,
  Minus,
  Sparkles,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import type { DashboardStressSummaryApi } from "@/types";
import { cn } from "@/lib/utils";
import { COPY_VI } from "../../../../shared/copy/vi";

interface StressDriversSummaryCardProps {
  data: DashboardStressSummaryApi | null | undefined;
}

function getLevelMeta(level: string): { label: string; badgeClass: string; barClass: string } {
  const d = COPY_VI.dashboard;
  switch (level) {
    case "high":
      return {
        label: d.stressLevelHigh,
        badgeClass: "bg-red-500/15 text-red-600 dark:text-red-300 border-red-500/25",
        barClass: "bg-red-500",
      };
    case "moderate":
      return {
        label: d.stressLevelModerate,
        badgeClass: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/25",
        barClass: "bg-amber-500",
      };
    case "low":
      return {
        label: d.stressLevelLow,
        badgeClass: "bg-[var(--soft-blue)] text-[var(--soft-blue-text)] border-border",
        barClass: "bg-[var(--blue-accent)]",
      };
    case "relieved":
      return {
        label: d.stressLevelRelieved,
        badgeClass: "bg-[var(--sage-soft)] text-primary border-primary/25",
        barClass: "bg-primary",
      };
    default:
      return {
        label: d.stressLevelStable,
        badgeClass: "bg-[var(--surface-secondary)] text-ink-muted border-border",
        barClass: "bg-primary",
      };
  }
}

export function StressDriversSummaryCard({ data }: StressDriversSummaryCardProps) {
  if (!data) return null;

  const d = COPY_VI.dashboard;
  const overallMeta = getLevelMeta(data.overall_level);

  return (
    <Card className="p-5 sm:p-6 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="p-2 rounded-xl bg-[var(--sage-soft)] text-primary shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm sm:text-base font-bold text-ink">
                {d.stressSummaryTitle}
              </h3>
              <span
                className={cn(
                  "px-2.5 py-0.5 rounded-full text-[11px] font-semibold border",
                  overallMeta.badgeClass
                )}
              >
                {overallMeta.label}
              </span>
            </div>
            <p className="text-xs text-ink-muted">
              {d.stressSummarySubtitlePrefix}
              {data.data_sources_count > 0
                ? ` (${data.data_sources_count} ${d.stressSummaryRecordsSuffix})`
                : ""}
              .
            </p>
          </div>
        </div>

        <Link
          href="/companion"
          className="inline-flex items-center justify-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[var(--sage-soft)] text-primary border border-primary/25 text-xs font-semibold hover:opacity-90 transition-opacity shrink-0"
        >
          <MessageSquareHeart className="w-3.5 h-3.5" />
          <span>{d.stressSummaryCta}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Narrative summary */}
      <div className="p-4 rounded-2xl bg-[var(--surface-secondary)]/80 border border-border flex items-start gap-2.5">
        <Sparkles className="w-4 h-4 text-primary shrink-0 mt-0.5" />
        <p className="text-xs sm:text-sm text-ink leading-relaxed break-words">
          {data.summary_text_vi}
        </p>
      </div>

      {/* Active Stressors Progress Bars */}
      {data.active_stressors.length > 0 && (
        <div className="space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            {d.stressSummaryActiveHeading}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {data.active_stressors.map((item) => {
              const meta = getLevelMeta(item.level);
              return (
                <div
                  key={item.topic_key}
                  className="p-3.5 rounded-2xl bg-[var(--card)] border border-border space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-bold text-ink truncate">
                      {item.label_vi}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span
                        className={cn(
                          "px-2 py-0.5 rounded-full text-[10px] font-semibold border",
                          meta.badgeClass
                        )}
                      >
                        {meta.label} ({item.score}%)
                      </span>
                    </div>
                  </div>

                  <div className="h-2 w-full rounded-full bg-[var(--surface-secondary)] overflow-hidden">
                    <div
                      className={cn("h-full rounded-full transition-all duration-500", meta.barClass)}
                      style={{ width: `${Math.max(8, Math.min(100, item.score))}%` }}
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                    <span>
                      {item.mentions_count} {d.stressSummaryMentionsSuffix}
                    </span>
                    <span className="inline-flex items-center gap-1 font-medium">
                      {item.trend === "decreasing" ? (
                        <>
                          <ArrowDownRight className="w-3.5 h-3.5 text-primary" />
                          <span className="text-primary">{d.stressSummaryTrendDown}</span>
                        </>
                      ) : item.trend === "increasing" ? (
                        <>
                          <ArrowUpRight className="w-3.5 h-3.5 text-amber-600 dark:text-amber-300" />
                          <span className="text-amber-600 dark:text-amber-300">
                            {d.stressSummaryTrendUp}
                          </span>
                        </>
                      ) : (
                        <>
                          <Minus className="w-3.5 h-3.5" />
                          <span>{d.stressSummaryTrendStable}</span>
                        </>
                      )}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Relieved Stressors Chips */}
      {data.relieved_stressors.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-border/70">
          <p className="text-xs font-bold uppercase tracking-wider text-primary flex items-center gap-1.5">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{d.stressSummaryRelievedHeading}</span>
          </p>
          <div className="flex flex-wrap gap-2">
            {data.relieved_stressors.map((item) => (
              <span
                key={item.topic_key}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--sage-soft)] border border-primary/25 text-xs font-semibold text-primary"
              >
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label_vi}</span>
              </span>
            ))}
          </div>
        </div>
      )}

      <p className="text-[11px] text-ink-muted">{d.stressSummaryTip}</p>
    </Card>
  );
}
