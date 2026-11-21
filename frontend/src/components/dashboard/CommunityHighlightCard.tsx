"use client";

import React from "react";
import Link from "next/link";
import { Users, Heart, MessageSquare, ArrowRight, ShieldCheck } from "lucide-react";
import { MOCK_COMMUNITY_POSTS } from "@/lib/mockData";

export function CommunityHighlightCard() {
  const topPost = MOCK_COMMUNITY_POSTS[0];

  return (
    <div className="astra-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#9D4EDD]/20 text-[#9D4EDD]">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#F7F5FF]">Cộng đồng Chia sẻ</h3>
              <p className="text-[11px] text-[#A6A0BF]">Không gian đồng cảm, an toàn & ẩn danh</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#9D4EDD]/20 text-[#9D4EDD] border border-[#9D4EDD]/40">
            Supportive
          </span>
        </div>

        {/* Top Post Card */}
        {topPost && (
          <div className="p-4 rounded-xl bg-[#090813] border border-[#302848] mb-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-[#C98A6B] font-semibold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[#10B981]" />
                {topPost.authorName} {topPost.isAnonymous && "(Ẩn danh)"}
              </span>
              <span className="text-[10px] text-[#716A8E]">Hôm qua</span>
            </div>

            <h4 className="text-xs font-bold text-[#F7F5FF] leading-snug line-clamp-1">
              {topPost.title}
            </h4>
            <p className="text-[11px] text-[#A6A0BF] line-clamp-2 leading-relaxed">
              {topPost.content}
            </p>

            <div className="flex items-center justify-between pt-2 border-t border-[#302848]/60 text-[11px] text-[#716A8E]">
              <div className="flex items-center gap-3">
                <span className="flex items-center gap-1 text-[#FF4D8D]">
                  <Heart className="w-3.5 h-3.5 fill-[#FF4D8D]/30" />
                  {topPost.likesCount}
                </span>
                <span className="flex items-center gap-1 text-[#6B8CAE]">
                  <MessageSquare className="w-3.5 h-3.5" />
                  {topPost.commentsCount}
                </span>
              </div>
              <span className="text-[10px] text-[#4A6B5D]">Xem thảo luận</span>
            </div>
          </div>
        )}

        <div className="p-2.5 rounded-lg bg-[#211B38]/60 border border-[#302848] flex items-center gap-2 text-[10px] text-[#A6A0BF] mb-4">
          <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] flex-shrink-0" />
          <span>Nhật ký riêng tư & kết quả sàng lọc KHÔNG BAO GIỜ bị công khai.</span>
        </div>
      </div>

      <Link
        href="/community"
        className="w-full py-2.5 rounded-xl text-xs font-semibold bg-[#211B38] text-[#F7F5FF] border border-[#302848] hover:border-[#4A6B5D] transition-colors flex items-center justify-center gap-2"
      >
        <span>Tham gia thảo luận cộng đồng</span>
        <ArrowRight className="w-3.5 h-3.5" />
      </Link>
    </div>
  );
}

