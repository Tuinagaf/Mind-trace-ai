"use client";

import React from "react";
import { MessageSquareHeart } from "lucide-react";
import { ConversationStressApi } from "@/types";
import { COPY_VI } from "../../../../shared/copy/vi";

interface ConversationStressCardProps {
  data: ConversationStressApi | null | undefined;
}

export function ConversationStressCard({ data }: ConversationStressCardProps) {
  if (!data) {
    return null;
  }

  const deltaLabel =
    data.delta > 0
      ? `Tăng ${data.delta.toFixed(1)}`
      : data.delta < 0
      ? `Giảm ${Math.abs(data.delta).toFixed(1)}`
      : "Không đổi (0.0)";

  return (
    <div className="astra-card p-6">
      <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#49C8DC]/20 text-[#49C8DC]">
            <MessageSquareHeart className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#F7F5FF]">
              {COPY_VI.dashboard.conversationStressDisclaimer}
            </h3>
            <p className="text-[11px] text-[#A6A0BF]">
              {COPY_VI.dashboard.conversationStressSessions}: {data.sessions_count} phiên
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-[#090813] border border-[#302848]">
          <span className="text-[10px] text-[#716A8E]">
            {COPY_VI.dashboard.conversationStressBefore}
          </span>
          <p className="text-base font-semibold text-[#F7F5FF] mt-0.5">
            {data.before_avg.toFixed(1)} / 5.0
          </p>
        </div>
        <div className="p-3 rounded-xl bg-[#090813] border border-[#302848]">
          <span className="text-[10px] text-[#716A8E]">
            {COPY_VI.dashboard.conversationStressAfter}
          </span>
          <p className="text-base font-semibold text-[#F7F5FF] mt-0.5">
            {data.after_avg.toFixed(1)} / 5.0
          </p>
        </div>
        <div className="p-3 rounded-xl bg-[#090813] border border-[#302848]">
          <span className="text-[10px] text-[#716A8E]">
            {COPY_VI.dashboard.conversationStressDelta}
          </span>
          <p className="text-base font-semibold text-[#A6A0BF] mt-0.5">{deltaLabel}</p>
        </div>
      </div>
    </div>
  );
}
