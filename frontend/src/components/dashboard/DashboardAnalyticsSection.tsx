"use client";

import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/features/auth/AuthContext";
import { DashboardOverviewApi, DashboardStressSummaryApi } from "@/types";
import { EmotionalTrendCharts } from "./EmotionalTrendCharts";
import { ConversationStressCard } from "./ConversationStressCard";
import { StressDriversSummaryCard } from "./StressDriversSummaryCard";

export function DashboardAnalyticsSection() {
  const { isAuthenticated } = useAuth();
  const [days, setDays] = useState<7 | 30>(7);

  const { data: overview = null } = useQuery<DashboardOverviewApi>({
    queryKey: ["dashboard", "overview", days],
    queryFn: () => apiClient.get<DashboardOverviewApi>(`/dashboard/overview?days=${days}`),
    enabled: isAuthenticated,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
    refetchInterval: 30_000,
  });
  const { data: stressSummary = null } = useQuery<DashboardStressSummaryApi>({
    queryKey: ["dashboard", "stress-summary"],
    queryFn: () => apiClient.get<DashboardStressSummaryApi>("/dashboard/stress-summary"),
    enabled: isAuthenticated,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  return (
    <div className="space-y-6">
      <EmotionalTrendCharts overview={overview} days={days} onDaysChange={setDays} />
      <StressDriversSummaryCard data={stressSummary} />
      <ConversationStressCard data={overview?.conversation_stress} />
    </div>
  );
}
