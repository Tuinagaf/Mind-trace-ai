"use client";

import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";

import React from "react";
import Link from "next/link";
import { Layers, Compass, Sparkles, ArrowRight, Eye } from "lucide-react";

export function SelfExplorationCard() {
  const dailyCard: any = null;

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-accent/20 text-accent">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">{COPY_VI.dashboard.selfTitle}</h3>
              <p className="text-[11px] text-ink-muted">{COPY_VI.dashboard.selfSubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-primary border border-border">
            {COPY_VI.dashboard.selfBadge}
          </span>
        </div>

        {/* Daily Card Preview */}
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#211B38] to-[#090813] border border-accent/30 mb-4 flex items-center gap-3.5">
          <div className="w-14 h-20 rounded-lg overflow-hidden border border-accent/50 flex-shrink-0 shadow-[0_0_12px_rgba(255,203,36,0.2)]">
            {dailyCard?.imageUrl ? (
              <img src={dailyCard?.imageUrl} alt={dailyCard?.nameVi ?? ""} className="w-full h-full object-cover" />
            ) : (
              <EmptyState title={COPY_VI.dashboard.selfTodayCard} />
            )}
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-accent font-semibold uppercase tracking-wider block">
              {COPY_VI.dashboard.selfTodayCard}
            </span>
            <h4 className="text-xs font-bold text-ink truncate">{dailyCard?.nameVi ?? ""}</h4>
            <p className="text-[10px] text-ink-muted line-clamp-2 mt-1 leading-relaxed">
              {dailyCard?.reflectionPrompt ? `"${dailyCard?.reflectionPrompt}"` : ""}
            </p>
          </div>
        </div>

        {/* Two module buttons */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          <Link
            href="/tarot"
            className="p-3 rounded-xl bg-surface-muted border border-border hover:border-primary transition-colors flex flex-col items-center text-center group"
          >
            <Layers className="w-5 h-5 text-primary mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-semibold text-ink">{COPY_VI.dashboard.selfTarotTitle}</span>
            <span className="text-[9px] text-ink-muted">{COPY_VI.dashboard.selfTarotMeta}</span>
          </Link>

          <Link
            href="/numerology"
            className="p-3 rounded-xl bg-surface-muted border border-border hover:border-accent transition-colors flex flex-col items-center text-center group"
          >
            <Compass className="w-5 h-5 text-accent mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-semibold text-ink">{COPY_VI.dashboard.selfNumTitle}</span>
            <span className="text-[9px] text-ink-muted">{COPY_VI.dashboard.selfNumMeta}</span>
          </Link>
        </div>
      </div>

      <div className="space-y-2">
        <Link
          href="/tarot"
          className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold gradient-btn-primary flex items-center justify-center gap-2"
        >
          <Eye className="w-3.5 h-3.5" />
          <span>{COPY_VI.dashboard.selfStartBtn}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <p className="text-[9px] text-ink-muted text-center italic">
          {COPY_VI.dashboard.selfFooter}
        </p>
      </div>
    </Card>
  );
}
