"use client";

import React, { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ExpertClientAnalyticsSection } from "@/components/professional/ExpertClientAnalyticsSection";

function ClientsInner() {
  const params = useSearchParams();
  const initialUserId = params.get("userId");
  return <ExpertClientAnalyticsSection initialUserId={initialUserId} />;
}

export default function ExpertClientsAnalyticsPage() {
  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <BrandLogo size="sm" showGlow />
        <div>
          <h1 className="text-2xl font-bold text-ink">
            Phân tích & Chỉ số khách hàng
          </h1>
          <p className="text-sm text-ink-muted">
            Theo dõi xu hướng cảm xúc, năng lượng, căng thẳng, sàng lọc chuẩn hóa và ghi chú từng cá nhân.
          </p>
        </div>
      </header>
      <Suspense fallback={null}>
        <ClientsInner />
      </Suspense>
    </div>
  );
}
