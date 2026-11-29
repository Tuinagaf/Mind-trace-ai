"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import {
  ADMIN_PAGE_SIZE,
  listAdminReports,
  resolveAdminReport,
  type AdminReportItem,
} from "@/lib/adminApi";
import { COPY_VI } from "../../../../shared/copy/vi";

export function AdminReportsSection() {
  const [reports, setReports] = useState<AdminReportItem[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await listAdminReports(0, ADMIN_PAGE_SIZE);
      setReports(data);
      setHasMore(data.length >= ADMIN_PAGE_SIZE);
    } catch {
      setErrorMsg(COPY_VI.admin.reportsLoadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadInitial();
  }, [loadInitial]);

  async function handleLoadMore() {
    setLoadingMore(true);
    setErrorMsg(null);
    try {
      const next = await listAdminReports(reports.length, ADMIN_PAGE_SIZE);
      const existing = new Set(reports.map((r) => r.id));
      const fresh = next.filter((r) => !existing.has(r.id));
      if (fresh.length === 0) {
        setHasMore(false);
      } else {
        setReports((prev) => [...prev, ...fresh]);
        setHasMore(fresh.length >= ADMIN_PAGE_SIZE);
      }
    } catch {
      setErrorMsg(COPY_VI.admin.reportsLoadError);
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleResolve(reportId: string, action: "hide_post" | "dismiss") {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyId(reportId);
    try {
      await resolveAdminReport(reportId, action);
      setReports((prev) =>
        prev.map((r) => (r.id === reportId ? { ...r, status: "resolved" } : r))
      );
      setNoticeMsg(COPY_VI.admin.reportResolveSuccess);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(COPY_VI.admin.reportResolveError);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.reportsTitle}</h2>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={3} />
      ) : reports.length === 0 ? (
        <EmptyState
          title={COPY_VI.admin.reportsEmptyTitle}
          description={COPY_VI.admin.reportsEmptyDesc}
        />
      ) : (
        <div className="space-y-3">
          <ul className="space-y-3">
            {reports.map((rep) => {
              const isResolved = rep.status === "resolved";
              return (
                <li
                  key={rep.id}
                  className="space-y-2 rounded-xl border border-strong bg-surface-muted p-4 text-xs text-ink"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="font-semibold">
                      {COPY_VI.admin.reportIdLabel} {rep.id}
                    </p>
                    <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 font-semibold">
                      {isResolved
                        ? COPY_VI.admin.reportStatusResolved
                        : COPY_VI.admin.reportStatusOpen}
                    </span>
                  </div>
                  <p className="text-ink-muted">
                    {COPY_VI.admin.reportPostIdLabel} {rep.post_id} • {COPY_VI.admin.reportReasonLabel}{" "}
                    {rep.reason_code}
                  </p>

                  {!isResolved && (
                    <div className="flex flex-wrap gap-2 pt-1">
                      <Button
                        type="button"
                        variant="primary"
                        data-testid={`report-hide-${rep.id}`}
                        disabled={busyId === rep.id}
                        onClick={() => handleResolve(rep.id, "hide_post")}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.admin.reportHidePostBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        data-testid={`report-dismiss-${rep.id}`}
                        disabled={busyId === rep.id}
                        onClick={() => handleResolve(rep.id, "dismiss")}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.admin.reportDismissBtn}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {hasMore && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="secondary"
                disabled={loadingMore}
                onClick={handleLoadMore}
                className="border border-strong motion-reduce:transition-none"
              >
                {loadingMore ? COPY_VI.admin.loadingMoreBtn : COPY_VI.admin.loadMoreBtn}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
