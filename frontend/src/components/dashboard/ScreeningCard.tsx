"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../shared/copy/vi";

import React from "react";
import Link from "next/link";
import { ClipboardCheck, ArrowRight, ShieldCheck, AlertTriangle } from "lucide-react";

export function ScreeningCard() {
  const lastScreening: any = null;

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-primary/20 text-primary">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">{COPY_VI.dashboard.screeningTitle}</h3>
              <p className="text-[11px] text-ink-muted">{COPY_VI.dashboard.screeningSubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-primary/20 text-[var(--sage-800)] border border-primary/40">
            Validated
          </span>
        </div>

        {/* Last test result badge */}
        {lastScreening && (
          <div className="p-3.5 rounded-xl bg-surface-muted border border-border mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">{lastScreening.questionnaireTitle}</span>
              <span className="text-xs font-bold text-accent">
                {lastScreening.score} / {lastScreening.maxScore}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] px-2 py-0.5 rounded bg-surface-raised text-accent font-medium border border-accent/40">
                {lastScreening.severityLabelVi}
              </span>
              <span className="text-[10px] text-ink-muted">{COPY_VI.dashboard.screeningLastDone}</span>
            </div>
            <p className="text-[11px] text-ink-muted line-clamp-2 leading-relaxed">
              {lastScreening.interpretationVi}
            </p>
          </div>
        )}

        {/* Available tests preview */}
        <div className="space-y-2 mb-4">
          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-muted border border-border">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink truncate">{COPY_VI.dashboard.screeningPhqTitle}</p>
              <p className="text-[10px] text-ink-muted truncate">{COPY_VI.dashboard.screeningPhqMeta}</p>
            </div>
            <span className="text-[10px] text-primary font-medium shrink-0 whitespace-nowrap">{COPY_VI.dashboard.screeningPhqRec}</span>
          </div>

          <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl bg-surface-muted border border-border">
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink truncate">{COPY_VI.dashboard.screeningGadTitle}</p>
              <p className="text-[10px] text-ink-muted truncate">{COPY_VI.dashboard.screeningGadMeta}</p>
            </div>
            <span className="text-[10px] text-primary font-medium shrink-0 whitespace-nowrap">{COPY_VI.dashboard.screeningGadReady}</span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <Link
          href="/screening"
          className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold gradient-btn-primary flex items-center justify-center gap-2"
        >
          <span>{COPY_VI.dashboard.screeningStartBtn}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>

        <p className="text-[9px] text-ink-muted text-center flex items-center justify-center gap-1">
          <ShieldCheck className="w-3 h-3 text-primary" />
          <span>{COPY_VI.dashboard.screeningDisclaimer}</span>
        </p>
      </div>
    </Card>
  );
}
