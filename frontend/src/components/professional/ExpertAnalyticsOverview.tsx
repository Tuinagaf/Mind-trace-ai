"use client";

import React from "react";
import {
  Award,
  BarChart3,
  CheckCircle2,
  Clock,
  MapPin,
  Repeat,
  Star,
  TrendingUp,
  Video,
  Wallet,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { formatMoneyVnd } from "@/lib/billingApi";
import type { ExpertStatsData } from "@/lib/expertPortalApi";

interface ExpertAnalyticsOverviewProps {
  stats: ExpertStatsData;
}

export function ExpertAnalyticsOverview({ stats }: ExpertAnalyticsOverviewProps) {
  const totalRevenue = Number(stats.total_revenue_vnd ?? 0);
  const monthRevenue = Number(stats.month_revenue_vnd ?? 0);
  const avgSessionValue = Number(stats.avg_session_value_vnd ?? 0);
  const completedCount =
    stats.completed_appointments ?? stats.appointments_by_status?.completed ?? 0;
  const confirmedCount =
    stats.confirmed_appointments ?? stats.appointments_by_status?.accepted ?? 0;
  const pendingCount =
    stats.pending_appointments ?? stats.appointments_by_status?.requested ?? 0;
  const completionPct = Math.round((stats.completion_rate || 0) * 100);
  const returningRate = Number(stats.returning_client_rate_pct ?? 0);
  const returningCount = Number(stats.returning_clients_count ?? 0);
  const totalHours = Number(stats.total_hours_completed ?? 0);
  const avgRating = Number(stats.avg_rating ?? 0);
  const reviewsCount = Number(stats.reviews_count ?? 0);

  const breakdown = stats.breakdown_by_type ?? {
    chat_free: 0,
    online_paid: 0,
    offline_paid: 0,
  };
  const breakdownTotal = Math.max(
    1,
    breakdown.chat_free + breakdown.online_paid + breakdown.offline_paid
  );

  const trend = stats.monthly_trend ?? [];
  const maxTrendRev = Math.max(1, ...trend.map((t) => t.revenue_vnd));
  const maxTrendSessions = Math.max(1, ...trend.map((t) => t.sessions));

  return (
    <Card className="p-5 sm:p-6 space-y-5" data-testid="expert-analytics-overview">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-primary" />
            <span>Tổng quan Hiệu suất & Doanh thu Tham vấn</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Tổng hợp số buổi đã thực hiện, doanh thu, tỷ lệ khách hàng quay lại và chất lượng đánh giá.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-surface-muted border border-border font-semibold text-ink">
            Chờ duyệt: <strong className="text-amber-600 dark:text-amber-300">{pendingCount}</strong>
          </span>
          <span className="px-2.5 py-1 rounded-full bg-surface-muted border border-border font-semibold text-ink">
            Sắp tới: <strong className="text-primary">{confirmedCount}</strong>
          </span>
        </div>
      </div>

      {/* 4 Primary Executive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-primary/30 bg-primary/5 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Tổng doanh thu đã thực hiện</span>
            <Wallet className="w-4 h-4 text-primary shrink-0" />
          </div>
          <p className="text-xl font-extrabold text-primary tracking-tight">
            {formatMoneyVnd(totalRevenue)}
          </p>
          <p className="text-[11px] text-ink-muted">
            Tháng này: <strong className="text-ink">{formatMoneyVnd(monthRevenue)}</strong>
            {avgSessionValue > 0 && ` • TB/buổi: ${formatMoneyVnd(avgSessionValue)}`}
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface-muted/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Buổi hoàn tất & Giờ tham vấn</span>
            <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          </div>
          <p className="text-xl font-extrabold text-ink tracking-tight">
            {completedCount} buổi{" "}
            <span className="text-sm font-bold text-ink-muted">({totalHours} giờ)</span>
          </p>
          <p className="text-[11px] text-ink-muted">
            Tỷ lệ hoàn thành: <strong className="text-emerald-700 dark:text-emerald-300">{completionPct}%</strong>
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface-muted/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Tỷ lệ khách hàng quay lại</span>
            <Repeat className="w-4 h-4 text-sky-600 dark:text-sky-400 shrink-0" />
          </div>
          <p className="text-xl font-extrabold text-ink tracking-tight">
            {returningRate}%
          </p>
          <p className="text-[11px] text-ink-muted">
            {returningCount}/{stats.total_clients} khách quay lại (≥2 buổi) • +{stats.new_clients_30d} mới (30 ngày)
          </p>
        </div>

        <div className="rounded-2xl border border-border bg-surface-muted/60 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs font-semibold text-ink-muted">
            <span>Đánh giá xác thực</span>
            <Star className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
          </div>
          <p className="text-xl font-extrabold text-ink tracking-tight">
            {reviewsCount > 0 ? `${avgRating.toFixed(1)} / 5.0` : "Chưa có"}
          </p>
          <p className="text-[11px] text-ink-muted">
            {reviewsCount} đánh giá sau buổi tham vấn hoàn tất
          </p>
        </div>
      </div>

      {/* Breakdown by Session Format + 6-Month Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-5 rounded-2xl border border-border bg-surface p-4 space-y-3">
          <p className="text-xs font-bold text-ink flex items-center gap-1.5">
            <Award className="w-3.5 h-3.5 text-primary" />
            <span>Phân bổ theo hình thức tham vấn</span>
          </p>
          <div className="space-y-2.5 text-xs">
            {[
              {
                label: "Online • Hỗ trợ nhắn tin (0đ)",
                count: breakdown.chat_free,
                colorClass: "bg-emerald-500",
                icon: Video,
              },
              {
                label: "Online • Tham vấn có phí",
                count: breakdown.online_paid,
                colorClass: "bg-sky-500",
                icon: Video,
              },
              {
                label: "Offline • Trực tiếp có phí",
                count: breakdown.offline_paid,
                colorClass: "bg-amber-500",
                icon: MapPin,
              },
            ].map((row) => {
              const pct = Math.round((row.count / breakdownTotal) * 100);
              const Icon = row.icon;
              return (
                <div key={row.label} className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-ink font-medium">
                      <Icon className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      <span>{row.label}</span>
                    </span>
                    <span className="font-bold text-ink shrink-0">
                      {row.count} buổi ({pct}%)
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className={`h-full rounded-full ${row.colorClass} transition-all`}
                      style={{ width: `${row.count > 0 ? Math.max(6, pct) : 0}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {trend.length > 0 && (
          <div className="lg:col-span-7 rounded-2xl border border-border bg-surface p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-bold text-ink flex items-center gap-1.5">
                <TrendingUp className="w-3.5 h-3.5 text-primary" />
                <span>Xu hướng 6 tháng gần nhất</span>
              </p>
              <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                <Clock className="w-3 h-3" /> Số buổi & Doanh thu
              </span>
            </div>
            <div className="grid grid-cols-6 gap-1 sm:gap-2 items-end h-28 pt-2">
              {trend.map((pt) => {
                const barPct =
                  pt.revenue_vnd > 0
                    ? Math.max(14, Math.round((pt.revenue_vnd / maxTrendRev) * 100))
                    : pt.sessions > 0
                      ? Math.max(14, Math.round((pt.sessions / maxTrendSessions) * 70))
                      : 6;
                return (
                  <div
                    key={pt.month_label}
                    className="flex flex-col items-center justify-end gap-1 h-full"
                    title={`${pt.month_label}: ${pt.sessions} buổi • ${formatMoneyVnd(pt.revenue_vnd)}`}
                  >
                    <span className="text-[10px] font-bold text-ink-muted">
                      {pt.sessions > 0 ? `${pt.sessions}b` : "—"}
                    </span>
                    <div className="w-full max-w-[32px] flex-1 flex items-end">
                      <div
                        className={`w-full rounded-t-lg transition-all ${
                          pt.revenue_vnd > 0 || pt.sessions > 0
                            ? "bg-primary/80 hover:bg-primary"
                            : "bg-surface-muted"
                        }`}
                        style={{ height: `${barPct}%` }}
                      />
                    </div>
                    <span className="text-[10px] font-semibold text-ink-muted">
                      {pt.month_label.split("/")[0]}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}
