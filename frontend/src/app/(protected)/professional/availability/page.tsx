"use client";

import React from "react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ExpertAvailabilitySection } from "@/components/professional/ExpertAvailabilitySection";

export default function ExpertAvailabilityPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <BrandLogo size="sm" showGlow />
        <div>
          <h1 className="text-2xl font-bold text-ink">
            Quản lý lịch rảnh, cố định & lịch bận
          </h1>
          <p className="text-sm text-ink-muted">
            Thiết lập khung giờ mở nhận lịch cố định hàng tuần, thêm giờ rảnh lẻ hoặc khóa khung giờ bận.
          </p>
        </div>
      </header>
      <ExpertAvailabilitySection />
    </div>
  );
}
