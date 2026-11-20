"use client";

import React, { useEffect, useState } from "react";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/features/auth/AuthContext";
import { DashboardOverviewApi } from "@/types";
import { EmotionalTrendCharts } from "./EmotionalTrendCharts";
import { ConversationStressCard } from "./ConversationStressCard";

export function DashboardAnalyticsSection() {
  const { isAuthenticated } = useAuth();
  const [overview, setOverview] = useState<DashboardOverviewApi | null>(null);

  useEffect(() => {
    let active = true;
    if (!isAuthenticated) return;
    apiClient
      .get<DashboardOverviewApi>("/dashboard/overview")
      .then((res) => {
        if (active) setOverview(res);
      })
      .catch(() => {
        // Giữ trạng thái rỗng an toàn nếu API chưa phản hồi
      });
    return () => {
      active = false;
    };
  }, [isAuthenticated]);

  return (
    <div className="space-y-6">
      <EmotionalTrendCharts overview={overview} />
      <ConversationStressCard data={overview?.conversation_stress} />
    </div>
  );
}
