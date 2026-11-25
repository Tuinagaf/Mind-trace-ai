"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../shared/copy/vi";

import React from "react";
import Link from "next/link";
import { Users, Heart, MessageSquare, ArrowRight, ShieldCheck } from "lucide-react";
import { MOCK_COMMUNITY_POSTS } from "../../../../shared/fixtures/demo";

export function CommunityHighlightCard() {
  const topPost = MOCK_COMMUNITY_POSTS[0];

  return (
    <Card className="p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#F3EFE9] text-[#4A6B5D]">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#232925]">{COPY_VI.dashboard.communityTitle}</h3>
              <p className="text-[11px] text-[#646D67]">{COPY_VI.dashboard.communitySubtitle}</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#F3EFE9] text-[#4A6B5D] border border-[#E6E1D8]">
            Supportive
          </span>
        </div>

        {/* Top Post Card */}
        {topPost && (
          <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] mb-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#9A5D3F] font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                {topPost.authorName} {topPost.isAnonymous && COPY_VI.dashboard.communityAnonymous}
              </span>
              <span className="text-[10px] text-[#646D67]">{COPY_VI.dashboard.communityYesterday}</span>
            </div>

            <h4 className="text-xs font-bold text-[#232925] leading-snug line-clamp-1">
              {topPost.title}
            </h4>
            <p className="text-[11px] text-[#646D67] line-clamp-2 leading-relaxed">
              {topPost.content}
            </p>

            <div className="flex items-center justify-between pt-2 border-t border-[#E6E1D8] text-[11px] text-[#646D67]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-[#9A5D3F]">
                  <Heart className="w-3.5 h-3.5 fill-[#C98A6B]/30" />
                  {topPost.likesCount}
                </span>
                <span className="flex items-center gap-1 text-[#4A6B5D]">
                  <MessageSquare className="w-3.5 h-3.5" />
                  {topPost.commentsCount}
                </span>
              </div>
              <span className="text-[10px] text-[#4A6B5D]">{COPY_VI.dashboard.communityViewThread}</span>
            </div>
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-[#F3EFE9] border border-[#E6E1D8] flex items-center gap-2 text-[10px] text-[#646D67] mb-4">
          <ShieldCheck className="w-3.5 h-3.5 text-[#4A6B5D] flex-shrink-0" />
          <span>{COPY_VI.dashboard.communityPrivacyNote}</span>
        </div>
      </div>

      <Link
        href="/community"
        className="w-full min-h-[44px] py-2.5 rounded-xl text-xs font-semibold bg-[#F3EFE9] text-[#232925] border border-[#E6E1D8] hover:border-[#4A6B5D] transition-colors flex items-center justify-center gap-2"
      >
        <span>{COPY_VI.dashboard.communityJoinBtn}</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </Card>
  );
}
