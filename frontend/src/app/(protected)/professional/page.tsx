"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CalendarClock, BarChart3, MessageSquare, Wallet } from "lucide-react";
import {
  formatMoneyVnd,
  getMyProfessionalWallet,
  type ProfessionalWalletData,
} from "@/lib/billingApi";
import { ExpertAnalyticsOverview } from "@/components/professional/ExpertAnalyticsOverview";
import { ExpertApplicationSection } from "@/components/professional/ExpertApplicationSection";
import {
  ExpertGoogleCalendarSection,
  type CalendarAppointmentItem,
} from "@/components/professional/ExpertGoogleCalendarSection";
import { ExpertScheduleSection } from "@/components/professional/ExpertScheduleSection";
import {
  getMyProfessionalStats,
  listMyExpertSlots,
  type ExpertSlotItem,
  type ExpertStatsData,
} from "@/lib/expertPortalApi";
import { Alert } from "@/components/ui/Alert";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { apiClient } from "@/lib/apiClient";
import {
  LIST_PAGE_SIZE,
  listProfessionalAppointments,
  listProfessionalClients,
  PRO_APPOINTMENTS_PAGE_SIZE,
  type ConsentedClientItem,
  type ProAppointmentItem,
} from "@/lib/appointmentsApi";
import {
  getMyExpertApplication,
  type ExpertApplication,
} from "@/lib/expertApplicationApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

interface ProProfile {
  id: string;
  full_name: string;
  title: string;
  bio: string;
  hourly_rate: string;
  is_verified: boolean;
}

interface ConsentedClient {
  user_id: string;
  scope: string;
  granted_at?: string | null;
}

function unwrapData<T>(value: T | { data: T }): T {
  if (value && typeof value === "object" && "data" in value) {
    return (value as { data: T }).data;
  }
  return value as T;
}

