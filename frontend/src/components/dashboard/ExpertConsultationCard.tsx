"use client";

import { Card } from "@/components/ui/Card";
import type { Professional } from "@/types";
import { COPY_VI } from "../../../../shared/copy/vi";

import React from "react";
import Link from "next/link";
import { UserCheck, Star, Calendar, ArrowRight, ShieldCheck } from "lucide-react";

export function ExpertConsultationCard() {
  const expert = null as Professional | null;

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-accent/20 text-accent">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">{COPY_VI.dashboard.expertTitle}</h3>
              <p className="text-[11px] text-ink-muted">{COPY_VI.dashboard.expertSubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-raised text-accent border border-accent/40">
            {COPY_VI.dashboard.expertDemoBadge}
          </span>
        </div>

        {/* Featured expert */}
        {expert && (
          <div className="p-4 rounded-xl bg-surface-muted border border-border mb-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl overflow-hidden border border-primary/50 flex-shrink-0">
                <img src={expert.avatarUrl} alt={expert.fullName} className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-ink truncate">{expert.fullName}</h4>
                  <ShieldCheck className="w-3.5 h-3.5 text-primary flex-shrink-0" />
                </div>
                <p className="text-[10px] text-ink-muted truncate">{expert.title}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="flex items-center text-[10px] text-accent font-bold">
                    <Star className="w-3 h-3 fill-[#C98A6B] mr-0.5" />
                    {expert.rating}
                  </span>
                  <span className="text-[10px] text-ink-muted">({expert.reviewsCount} {COPY_VI.dashboard.expertReviewsSuffix})</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {expert.specializations.slice(0, 2).map((s, idx) => (
                <span key={idx} className="text-[9px] px-2 py-0.5 rounded bg-surface-muted text-primary border border-border">
                  {s}
                </span>
              ))}
            </div>

            <p className="text-[11px] text-ink-muted line-clamp-2 leading-relaxed">
              {expert.bio}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Link
          href="/experts"
          className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold gradient-btn-gold flex items-center justify-center gap-2"
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>{COPY_VI.dashboard.expertBookBtn}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <p className="text-[9px] text-ink-muted text-center">
          {COPY_VI.dashboard.expertFooter}
        </p>
      </div>
    </Card>
  );
}
