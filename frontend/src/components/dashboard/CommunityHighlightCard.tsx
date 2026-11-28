"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../shared/copy/vi";

import React from "react";
import Link from "next/link";
import { Users, Heart, MessageSquare, ArrowRight, ShieldCheck } from "lucide-react";

export function CommunityHighlightCard() {
  const topPost: any = null;

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-surface-muted text-primary">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-ink">{COPY_VI.dashboard.communityTitle}</h3>
              <p className="text-[11px] text-ink-muted">{COPY_VI.dashboard.communitySubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-muted text-primary border border-border">
            Supportive
          </span>
        </div>

        {/* Top Post Card */}
        {topPost && (
          <div className="p-4 rounded-xl bg-surface-muted border border-border mb-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-accent font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-surface-muted" />
                {topPost.authorName} {topPost.isAnonymous && COPY_VI.dashboard.communityAnonymous}
              </span>
              <span className="text-[10px] text-ink-muted">{COPY_VI.dashboard.communityYesterday}</span>
            </div>

            <h4 className="text-xs font-bold text-ink leading-snug line-clamp-1">
              {topPost.title}
            </h4>
            <p className="text-[11px] text-ink-muted line-clamp-2 leading-relaxed">
              {topPost.content}
            </p>

            <div className="flex items-center justify-between pt-2 border-t border-border text-[11px] text-ink-muted">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-accent">
                  <Heart className="w-3.5 h-3.5 fill-[#C98A6B]/30" />
                  {topPost.likesCount}
                </span>
                <span className="flex items-center gap-1 text-primary">
                  <MessageSquare className="w-3.5 h-3.5" />
                  {topPost.commentsCount}
                </span>
              </div>
              <span className="text-[10px] text-primary">{COPY_VI.dashboard.communityViewThread}</span>
            </div>
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-surface-muted border border-border flex items-center gap-2 text-[10px] text-ink-muted mb-4">
          <ShieldCheck className="w-3.5 h-3.5 text-primary flex-shrink-0" />
          <span>{COPY_VI.dashboard.communityPrivacyNote}</span>
        </div>
      </div>

      <Link
        href="/community"
        className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary transition-colors flex items-center justify-center gap-2"
      >
        <span>{COPY_VI.dashboard.communityJoinBtn}</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </Card>
  );
}
