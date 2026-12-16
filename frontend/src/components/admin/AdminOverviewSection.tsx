"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  ADMIN_PAGE_SIZE,
  formatPercent,
  getAdminQualityStats,
  getAdminRetention,
  getAdminStats,
  getAdminTraffic,
  validateTrafficDateRange,
  type AdminQualityMetrics,
  type AdminStatsResponse,
  type RetentionStatsResponse,
  type SuppressedCount,
  type TrafficGranularity,
  type TrafficPoint,
} from "@/lib/adminApi";
import { COPY_VI } from "../../../../shared/copy/vi";

function renderSuppressedCount(cell: SuppressedCount | undefined): string {
  if (!cell || cell.suppressed || cell.count === null || cell.count === undefined) {
    return COPY_VI.admin.suppressedLabel;
  }
  return String(cell.count);
}

function getProStatusLabel(key: string): string {
  if (key === "pending") return COPY_VI.admin.proStatusPending;
  if (key === "approved") return COPY_VI.admin.proStatusApproved;
  return key;
}

export function AdminOverviewSection() {
  const [stats, setStats] = useState<AdminStatsResponse | null>(null);
  const [quality, setQuality] = useState<AdminQualityMetrics | null>(null);
  const [statsLoading, setStatsLoading] = useState(true);
  const [statsError, setStatsError] = useState<string | null>(null);

  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [granularity, setGranularity] = useState<TrafficGranularity>("day");
  const [traffic, setTraffic] = useState<TrafficPoint[]>([]);
  const [trafficVisible, setTrafficVisible] = useState(ADMIN_PAGE_SIZE);
  const [trafficLoading, setTrafficLoading] = useState(true);
  const [trafficError, setTrafficError] = useState<string | null>(null);

  const [retention, setRetention] = useState<RetentionStatsResponse | null>(null);
  const [cohortsVisible, setCohortsVisible] = useState(ADMIN_PAGE_SIZE);
  const [retentionLoading, setRetentionLoading] = useState(true);
  const [retentionError, setRetentionError] = useState<string | null>(null);

  const loadTraffic = useCallback(
    async (opts: { from?: string; to?: string; granularity: TrafficGranularity }) => {
      if (!validateTrafficDateRange(opts.from || "", opts.to || "")) {
        setTrafficError(COPY_VI.admin.trafficRangeError);
        return;
      }
      setTrafficLoading(true);
      setTrafficError(null);
      try {
        const data = await getAdminTraffic(opts);
        setTraffic(data);
        setTrafficVisible(ADMIN_PAGE_SIZE);
      } catch {
        setTrafficError(COPY_VI.admin.trafficLoadError);
      } finally {
        setTrafficLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    let active = true;

    async function loadAll() {
      setStatsLoading(true);
      setRetentionLoading(true);
      try {
        const s = await getAdminStats();
        if (active) setStats(s);
      } catch {
        if (active) setStatsError(COPY_VI.admin.overviewLoadError);
      } finally {
        if (active) setStatsLoading(false);
      }

      try {
        if (typeof getAdminQualityStats === "function") {
          const q = await getAdminQualityStats();
          if (active && q) setQuality(q);
        }
      } catch {
        // Optional operational quality KPIs block
      }

      try {
        const r = await getAdminRetention();
        if (active) {
          setRetention(r);
          setCohortsVisible(ADMIN_PAGE_SIZE);
        }
      } catch {
        if (active) setRetentionError(COPY_VI.admin.retentionLoadError);
      } finally {
        if (active) setRetentionLoading(false);
      }
    }

    loadAll();
    loadTraffic({ granularity: "day" });

    return () => {
      active = false;
    };
  }, [loadTraffic]);

  function handleTrafficSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    loadTraffic({ from: fromDate || undefined, to: toDate || undefined, granularity });
  }

  const consentedN =
    retention?.consented_n ?? (traffic.length > 0 ? traffic[0].consented_n : null);

  return (
    <section data-testid="admin-overview-section" className="space-y-6">
      {/* 1. Overview KPIs */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.overviewTitle}</h2>
          {consentedN !== null && consentedN !== undefined && (
            <span className="rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-medium text-ink">
              {consentedN} {COPY_VI.admin.consentedSuffix}
            </span>
          )}
        </div>

        {statsError && <Alert variant="warning">{statsError}</Alert>}

        {statsLoading ? (
          <LoadingSkeleton lines={4} />
        ) : stats ? (
          <div className="space-y-4">
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.kpiTotalUsers}</p>
                <p className="mt-1 text-xl font-bold text-ink">{stats.total_users}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.kpiActive30d}</p>
                <p className="mt-1 text-xl font-bold text-ink">{stats.active_users_30d}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.kpiCheckins30d}</p>
                <p className="mt-1 text-xl font-bold text-ink">{stats.checkins_30d}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.kpiCommunityPosts}</p>
                <p className="mt-1 text-xl font-bold text-ink">{stats.community_posts}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.kpiOpenReports}</p>
                <p className="mt-1 text-xl font-bold text-ink">{stats.open_reports}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-4">
                <h3 className="text-sm font-semibold text-ink">{COPY_VI.admin.proByStatusTitle}</h3>
                {Object.keys(stats.professionals_by_status || {}).length === 0 ? (
                  <p className="text-xs text-ink-muted">{COPY_VI.admin.suppressedLabel}</p>
                ) : (
                  <ul className="space-y-1 text-xs text-ink">
                    {Object.entries(stats.professionals_by_status).map(([key, cell]) => (
                      <li key={key} className="flex items-center justify-between">
                        <span className="text-ink-muted">{getProStatusLabel(key)}</span>
                        <span className="font-semibold">{renderSuppressedCount(cell)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-4">
                <h3 className="text-sm font-semibold text-ink">{COPY_VI.admin.reportsByReasonTitle}</h3>
                {Object.keys(stats.reports_by_reason || {}).length === 0 ? (
                  <p className="text-xs text-ink-muted">{COPY_VI.admin.suppressedLabel}</p>
                ) : (
                  <ul className="space-y-1 text-xs text-ink">
                    {Object.entries(stats.reports_by_reason).map(([reason, cell]) => (
                      <li key={reason} className="flex items-center justify-between">
                        <span className="text-ink-muted">{reason}</span>
                        <span className="font-semibold">{renderSuppressedCount(cell)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
            {quality && (
              <div className="space-y-3 rounded-xl border border-primary/25 bg-surface p-4">
                <h3 className="text-sm font-bold text-ink">{COPY_VI.admin.qualityTitle}</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                  <div className="rounded-xl border border-border bg-surface-muted p-3">
                    <p className="text-xs text-ink-muted">
                      {COPY_VI.admin.qualityExpertApprovalLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold text-primary">
                      {quality.expert_approval_rate !== null
                        ? formatPercent(quality.expert_approval_rate)
                        : COPY_VI.admin.qualityNoData}
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      {COPY_VI.admin.qualityExpertRejectionLabel}:{" "}
                      {quality.expert_rejection_rate !== null
                        ? formatPercent(quality.expert_rejection_rate)
                        : "—"}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted p-3">
                    <p className="text-xs text-ink-muted">
                      {COPY_VI.admin.qualityAppealAvgHoursLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold text-ink">
                      {quality.avg_appeal_resolution_hours !== null
                        ? `${quality.avg_appeal_resolution_hours} ${COPY_VI.admin.qualityHoursUnit}`
                        : COPY_VI.admin.qualityNoData}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted p-3">
                    <p className="text-xs text-ink-muted">
                      {COPY_VI.admin.qualityReport24hLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold text-primary">
                      {quality.reports_resolved_within_24h_rate !== null
                        ? formatPercent(quality.reports_resolved_within_24h_rate)
                        : COPY_VI.admin.qualityNoData}
                    </p>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted p-3">
                    <p className="text-xs text-ink-muted">
                      {COPY_VI.admin.qualityAptCompletionLabel}
                    </p>
                    <p className="mt-1 text-lg font-bold text-ink">
                      {quality.appointment_completion_rate !== null
                        ? formatPercent(quality.appointment_completion_rate)
                        : COPY_VI.admin.qualityNoData}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        ) : null}
      </Card>

      {/* 2. Traffic (DAU/WAU/MAU) */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.trafficTitle}</h2>
          {traffic.length > 0 && (
            <span className="text-xs text-ink-muted">
              {traffic[0].consented_n} {COPY_VI.admin.consentedSuffix}
            </span>
          )}
        </div>

        <form
          onSubmit={handleTrafficSubmit}
          className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <div className="space-y-1">
            <label htmlFor="admin-traffic-from" className="block text-xs font-semibold text-ink">
              {COPY_VI.admin.trafficFromLabel}
            </label>
            <input
              id="admin-traffic-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="admin-traffic-to" className="block text-xs font-semibold text-ink">
              {COPY_VI.admin.trafficToLabel}
            </label>
            <input
              id="admin-traffic-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>
          <div className="space-y-1">
            <label htmlFor="admin-traffic-granularity" className="block text-xs font-semibold text-ink">
              {COPY_VI.admin.trafficGranularityLabel}
            </label>
            <select
              id="admin-traffic-granularity"
              value={granularity}
              onChange={(e) => setGranularity(e.target.value as TrafficGranularity)}
              className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="day">{COPY_VI.admin.granularityDay}</option>
              <option value="week">{COPY_VI.admin.granularityWeek}</option>
              <option value="month">{COPY_VI.admin.granularityMonth}</option>
            </select>
          </div>
          <Button type="submit" variant="primary" className="motion-reduce:transition-none">
            {COPY_VI.admin.trafficApplyBtn}
          </Button>
        </form>

        {trafficError && <Alert variant="warning">{trafficError}</Alert>}

        {trafficLoading ? (
          <LoadingSkeleton lines={3} />
        ) : traffic.length === 0 ? (
          <EmptyState
            title={COPY_VI.admin.trafficEmptyTitle}
            description={COPY_VI.admin.trafficEmptyDesc}
          />
        ) : (
          <div className="space-y-3">
            <div className="overflow-x-auto">
              <table className="min-w-[360px] w-full text-left text-xs text-ink">
                <thead className="border-b border-border text-ink-muted">
                  <tr>
                    <th className="py-2 pr-4">{COPY_VI.admin.trafficColPeriod}</th>
                    <th className="py-2 pr-4">{COPY_VI.admin.trafficColActiveUsers}</th>
                    <th className="py-2">{COPY_VI.admin.trafficColAppOpens}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {traffic.slice(0, trafficVisible).map((pt) => (
                    <tr key={pt.period_start}>
                      <td className="py-2 pr-4 font-medium">{pt.period_start}</td>
                      <td className="py-2 pr-4">{pt.active_users}</td>
                      <td className="py-2">{pt.app_opens}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {trafficVisible < traffic.length && (
              <div className="flex justify-center">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={() => setTrafficVisible((prev) => prev + ADMIN_PAGE_SIZE)}
                  className="border border-strong motion-reduce:transition-none"
                >
                  {COPY_VI.admin.loadMoreBtn}
                </Button>
              </div>
            )}
          </div>
        )}
      </Card>

      {/* 3. Retention (D1 / D7 / D30) */}
      <Card className="space-y-4 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.retentionTitle}</h2>
          {retention && (
            <span className="text-xs text-ink-muted">
              {retention.consented_n} {COPY_VI.admin.consentedSuffix}
            </span>
          )}
        </div>

        {retentionError && <Alert variant="warning">{retentionError}</Alert>}

        {retentionLoading ? (
          <LoadingSkeleton lines={3} />
        ) : retention ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.retentionOverallLabel}</p>
                <p className="mt-1 text-lg font-bold text-ink">{retention.overall.total_users}</p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.retentionD1}</p>
                <p className="mt-1 text-lg font-bold text-ink">
                  {formatPercent(retention.overall.d1_rate)}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.retentionD7}</p>
                <p className="mt-1 text-lg font-bold text-ink">
                  {formatPercent(retention.overall.d7_rate)}
                </p>
              </div>
              <div className="rounded-xl border border-border bg-surface-muted p-3">
                <p className="text-xs text-ink-muted">{COPY_VI.admin.retentionD30}</p>
                <p className="mt-1 text-lg font-bold text-ink">
                  {formatPercent(retention.overall.d30_rate)}
                </p>
              </div>
            </div>

            {retention.cohorts.length === 0 ? (
              <EmptyState
                title={COPY_VI.admin.retentionEmptyTitle}
                description={COPY_VI.admin.retentionEmptyDesc}
              />
            ) : (
              <div className="space-y-3">
                <div className="overflow-x-auto">
                  <table className="min-w-[480px] w-full text-left text-xs text-ink">
                    <thead className="border-b border-border text-ink-muted">
                      <tr>
                        <th className="py-2 pr-3">{COPY_VI.admin.retentionCohortDay}</th>
                        <th className="py-2 pr-3">{COPY_VI.admin.retentionCohortSize}</th>
                        <th className="py-2 pr-3">{COPY_VI.admin.retentionD1}</th>
                        <th className="py-2 pr-3">{COPY_VI.admin.retentionD7}</th>
                        <th className="py-2">{COPY_VI.admin.retentionD30}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {retention.cohorts.slice(0, cohortsVisible).map((c) => {
                        const isSuppressed = c.suppressed || c.cohort_size === null;
                        return (
                          <tr key={c.cohort_day}>
                            <td className="py-2 pr-3 font-medium">{c.cohort_day}</td>
                            <td className="py-2 pr-3">
                              {isSuppressed ? COPY_VI.admin.suppressedLabel : c.cohort_size}
                            </td>
                            <td className="py-2 pr-3">
                              {isSuppressed ? COPY_VI.admin.suppressedLabel : formatPercent(c.d1_rate)}
                            </td>
                            <td className="py-2 pr-3">
                              {isSuppressed ? COPY_VI.admin.suppressedLabel : formatPercent(c.d7_rate)}
                            </td>
                            <td className="py-2">
                              {isSuppressed ? COPY_VI.admin.suppressedLabel : formatPercent(c.d30_rate)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {cohortsVisible < retention.cohorts.length && (
                  <div className="flex justify-center">
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setCohortsVisible((prev) => prev + ADMIN_PAGE_SIZE)}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      {COPY_VI.admin.loadMoreBtn}
                    </Button>
                  </div>
                )}
              </div>
            )}
          </div>
        ) : null}
      </Card>
    </section>
  );
}
