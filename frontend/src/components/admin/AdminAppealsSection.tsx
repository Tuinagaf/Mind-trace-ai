"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import {
  ADMIN_PAGE_SIZE,
  decideExpertAppeal,
  listAdminAppeals,
  type AdminAppealItem,
  type AppealStatus,
} from "@/lib/adminApi";
import { COPY_VI } from "../../../../shared/copy/vi";

export function AdminAppealsSection() {
  const [statusFilter, setStatusFilter] = useState<AppealStatus | "">("open");
  const [appeals, setAppeals] = useState<AdminAppealItem[]>([]);
  const [visibleCount, setVisibleCount] = useState(ADMIN_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadAppeals = useCallback(async (filter: AppealStatus | "") => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await listAdminAppeals(filter);
      setAppeals(data);
      setVisibleCount(ADMIN_PAGE_SIZE);
    } catch {
      setErrorMsg(COPY_VI.admin.appealsLoadError);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAppeals(statusFilter);
  }, [loadAppeals, statusFilter]);

  async function handleDecision(expertId: string, decision: "upheld" | "overturned") {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyId(expertId);
    try {
      await decideExpertAppeal(expertId, decision);
      setNoticeMsg(COPY_VI.admin.appealDecisionSuccess);
      await loadAppeals(statusFilter);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(COPY_VI.admin.appealDecisionError);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className="space-y-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold text-ink">{COPY_VI.admin.appealsTitle}</h2>
        <div className="flex items-center gap-2">
          <label htmlFor="admin-appeals-filter" className="text-xs font-semibold text-ink">
            {COPY_VI.admin.appealsFilterLabel}
          </label>
          <select
            id="admin-appeals-filter"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as AppealStatus | "")}
            className="rounded-xl border border-strong bg-surface px-3 py-1.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
          >
            <option value="">{COPY_VI.admin.appealsFilterAll}</option>
            <option value="open">{COPY_VI.admin.appealsFilterOpen}</option>
            <option value="upheld">{COPY_VI.admin.appealsFilterUpheld}</option>
            <option value="overturned">{COPY_VI.admin.appealsFilterOverturned}</option>
          </select>
        </div>
      </div>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={3} />
      ) : appeals.length === 0 ? (
        <EmptyState
          title={COPY_VI.admin.appealsEmptyTitle}
          description={COPY_VI.admin.appealsEmptyDesc}
        />
      ) : (
        <div className="space-y-3">
          <ul className="space-y-3">
            {appeals.slice(0, visibleCount).map((item) => (
              <li
                key={`${item.expert_id}-${item.submitted_at ?? ""}`}
                className="space-y-2 rounded-xl border border-strong bg-surface-muted p-4 text-xs text-ink"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="font-semibold">
                    {COPY_VI.admin.appealExpertIdLabel} {item.expert_id}
                  </p>
                  <span className="rounded-full border border-border bg-surface px-2.5 py-0.5 font-semibold">
                    {item.appeal_status}
                  </span>
                </div>
                {item.appeal_deadline && (
                  <p className="text-ink-muted">
                    {COPY_VI.admin.appealDeadlineLabel} {item.appeal_deadline}
                  </p>
                )}
                {item.submitted_at && (
                  <p className="text-ink-muted">
                    {COPY_VI.admin.appealSubmittedLabel} {item.submitted_at}
                  </p>
                )}
                {item.appeal_text && (
                  <p className="rounded-lg border border-border bg-surface p-2.5">
                    <strong>{COPY_VI.admin.appealTextLabel}</strong> {item.appeal_text}
                  </p>
                )}

                {item.appeal_status === "open" && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busyId === item.expert_id}
                      onClick={() => handleDecision(item.expert_id, "overturned")}
                      className="motion-reduce:transition-none"
                    >
                      {COPY_VI.admin.appealOverturnedBtn}
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyId === item.expert_id}
                      onClick={() => handleDecision(item.expert_id, "upheld")}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      {COPY_VI.admin.appealUpheldBtn}
                    </Button>
                  </div>
                )}
              </li>
            ))}
          </ul>

          {visibleCount < appeals.length && (
            <div className="flex justify-center">
              <Button
                type="button"
                variant="secondary"
                onClick={() => setVisibleCount((prev) => prev + ADMIN_PAGE_SIZE)}
                className="border border-strong motion-reduce:transition-none"
              >
                {COPY_VI.admin.loadMoreBtn}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
