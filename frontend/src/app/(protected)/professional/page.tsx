"use client";

import { useCallback, useEffect, useState } from "react";
import { ExpertApplicationSection } from "@/components/professional/ExpertApplicationSection";
import { ExpertScheduleSection } from "@/components/professional/ExpertScheduleSection";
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
  const [appointments, setAppointments] = useState<ProAppointmentItem[]>([]);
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
        const [pRes, aRes, cRes] = await Promise.all([
          apiClient.get<ProProfile | { data: ProProfile }>("/api/v1/professionals/me/profile"),
          listProfessionalAppointments(0, PRO_APPOINTMENTS_PAGE_SIZE),
          listProfessionalClients(0, LIST_PAGE_SIZE),
        ]);
        if (!active) return;
        setProfile(unwrapData(pRes) ?? null);
        setAppointments(aRes);
        setHasMore(aRes.length >= PRO_APPOINTMENTS_PAGE_SIZE);
        setClients(cRes);
        setHasMoreClients(cRes.length >= LIST_PAGE_SIZE);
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

  async function handleViewSummary(userId: string) {
    try {
      const res = await apiClient.get<
        | { user_id: string; summary: Record<string, unknown> }
        | { data: { user_id: string; summary: Record<string, unknown> } }
      >(`/api/v1/professionals/me/clients/${userId}/summary`);
      setSelectedSummary(unwrapData(res));
    } catch {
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
              <h2 className="text-lg font-semibold text-ink">{COPY_VI.professional.profileTitle}</h2>
              <p className="font-medium text-ink">{profile.full_name}</p>
              <p className="text-sm text-ink-muted">{profile.title}</p>
              <p className="text-sm text-ink-muted">{profile.bio}</p>
            </Card>
          )}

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
                {clients.map((c) => (
                  <li
                    key={c.user_id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-strong p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{c.user_id}</p>
                      <p className="text-xs text-ink-muted">{c.scope}</p>
                    </div>
                    <Button
                      type="button"
                      variant="secondary"
                      className="border border-strong motion-reduce:transition-none"
                      onClick={() => handleViewSummary(c.user_id)}
                    >
                      {COPY_VI.professional.viewSummaryBtn}
                    </Button>
                  </li>
                ))}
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
            <Card className="space-y-2 p-4">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-ink">{COPY_VI.professional.summaryTitle}</h2>
                <Button
                  type="button"
                  variant="secondary"
                  className="border border-strong motion-reduce:transition-none"
                  onClick={() => setSelectedSummary(null)}
                >
                  {COPY_VI.professional.closeBtn}
                </Button>
              </div>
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
