"use client";

import React from "react";
import { useQuery } from "@tanstack/react-query";
import { apiClient } from "@/lib/apiClient";
import { useAuth } from "@/features/auth/AuthContext";
import { DashboardOverviewApi } from "@/types";
import { EmotionalTrendCharts } from "./EmotionalTrendCharts";
import { ConversationStressCard } from "./ConversationStressCard";

export function DashboardAnalyticsSection() {
  const { isAuthenticated } = useAuth();
  const { data: overview = null } = useQuery<DashboardOverviewApi>({
    queryKey: ["dashboard", "overview"],
    queryFn: () => apiClient.get<DashboardOverviewApi>("/dashboard/overview"),
    enabled: isAuthenticated,
  });

  return (
    <div className="space-y-6">
      <EmotionalTrendCharts overview={overview} />
      <ConversationStressCard data={overview?.conversation_stress} />
    </div>
  );
}
