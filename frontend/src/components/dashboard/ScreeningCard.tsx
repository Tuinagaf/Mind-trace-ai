"use client";

import React from "react";
import Link from "next/link";
import { ClipboardCheck, ArrowRight, ShieldCheck, AlertTriangle } from "lucide-react";
import { INITIAL_DASHBOARD_DATA } from "@/lib/mockData";

export function ScreeningCard() {
  const lastScreening = INITIAL_DASHBOARD_DATA.lastScreening;

  return (
    <div className="astra-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#6B8CAE]/20 text-[#6B8CAE]">
              <ClipboardCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#F7F5FF]">Sàng lọc Tâm lý Chuẩn hóa</h3>
              <p className="text-[11px] text-[#A6A0BF]">Thang đo PHQ-9 & GAD-7 quốc tế</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#6B8CAE]/20 text-[#6B8CAE] border border-[#6B8CAE]/40">
            Validated
          </span>
        </div>

        {/* Last test result badge */}
        {lastScreening && (
          <div className="p-3.5 rounded-xl bg-[#090813] border border-[#302848] mb-4 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[#F7F5FF]">{lastScreening.questionnaireTitle}</span>
              <span className="text-xs font-bold text-[#C98A6B]">
                {lastScreening.score} / {lastScreening.maxScore}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-[10px] px-2 py-0.5 rounded bg-[#C98A6B]/15 text-[#C98A6B] font-medium border border-[#C98A6B]/30">
                {lastScreening.severityLabelVi}
              </span>
              <span className="text-[10px] text-[#716A8E]">Đã làm 2 ngày trước</span>
            </div>
            <p className="text-[11px] text-[#A6A0BF] line-clamp-2 leading-relaxed">
              {lastScreening.interpretationVi}
            </p>
          </div>
        )}

        {/* Available tests preview */}
        <div className="space-y-2 mb-4">
          <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#211B38]/60 border border-[#302848]">
            <div>
              <p className="text-xs font-medium text-[#F7F5FF]">PHQ-9 • Thang Sàng lọc Trầm cảm</p>
              <p className="text-[10px] text-[#716A8E]">9 câu hỏi • ~3 phút hoàn thành</p>
            </div>
            <span className="text-[10px] text-[#6B8CAE] font-medium">Khuyên dùng 2 tuần/lần</span>
          </div>

          <div className="flex items-center justify-between p-2.5 rounded-xl bg-[#211B38]/60 border border-[#302848]">
            <div>
              <p className="text-xs font-medium text-[#F7F5FF]">GAD-7 • Thang Sàng lọc Lo âu</p>
              <p className="text-[10px] text-[#716A8E]">7 câu hỏi • ~2 phút hoàn thành</p>
            </div>
            <span className="text-[10px] text-[#10B981] font-medium">Sẵn sàng</span>
          </div>
        </div>
      </div>

      <div className="space-y-2">
        <Link
          href="/screening"
          className="w-full py-2.5 rounded-xl text-xs font-semibold gradient-btn-primary flex items-center justify-center gap-2"
        >
          <span>Làm bài test</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>

        <p className="text-[9px] text-[#716A8E] text-center flex items-center justify-center gap-1">
          <ShieldCheck className="w-3 h-3 text-[#10B981]" />
          <span>Quy tắc chấm điểm cố định • AI không can thiệp điểm số</span>
        </p>
      </div>
    </div>
  );
}

