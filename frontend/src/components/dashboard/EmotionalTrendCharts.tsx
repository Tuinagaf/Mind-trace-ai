"use client";

import React, { useState } from "react";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { TrendingUp, PieChart as PieIcon, Info } from "lucide-react";
import { DashboardOverviewApi } from "@/types";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";
import { WARM_DAYLIGHT_COLORS } from "../../../../shared/tokens/colors";

const EMOTION_COLORS = WARM_DAYLIGHT_COLORS.chart;

interface EmotionalTrendChartsProps {
  overview: DashboardOverviewApi | null;
  days?: 7 | 30;
  onDaysChange?: (next: 7 | 30) => void;
}

export function EmotionalTrendCharts({
  overview,
  days,
  onDaysChange,
}: EmotionalTrendChartsProps) {
  const [localDays, setLocalDays] = useState<7 | 30>(7);
  const activeDays: 7 | 30 = days ?? localDays;
  const setRangeDays = (next: 7 | 30) => {
    setLocalDays(next);
    onDaysChange?.(next);
  };

  const compositeSummary = overview?.composite_summary ?? null;
  const useComposite =
    Array.isArray(overview?.composite_trends) &&
    overview.composite_trends.length > 0 &&
    (compositeSummary?.sources_count ?? 0) > 0;

  const rawTrends = useComposite
    ? overview!.composite_trends!
    : (overview?.mood_trends ?? []);
  const trendsData = rawTrends.map((item) => ({
    day: item.date.slice(5).replace("-", "/"),
    mood: item.mood,
    stress: item.stress,
  }));

  const stressValues = rawTrends
    .map((item) => item.stress)
    .filter((v): v is number => v !== null && v !== undefined);
  const hasStressData = stressValues.length > 0;
  const avgStress =
    useComposite && compositeSummary?.avg_stress != null
      ? compositeSummary.avg_stress.toFixed(1)
      : hasStressData
        ? (stressValues.reduce((acc, v) => acc + v, 0) / stressValues.length).toFixed(1)
        : null;

  const rawPie =
    Array.isArray(overview?.composite_emotion_distribution) &&
    overview.composite_emotion_distribution.length > 0
      ? overview.composite_emotion_distribution
      : (overview?.emotion_distribution ?? []);
  const pieData = rawPie.map((item, idx) => ({
    name: item.label_vi,
    value: item.percent,
    color: EMOTION_COLORS[idx % EMOTION_COLORS.length],
  }));

  const displayMoodAvg =
    useComposite && compositeSummary?.avg_mood != null
      ? compositeSummary.avg_mood
      : overview?.weekly_mood_average;
  const checkinsCount = overview?.checkins_count ?? 0;
  const sourcesCount = compositeSummary?.sources_count ?? 0;
  const totalSources = compositeSummary?.total_sources ?? 5;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* 2-column Area Chart: Emotional & Stress Trend */}
      <Card className="p-6 lg:col-span-2 flex flex-col justify-between">
        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-border mb-4 gap-2">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-primary/20 text-primary">
                <TrendingUp className="w-4 h-4" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-sm font-bold text-ink">{COPY_VI.dashboard.trendTitle}</h3>
                  {compositeSummary && sourcesCount > 0 && (
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                        compositeSummary.is_estimated
                          ? "border-amber-500/40 bg-amber-500/12 text-amber-800 dark:text-amber-300"
                          : "border-emerald-500/40 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                      }`}
                    >
                      {compositeSummary.mode_label_vi}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-ink-muted">
                  {COPY_VI.dashboard.trendCompositeSubtitle}
                </p>
              </div>
            </div>

            {/* Filter buttons */}
            <div className="flex items-center gap-1 bg-surface-muted p-1 rounded-lg border border-border">
              <button
                type="button"
                onClick={() => setRangeDays(7)}
                className={`min-h-[44px] px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  activeDays === 7 ? "bg-surface text-ink border border-primary font-semibold" : "text-ink-muted hover:text-ink"
                }`}
              >
                {COPY_VI.dashboard.trend7Days}
              </button>
              <button
                type="button"
                onClick={() => setRangeDays(30)}
                className={`min-h-[44px] px-2.5 py-1 rounded text-[11px] font-medium transition-colors ${
                  activeDays === 30 ? "bg-surface text-ink border border-primary font-semibold" : "text-ink-muted hover:text-ink"
                }`}
              >
                {COPY_VI.dashboard.trend30Days}
              </button>
            </div>
          </div>

          {compositeSummary && compositeSummary.active_source_labels.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center gap-1.5 text-[11px]">
              <span className="text-ink-muted font-medium">
                {COPY_VI.dashboard.trendCompositeSourcesLabel}
              </span>
              {compositeSummary.active_source_labels.map((lbl) => (
                <span
                  key={lbl}
                  className="px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary border border-primary/25 font-semibold"
                >
                  {lbl}
                </span>
              ))}
            </div>
          )}

          {/* Metric Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
            <div className="p-3 rounded-xl bg-surface-muted border border-border">
              <span className="text-[10px] text-ink-muted">{COPY_VI.dashboard.trendAvgMood}</span>
              <p className="text-lg font-bold text-accent mt-0.5">
                {displayMoodAvg !== null && displayMoodAvg !== undefined ? `${displayMoodAvg.toFixed(1)} / 5.0` : "—"}
              </p>
              <span className="text-[9px] text-ink-muted">
                {activeDays === 30 ? COPY_VI.dashboard.trendLast30Days : COPY_VI.dashboard.trendLast7Days}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-surface-muted border border-border">
              <span className="text-[10px] text-ink-muted">{COPY_VI.dashboard.trendAvgStress}</span>
              {hasStressData && avgStress !== null ? (
                <>
                  <p className="text-lg font-bold text-primary mt-0.5">{avgStress} / 5.0</p>
                  <span className="text-[9px] text-ink-muted">
                    {activeDays === 30 ? COPY_VI.dashboard.trendAvg30Days : COPY_VI.dashboard.trendAvg7Days}
                  </span>
                </>
              ) : (
                <p className="text-xs font-medium text-ink-muted mt-1.5">
                  {COPY_VI.dashboard.noStressData}
                </p>
              )}
            </div>
            <div className="p-3 rounded-xl bg-surface-muted border border-border">
              <span className="text-[10px] text-ink-muted">
                {sourcesCount > 0
                  ? COPY_VI.dashboard.trendCompositeWellbeingLabel
                  : COPY_VI.dashboard.trendCheckinCount}
              </span>
              <p className="text-lg font-bold text-primary mt-0.5">
                {sourcesCount > 0 ? `${sourcesCount}/${totalSources}` : checkinsCount}
              </p>
              <span className="text-[9px] text-ink-muted">
                {activeDays === 30 ? COPY_VI.dashboard.trendIn30Days : COPY_VI.dashboard.trendIn7Days}
              </span>
            </div>
          </div>

          {/* Chart Container */}
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={trendsData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <defs>
                  <linearGradient id="colorMood" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={WARM_DAYLIGHT_COLORS.chart[0]} stopOpacity={0.45} />
                    <stop offset="95%" stopColor={WARM_DAYLIGHT_COLORS.chart[0]} stopOpacity={0.0} />
                  </linearGradient>
                  <linearGradient id="colorStress" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor={WARM_DAYLIGHT_COLORS.chart[1]} stopOpacity={0.35} />
                    <stop offset="95%" stopColor={WARM_DAYLIGHT_COLORS.chart[1]} stopOpacity={0.0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="day" stroke={WARM_DAYLIGHT_COLORS.text.secondary} fontSize={11} tickLine={false} />
                <YAxis stroke={WARM_DAYLIGHT_COLORS.text.secondary} fontSize={11} domain={[0, 5]} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: WARM_DAYLIGHT_COLORS.bg.surface,
                    borderColor: WARM_DAYLIGHT_COLORS.border,
                    borderRadius: "12px",
                    color: WARM_DAYLIGHT_COLORS.text.primary,
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="mood"
                  name={COPY_VI.dashboard.trendMoodSeries}
                  stroke={WARM_DAYLIGHT_COLORS.chart[0]}
                  strokeWidth={2.5}
                  dot={{ r: 3, fill: WARM_DAYLIGHT_COLORS.chart[0] }}
                  fillOpacity={1}
                  fill="url(#colorMood)"
                  connectNulls={useComposite}
                />
                {hasStressData && (
                  <Area
                    type="monotone"
                    dataKey="stress"
                    name={COPY_VI.dashboard.trendStressSeries}
                    stroke={WARM_DAYLIGHT_COLORS.chart[1]}
                    strokeWidth={2}
                    strokeDasharray="5 4"
                    dot={{ r: 3, fill: "#FFFFFF", stroke: WARM_DAYLIGHT_COLORS.chart[1], strokeWidth: 2, strokeDasharray: "" }}
                    fillOpacity={1}
                    fill="url(#colorStress)"
                    connectNulls={useComposite}
                  />
                )}
              </AreaChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap items-center gap-4 mt-2 text-[11px] text-ink-muted">
            <span className="inline-flex items-center gap-1.5 font-medium text-ink">
              <span className="inline-block w-5 h-0.5 bg-primary" />
              {COPY_VI.dashboard.trendMoodLegend}
            </span>
            {hasStressData && (
              <span className="inline-flex items-center gap-1.5 font-medium text-ink">
                <span className="inline-block w-5 border-t-2 border-dashed border-accent" />
                {COPY_VI.dashboard.trendStressLegend}
              </span>
            )}
          </div>
        </div>

        <p className="text-[10px] text-ink-muted flex items-center gap-1.5 pt-3 border-t border-border mt-3">
          <Info className="w-3.5 h-3.5 text-primary flex-shrink-0" />
          <span>{compositeSummary?.estimation_note_vi || COPY_VI.dashboard.trendDisclaimer}</span>
        </p>
        {overview?.timezone_data_incomplete && (
          <p className="text-[10px] text-ink-muted mt-1.5">
            {COPY_VI.dashboard.timezoneDataIncomplete}
          </p>
        )}
      </Card>

      {/* 1-column Donut Chart: Emotion Breakdown */}
      <Card className="p-6 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-border mb-4">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-accent/20 text-accent">
                <PieIcon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-ink">{COPY_VI.dashboard.pieTitle}</h3>
                <p className="text-[11px] text-ink-muted">{COPY_VI.dashboard.pieSubtitle}</p>
              </div>
            </div>
          </div>

          {pieData.length === 0 ? (
            <EmptyState title={COPY_VI.dashboard.pieEmpty} className="my-4" />
          ) : (
            <>
              <div className="h-56 w-full flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={pieData}
                      cx="50%"
                      cy="50%"
                      innerRadius={50}
                      outerRadius={75}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {pieData.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} stroke={WARM_DAYLIGHT_COLORS.bg.surface} strokeWidth={2} />
                      ))}
                    </Pie>
                    <Tooltip
                      formatter={(val: any) => [`${val}%`, COPY_VI.dashboard.pieTooltipLabel]}
                      contentStyle={{
                        backgroundColor: WARM_DAYLIGHT_COLORS.bg.surface,
                        borderColor: WARM_DAYLIGHT_COLORS.border,
                        borderRadius: "12px",
                        color: WARM_DAYLIGHT_COLORS.text.primary,
                        fontSize: "11px",
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>
              </div>

              <div className="space-y-1.5 mt-2">
                {pieData.map((item, idx) => (
                  <div key={idx} className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                      <span className="text-ink-muted">{item.name}</span>
                    </div>
                    <span className="font-semibold text-ink">{item.value}%</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <div className="pt-3 border-t border-border mt-3">
          <span className="text-[10px] text-ink-muted">{COPY_VI.dashboard.pieFooter}</span>
        </div>
      </Card>
    </div>
  );
}
