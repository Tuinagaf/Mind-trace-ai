"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/features/auth/AuthContext";
import { DashboardOverviewApi, DashboardStressSummaryApi } from "@/types";
import { EmotionalTrendCharts } from "./EmotionalTrendCharts";
import { ConversationStressCard } from "./ConversationStressCard";
import { StressDriversSummaryCard } from "./StressDriversSummaryCard";

export function DashboardAnalyticsSection() {
  const { isAuthenticated } = useAuth();
  const { data: overview = null } = useQuery<DashboardOverviewApi>({
    queryKey: ["dashboard", "overview"],
    queryFn: () => apiClient.get<DashboardOverviewApi>("/dashboard/overview"),
    enabled: isAuthenticated,
    staleTime: 0,
    refetchOnMount: "always",
  });
  const { data: stressSummary = null } = useQuery<DashboardStressSummaryApi>({
    queryKey: ["dashboard", "stress-summary"],
    queryFn: () => apiClient.get<DashboardStressSummaryApi>("/dashboard/stress-summary"),
    enabled: isAuthenticated,
    staleTime: 0,
    refetchOnMount: "always",
  });

  return (
    <div className="space-y-6">
      <EmotionalTrendCharts overview={overview} />
      <StressDriversSummaryCard data={stressSummary} />
      <ConversationStressCard data={overview?.conversation_stress} />
    </div>
  );
}
