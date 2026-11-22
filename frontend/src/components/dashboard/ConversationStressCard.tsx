"use client";

import React from "react";
import { MessageSquareHeart } from "lucide-react";
import { ConversationStressApi } from "@/types";
import { Card } from "@/components/ui/Card";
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
      ? `${COPY_VI.dashboard.stressDeltaUp} ${data.delta.toFixed(1)}`
      : data.delta < 0
      ? `${COPY_VI.dashboard.stressDeltaDown} ${Math.abs(data.delta).toFixed(1)}`
      : COPY_VI.dashboard.stressDeltaFlat;

  return (
    <Card className="p-6">
      <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8] mb-4">
        <div className="flex items-center gap-2">
          <div className="p-1.5 rounded-lg bg-[#6B8CAE]/20 text-[#4A6B5D]">
            <MessageSquareHeart className="w-4 h-4" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-[#232925]">
              {COPY_VI.dashboard.conversationStressDisclaimer}
            </h3>
            <p className="text-[11px] text-[#646D67]">
              {COPY_VI.dashboard.conversationStressSessions}: {data.sessions_count} {COPY_VI.dashboard.stressSessionsUnit}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]">
          <span className="text-[10px] text-[#646D67]">
            {COPY_VI.dashboard.conversationStressBefore}
          </span>
          <p className="text-base font-semibold text-[#232925] mt-0.5">
            {data.before_avg.toFixed(1)} / 5.0
          </p>
        </div>
        <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]">
          <span className="text-[10px] text-[#646D67]">
            {COPY_VI.dashboard.conversationStressAfter}
          </span>
          <p className="text-base font-semibold text-[#232925] mt-0.5">
            {data.after_avg.toFixed(1)} / 5.0
          </p>
        </div>
        <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8]">
          <span className="text-[10px] text-[#646D67]">
            {COPY_VI.dashboard.conversationStressDelta}
          </span>
          <p className="text-base font-semibold text-[#646D67] mt-0.5">{deltaLabel}</p>
        </div>
      </div>
    </Card>
  );
}
