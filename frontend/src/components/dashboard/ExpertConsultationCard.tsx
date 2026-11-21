"use client";

import React from "react";
import Link from "next/link";
import { UserCheck, Star, Calendar, ArrowRight, ShieldCheck } from "lucide-react";
import { MOCK_PROFESSIONALS } from "@/lib/mockData";

export function ExpertConsultationCard() {
  const expert = MOCK_PROFESSIONALS[0];

  return (
    <div className="astra-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#C98A6B]/20 text-[#C98A6B]">
              <UserCheck className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#F7F5FF]">Tư vấn Chuyên gia Tâm lý</h3>
              <p className="text-[11px] text-[#A6A0BF]">Kết nối chuyên gia xác thực chứng chỉ</p>
            </div>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#C98A6B]/20 text-[#C98A6B] border border-[#C98A6B]/40">
            Dữ liệu Demo
          </span>
        </div>

        {/* Featured expert */}
        {expert && (
          <div className="p-4 rounded-xl bg-[#090813] border border-[#302848] mb-4 space-y-3">
            <div className="flex items-center gap-3">
              <div className="w-12 h-12 rounded-xl overflow-hidden border border-[#4A6B5D]/50 flex-shrink-0">
                <img src={expert.avatarUrl} alt={expert.fullName} className="w-full h-full object-cover" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-[#F7F5FF] truncate">{expert.fullName}</h4>
                  <ShieldCheck className="w-3.5 h-3.5 text-[#10B981] flex-shrink-0" />
                </div>
                <p className="text-[10px] text-[#A6A0BF] truncate">{expert.title}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="flex items-center text-[10px] text-[#C98A6B] font-bold">
                    <Star className="w-3 h-3 fill-[#C98A6B] mr-0.5" />
                    {expert.rating}
                  </span>
                  <span className="text-[10px] text-[#716A8E]">({expert.reviewsCount} phiên)</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap gap-1">
              {expert.specializations.slice(0, 2).map((s, idx) => (
                <span key={idx} className="text-[9px] px-2 py-0.5 rounded bg-[#211B38] text-[#6B8CAE] border border-[#302848]">
                  {s}
                </span>
              ))}
            </div>

            <p className="text-[11px] text-[#A6A0BF] line-clamp-2 leading-relaxed">
              {expert.bio}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-2">
        <Link
          href="/experts"
          className="w-full py-2.5 rounded-xl text-xs font-semibold gradient-btn-gold flex items-center justify-center gap-2"
        >
          <Calendar className="w-3.5 h-3.5" />
          <span>Đặt lịch tư vấn bảo mật</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
        <p className="text-[9px] text-[#716A8E] text-center">
          Hồ sơ được thẩm định chuyên môn bởi hội đồng tham vấn.
        </p>
      </div>
    </div>
  );
}

