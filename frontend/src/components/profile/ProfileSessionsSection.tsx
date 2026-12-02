"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, Monitor, Smartphone, LogOut } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { ApiError } from "@/lib/apiClient";
import {
  listAuthSessions,
  revokeAuthSession,
  revokeOtherSessions,
  type AuthSessionItem,
} from "@/lib/accountActivityApi";
import { COPY_VI } from "../../../../shared/copy/vi";

function formatPlatformLabel(platform: string): string {
  const p = COPY_VI.profile;
  const norm = (platform || "web").toLowerCase();
  if (norm === "ios") return p.sessionPlatformIos;
  if (norm === "android") return p.sessionPlatformAndroid;
  return p.sessionPlatformWeb;
}

function formatIsoShort(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function ProfileSessionsSection() {
  const p = COPY_VI.profile;
  const [sessions, setSessions] = useState<AuthSessionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyFamilyId, setBusyFamilyId] = useState<string | null>(null);
  const [revokingOthers, setRevokingOthers] = useState(false);

  useEffect(() => {
    let active = true;
    if (typeof listAuthSessions !== "function") {
      setLoading(false);
      return;
    }
    setLoading(true);
    listAuthSessions()
      .then((rows) => {
        if (!active) return;
        setSessions(Array.isArray(rows) ? rows : []);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : p.sessionsLoadError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [p.sessionsLoadError]);

  const otherSessionsCount = sessions.filter((s) => !s.is_current).length;

  const handleRevokeOne = async (familyId: string) => {
    if (busyFamilyId || typeof revokeAuthSession !== "function") return;
    setBusyFamilyId(familyId);
    setError(null);
    setNotice(null);
    try {
      await revokeAuthSession(familyId);
      setSessions((prev) => prev.filter((s) => s.family_id !== familyId));
      setNotice(p.sessionRevokeSuccess);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.sessionRevokeError);
    } finally {
      setBusyFamilyId(null);
    }
  };

  const handleRevokeOthers = async () => {
    if (revokingOthers || typeof revokeOtherSessions !== "function") return;
    setRevokingOthers(true);
    setError(null);
    setNotice(null);
    try {
      await revokeOtherSessions();
      setSessions((prev) => prev.filter((s) => s.is_current));
      setNotice(p.sessionRevokeOthersSuccess);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.sessionRevokeError);
    } finally {
      setRevokingOthers(false);
    }
  };

  return (
    <section className="astra-card p-6 md:p-8 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-sm font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span>{p.sessionsTitle}</span>
          </h2>
          <p className="text-xs text-ink-muted">{p.sessionsSubtitle}</p>
        </div>
        {otherSessionsCount > 0 && (
          <button
            type="button"
            disabled={revokingOthers}
            onClick={handleRevokeOthers}
            className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white disabled:opacity-60 inline-flex items-center justify-center gap-1.5 transition-colors motion-reduce:transition-none shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>{p.sessionRevokeOthersButton}</span>
          </button>
        )}
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {loading ? (
        <p className="text-xs text-ink-muted">{p.sessionsLoading}</p>
      ) : sessions.length === 0 ? (
        <p className="text-xs text-ink-muted">{p.sessionsEmpty}</p>
      ) : (
        <ul className="space-y-3">
          {sessions.map((session) => {
            const isMobile =
              session.platform === "ios" || session.platform === "android";
            const Icon = isMobile ? Smartphone : Monitor;
            return (
              <li
                key={session.family_id}
                className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 p-3.5 rounded-xl bg-surface-muted border border-border"
              >
                <div className="flex items-start gap-3">
                  <div className="w-9 h-9 rounded-lg bg-surface border border-border flex items-center justify-center text-primary shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {formatPlatformLabel(session.platform)}
                      </span>
                      {session.is_current && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary border border-primary/30">
                          {p.sessionCurrentBadge}
                        </span>
                      )}
                    </div>
                    {session.created_at && (
                      <p className="text-[11px] text-ink-muted">
                        Đăng nhập lúc: {formatIsoShort(session.created_at)}
                      </p>
                    )}
                  </div>
                </div>

                {!session.is_current && (
                  <button
                    type="button"
                    disabled={busyFamilyId === session.family_id}
                    onClick={() => handleRevokeOne(session.family_id)}
                    className="min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface text-ink border border-border hover:border-primary hover:text-primary disabled:opacity-60 transition-colors motion-reduce:transition-none shrink-0"
                  >
                    {busyFamilyId === session.family_id
                      ? p.sessionRevokingButton
                      : p.sessionRevokeButton}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
