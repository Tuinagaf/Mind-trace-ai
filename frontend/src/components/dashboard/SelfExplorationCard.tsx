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
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#C98A6B]/20 text-[#9A5D3F]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#232925]">{COPY_VI.dashboard.selfTitle}</h3>
              <p className="text-[11px] text-[#646D67]">{COPY_VI.dashboard.selfSubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F3EFE9] text-[#4A6B5D] border border-[#E6E1D8]">
            {COPY_VI.dashboard.selfBadge}
          </span>
        </div>

        {/* Daily Card Preview */}
        <div className="p-3.5 rounded-xl bg-gradient-to-r from-[#211B38] to-[#090813] border border-[#C98A6B]/30 mb-4 flex items-center gap-3.5">
          <div className="w-14 h-20 rounded-lg overflow-hidden border border-[#C98A6B]/50 flex-shrink-0 shadow-[0_0_12px_rgba(255,203,36,0.2)]">
            {dailyCard?.imageUrl ? (
              <img src={dailyCard?.imageUrl} alt={dailyCard?.nameVi ?? ""} className="w-full h-full object-cover" />
            ) : (
              <EmptyState title={COPY_VI.dashboard.selfTodayCard} />
            )}
          </div>
          <div className="min-w-0">
            <span className="text-[10px] text-[#9A5D3F] font-semibold uppercase tracking-wider block">
              {COPY_VI.dashboard.selfTodayCard}
            </span>
            <h4 className="text-xs font-bold text-[#232925] truncate">{dailyCard?.nameVi ?? ""}</h4>
            <p className="text-[10px] text-[#646D67] line-clamp-2 mt-1 leading-relaxed">
              {dailyCard?.reflectionPrompt ? `"${dailyCard?.reflectionPrompt}"` : ""}
            </p>
          </div>
        </div>

        {/* Two module buttons */}
        <div className="grid grid-cols-2 gap-2 mb-4">
          <Link
            href="/tarot"
            className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] hover:border-[#4A6B5D] transition-colors flex flex-col items-center text-center group"
          >
            <Layers className="w-5 h-5 text-[#4A6B5D] mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-semibold text-[#232925]">{COPY_VI.dashboard.selfTarotTitle}</span>
            <span className="text-[9px] text-[#646D67]">{COPY_VI.dashboard.selfTarotMeta}</span>
          </Link>

          <Link
            href="/numerology"
            className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] hover:border-[#C98A6B] transition-colors flex flex-col items-center text-center group"
          >
            <Compass className="w-5 h-5 text-[#9A5D3F] mb-1 group-hover:scale-110 transition-transform" />
            <span className="text-xs font-semibold text-[#232925]">{COPY_VI.dashboard.selfNumTitle}</span>
            <span className="text-[9px] text-[#646D67]">{COPY_VI.dashboard.selfNumMeta}</span>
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
        <p className="text-[9px] text-[#646D67] text-center italic">
          {COPY_VI.dashboard.selfFooter}
        </p>
      </div>
    </Card>
  );
}
