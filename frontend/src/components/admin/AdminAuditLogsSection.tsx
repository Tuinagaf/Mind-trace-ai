"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw, Search, ShieldCheck } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { apiClient, ApiError } from "@/lib/apiClient";
import { COPY_VI } from "../../../../shared/copy/vi";

export interface AdminAuditLogItem {
  id: string;
  action: string;
  target_user_id: string | null;
  role: string;
  created_at: string | null;
  detail: Record<string, unknown> | null;
}

const PAGE_SIZE = 25;

function formatDateTime(iso: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN");
  } catch {
    return iso;
  }
}

export function AdminAuditLogsSection() {
  const c = COPY_VI.admin;
  const [items, setItems] = useState<AdminAuditLogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionFilter, setActionFilter] = useState("");

  const fetchLogs = useCallback(
    async (offset: number, append: boolean) => {
      if (append) {
        setLoadingMore(true);
      } else {
        setLoading(true);
      }
      setError(null);
      try {
        const rows = await apiClient.get<AdminAuditLogItem[]>(
          `/admin/audit-logs?limit=${PAGE_SIZE}&offset=${offset}`
        );
        const list = Array.isArray(rows) ? rows : [];
        setItems((prev) => (append ? [...prev, ...list] : list));
        setHasMore(list.length === PAGE_SIZE);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : c.auditLoadError);
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [c.auditLoadError]
  );

  useEffect(() => {
    void fetchLogs(0, false);
  }, [fetchLogs]);

  const filtered = useMemo(() => {
    const q = actionFilter.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (row) =>
        row.action.toLowerCase().includes(q) ||
        row.role.toLowerCase().includes(q)
    );
  }, [items, actionFilter]);

  return (
    <Card className="space-y-4 p-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span>{c.auditTitle}</span>
          </h2>
          <p className="text-xs text-ink-muted">{c.auditSubtitle}</p>
        </div>

        <Button
          type="button"
          variant="secondary"
          onClick={() => void fetchLogs(0, false)}
          disabled={loading}
          className="min-h-[44px] flex items-center gap-2 shrink-0 motion-reduce:transition-none"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>{c.auditRefreshBtn}</span>
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={actionFilter}
          onChange={(e) => setActionFilter(e.target.value)}
          placeholder={c.auditFilterPlaceholder}
          aria-label={c.auditFilterPlaceholder}
          className="w-full min-h-[44px] bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
        />
      </div>

      {error && <Alert variant="warning">{error}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : filtered.length === 0 ? (
        <EmptyState title={c.auditEmptyTitle} description={c.auditEmptyDesc} />
      ) : (
        <div className="overflow-x-auto">
          <table className="min-w-[560px] w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-border text-ink-muted whitespace-nowrap">
                <th className="py-2.5 pr-4 font-semibold">{c.auditActionCol}</th>
                <th className="py-2.5 pr-4 font-semibold">{c.auditRoleCol}</th>
                <th className="py-2.5 pr-4 font-semibold">{c.auditTargetCol}</th>
                <th className="py-2.5 font-semibold">{c.auditTimeCol}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((row) => (
                <tr key={row.id} className="hover:bg-surface-muted/60">
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-ink">
                    {row.action}
                  </td>
                  <td className="py-2.5 pr-4">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/10 text-primary border border-primary/25">
                      {row.role}
                    </span>
                  </td>
                  <td className="py-2.5 pr-4 font-mono text-[11px] text-ink-muted">
                    {row.target_user_id ? row.target_user_id.slice(0, 12) : "—"}
                  </td>
                  <td className="py-2.5 text-ink-muted">
                    {formatDateTime(row.created_at)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {hasMore && !loading && (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={loadingMore}
            onClick={() => void fetchLogs(items.length, true)}
            className="min-h-[44px] motion-reduce:transition-none"
          >
            {c.auditLoadMoreBtn}
          </Button>
        </div>
      )}
    </Card>
  );
}