export default function ProfessionalPortalPage() {
  const [application, setApplication] = useState<ExpertApplication | null>(null);
  const [appLoading, setAppLoading] = useState(true);
  const [appError, setAppError] = useState<string | null>(null);

  const [profile, setProfile] = useState<ProProfile | null>(null);
  const [appointments, setAppointments] = useState<CalendarAppointmentItem[]>([]);
  const [slots, setSlots] = useState<ExpertSlotItem[]>([]);
  const [wallet, setWallet] = useState<ProfessionalWalletData | null>(null);
  const [stats, setStats] = useState<ExpertStatsData | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [portalLoading, setPortalLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [clients, setClients] = useState<ConsentedClientItem[]>([]);
  const [hasMoreClients, setHasMoreClients] = useState(false);
  const [loadingMoreClients, setLoadingMoreClients] = useState(false);
  const [selectedSummary, setSelectedSummary] = useState<{
    user_id: string;
    summary: Record<string, unknown>;
  } | null>(null);
  const [portalError, setPortalError] = useState<string | null>(null);

  const loadApplication = useCallback(async () => {
    setAppLoading(true);
    setAppError(null);
    try {
      const app = await getMyExpertApplication();
      setApplication(app);
    } catch {
      setAppError(COPY_VI.expertApply.errorLoad);
    } finally {
      setAppLoading(false);
    }
  }, []);

  useEffect(() => {
    loadApplication();
  }, [loadApplication]);

  useEffect(() => {
    if (application?.status !== "approved") {
      setProfile(null);
      setAppointments([]);
      setClients([]);
      setHasMore(false);
      setHasMoreClients(false);
      return;
    }

    let active = true;
    async function loadPortal() {
      setPortalLoading(true);
      setPortalError(null);
      try {
        const [pRes, aRes, cRes, sRes] = await Promise.all([
          apiClient.get<ProProfile | { data: ProProfile }>("/api/v1/professionals/me/profile"),
          listProfessionalAppointments(0, PRO_APPOINTMENTS_PAGE_SIZE),
          listProfessionalClients(0, LIST_PAGE_SIZE),
          listMyExpertSlots().catch(() => [] as ExpertSlotItem[]),
        ]);
        if (!active) return;
        setProfile(unwrapData(pRes) ?? null);
        setAppointments(aRes as CalendarAppointmentItem[]);
        setHasMore(aRes.length >= PRO_APPOINTMENTS_PAGE_SIZE);
        setClients(cRes);
        setHasMoreClients(cRes.length >= LIST_PAGE_SIZE);
        setSlots(Array.isArray(sRes) ? sRes : []);
        void getMyProfessionalWallet().then((w) => {
          if (active && w && typeof w === "object" && !Array.isArray(w)) setWallet(w);
        }).catch(() => {});
        void getMyProfessionalStats().then((st) => {
          if (active && st && typeof st === "object" && !Array.isArray(st) && "total_clients" in st) {
            setStats(st);
          }
        }).catch(() => {});
      } catch {
        if (active) setPortalError(COPY_VI.professional.loadError);
      } finally {
        if (active) setPortalLoading(false);
      }
    }
    loadPortal();
    return () => {
      active = false;
    };
  }, [application?.status]);

  async function handleLoadMoreAppointments() {
    setLoadingMore(true);
    setPortalError(null);
    try {
      const nextBatch = await listProfessionalAppointments(
        appointments.length,
        PRO_APPOINTMENTS_PAGE_SIZE
      );
      const existingIds = new Set(appointments.map((a) => a.id));
      const newItems = nextBatch.filter((item) => !existingIds.has(item.id));
      if (newItems.length > 0) {
        setAppointments((prev) => [...prev, ...newItems]);
      }
      setHasMore(nextBatch.length >= PRO_APPOINTMENTS_PAGE_SIZE && newItems.length > 0);
    } catch {
      setPortalError(COPY_VI.professional.loadError);
    } finally {
      setLoadingMore(false);
    }
  }

  async function handleLoadMoreClients() {
    setLoadingMoreClients(true);
    setPortalError(null);
    try {
      const nextBatch = await listProfessionalClients(clients.length, LIST_PAGE_SIZE);
      const existingIds = new Set(clients.map((c) => c.user_id));
      const newItems = nextBatch.filter((item) => !existingIds.has(item.user_id));
      if (newItems.length > 0) {
        setClients((prev) => [...prev, ...newItems]);
      }
      setHasMoreClients(nextBatch.length >= LIST_PAGE_SIZE && newItems.length > 0);
    } catch {
      setPortalError(COPY_VI.professional.loadError);
    } finally {
      setLoadingMoreClients(false);
    }
  }

  function handleAppointmentUpdated(updated: ProAppointmentItem) {
    setAppointments((prev) => prev.map((a) => (a.id === updated.id ? updated : a)));
  }

  const [selectedClientDetail, setSelectedClientDetail] = useState<{
    display_name?: string;
    shared_screenings?: Array<{
      id: string;
      questionnaire_code: string;
      score: number;
      max_score: number;
      severity_level: string;
      interpretation: string;
    }>;
    shared_ai_insights?: Array<{
      id: string;
      topics: string[];
      summary: string;
    }>;
  } | null>(null);

  async function handleViewSummary(userId: string) {
    try {
      const detailRes = await apiClient.get<
        | Record<string, unknown>
        | { data: Record<string, unknown> }
      >(`/api/v1/professionals/me/clients/${userId}`);
      const detail = unwrapData(detailRes) as typeof selectedClientDetail;
      setSelectedClientDetail(detail);
      setSelectedSummary({ user_id: userId, summary: detail ?? {} });
    } catch {
      setSelectedClientDetail(null);
      setPortalError(COPY_VI.professional.loadError);
    }
  }

  return (
    <main className="mx-auto max-w-5xl space-y-6 px-4 py-6">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <BrandLogo size="sm" showGlow />
        <div className="space-y-0.5">
          <h1 className="text-2xl font-bold text-ink">{COPY_VI.professional.pageTitle}</h1>
          <p className="text-sm text-ink-muted">{COPY_VI.professional.pageSubtitle}</p>
        </div>
      </header>

      <ExpertApplicationSection
        application={application}
        isLoading={appLoading}
        loadError={appError}
        onRefresh={loadApplication}
      />

      {application?.status === "approved" && (
        <>
          {portalError && <Alert variant="warning">{portalError}</Alert>}

          {profile && (
            <Card className="space-y-2 p-4">
              <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-ink">{COPY_VI.professional.profileTitle}</h2>
                  <p className="font-medium text-ink">{profile.full_name}</p>
                  <p className="text-sm text-ink-muted">{profile.title}</p>
                  <p className="text-sm text-ink-muted">{profile.bio}</p>
                </div>
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Link
                    href="/professional/availability"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary inline-flex items-center gap-1.5"
                  >
                    <CalendarClock className="w-3.5 h-3.5 text-primary" />
                    <span>Lịch rảnh / Cố định</span>
                  </Link>
                  <Link
                    href="/professional/clients"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary inline-flex items-center gap-1.5"
                  >
                    <BarChart3 className="w-3.5 h-3.5 text-primary" />
                    <span>Phân tích khách hàng</span>
                  </Link>
                  <Link
                    href="/professional/messages"
                    className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-primary text-white hover:opacity-90 inline-flex items-center gap-1.5"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Tin nhắn khách hàng</span>
                  </Link>
                </div>
              </div>
            </Card>
          )}

          {stats && <ExpertAnalyticsOverview stats={stats} />}

          {wallet && (
            <Card className="p-4 flex flex-wrap items-center justify-between gap-4 border-primary/25 bg-primary/5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-primary/15 text-primary flex items-center justify-center shrink-0">
                  <Wallet className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-ink-muted">Ví Chuyên gia (Escrow)</p>
                  <div className="flex flex-wrap items-center gap-4 mt-0.5 text-sm">
                    <span className="font-bold text-primary">
                      Khả dụng: {formatMoneyVnd(wallet.wallet_available_vnd)}
                    </span>
                    <span className="font-semibold text-ink">
                      Đang tạm giữ Escrow: {formatMoneyVnd(wallet.wallet_held_vnd)}
                    </span>
                  </div>
                </div>
              </div>
              <p className="text-xs text-ink-muted">
                Tiền tạm giữ sẽ tự động chuyển sang Khả dụng khi cả hai bấm &ldquo;Tôi đã tham gia&rdquo;.
              </p>
            </Card>
          )}

          <ExpertGoogleCalendarSection
            appointments={appointments}
            slots={slots}
            onSlotsChanged={setSlots}
            onAppointmentUpdated={handleAppointmentUpdated}
          />

          <ExpertScheduleSection
            appointments={appointments}
            hasMore={hasMore}
            isLoading={portalLoading}
            loadingMore={loadingMore}
            onLoadMore={handleLoadMoreAppointments}
            onAppointmentUpdated={handleAppointmentUpdated}
          />

          <Card className="space-y-3 p-4">
            <h2 className="text-lg font-semibold text-ink">{COPY_VI.professional.clientsTitle}</h2>
            {clients.length === 0 ? (
              <p className="text-sm text-ink-muted">{COPY_VI.professional.noClients}</p>
            ) : (
              <ul className="space-y-2">
                {clients.map((c) => {
                  const displayName = c.display_name || c.user_id;
                  const initials = displayName.trim().charAt(0).toUpperCase() || "K";
                  return (
                  <li
                    key={c.user_id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-strong p-3.5"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-primary/15 text-primary font-bold text-xs flex items-center justify-center shrink-0">
                        {initials}
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-ink truncate">{displayName}</p>
                        <p className="text-xs text-ink-muted">
                          Đã đồng ý chia sẻ ({c.scope === "summary" ? "Bản tóm tắt hồ sơ" : c.scope})
                          {typeof c.completed_sessions === "number" &&
                            ` • ${c.completed_sessions} buổi hoàn tất`}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <Link
                        href={`/professional/clients?userId=${encodeURIComponent(c.user_id)}`}
                        className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary inline-flex items-center"
                      >
                        Phân tích chi tiết
                      </Link>
                      <Button
                        type="button"
                        variant="secondary"
                        className="border border-strong motion-reduce:transition-none"
                        onClick={() => handleViewSummary(c.user_id)}
                      >
                        {COPY_VI.professional.viewSummaryBtn}
                      </Button>
                    </div>
                  </li>
                  );
                })}
              </ul>
            )}
            {!portalLoading && hasMoreClients && (
              <div className="flex justify-center pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  data-testid="clients-load-more"
                  disabled={loadingMoreClients}
                  onClick={handleLoadMoreClients}
                  className="border border-strong motion-reduce:transition-none"
                >
                  {loadingMoreClients
                    ? COPY_VI.appointmentsFlow.loadingMoreBtn
                    : COPY_VI.appointmentsFlow.loadMoreBtn}
                </Button>
              </div>
            )}
          </Card>

          {selectedSummary && (
            <Card className="space-y-4 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-ink">{COPY_VI.professional.summaryTitle}</h2>
                <Button
                  type="button"
                  variant="secondary"
                  className="border border-strong motion-reduce:transition-none"
                  onClick={() => {
                    setSelectedSummary(null);
                    setSelectedClientDetail(null);
                  }}
                >
                  {COPY_VI.professional.closeBtn}
                </Button>
              </div>

              {selectedClientDetail?.shared_screenings &&
                selectedClientDetail.shared_screenings.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-3">
                    <h3 className="text-xs font-bold text-ink">Kết quả sàng lọc được chia sẻ</h3>
                    {selectedClientDetail.shared_screenings.map((s) => (
                      <div key={s.id} className="text-xs text-ink-muted">
                        <strong className="text-ink">{s.questionnaire_code}</strong>: {s.score}/{s.max_score} ({s.severity_level}) — {s.interpretation}
                      </div>
                    ))}
                  </div>
                )}

              {selectedClientDetail?.shared_ai_insights &&
                selectedClientDetail.shared_ai_insights.length > 0 && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-3">
                    <h3 className="text-xs font-bold text-ink">Tóm tắt AI Đồng hành được chia sẻ</h3>
                    {selectedClientDetail.shared_ai_insights.map((ins) => (
                      <div key={ins.id} className="text-xs text-ink-muted space-y-1">
                        {ins.topics.length > 0 && (
                          <p className="font-semibold text-primary">
                            Chủ đề: {ins.topics.join(", ")}
                          </p>
                        )}
                        <p className="text-ink">{ins.summary}</p>
                      </div>
                    ))}
                  </div>
                )}

              <pre className="overflow-x-auto text-xs text-ink-muted">
                {JSON.stringify(selectedSummary.summary, null, 2)}
              </pre>
            </Card>
          )}
        </>
      )}
    </main>
  );
}
