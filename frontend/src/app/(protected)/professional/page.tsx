"use client";

import { useCallback, useEffect, useState } from "react";
import { ExpertApplicationSection } from "@/components/professional/ExpertApplicationSection";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { apiClient } from "@/lib/apiClient";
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

interface ProAppointment {
  id: string;
  user_id: string;
  scheduled_time: string;
  format: string;
  status: string;
  notes?: string | null;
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
  const [appointments, setAppointments] = useState<ProAppointment[]>([]);
  const [clients, setClients] = useState<ConsentedClient[]>([]);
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
      return;
    }

    let active = true;
    async function loadPortal() {
      setPortalError(null);
      try {
        const [pRes, aRes, cRes] = await Promise.all([
          apiClient.get<ProProfile | { data: ProProfile }>("/api/v1/professionals/me/profile"),
          apiClient.get<ProAppointment[] | { data: ProAppointment[] }>(
            "/api/v1/professionals/me/appointments"
          ),
          apiClient.get<ConsentedClient[] | { data: ConsentedClient[] }>(
            "/api/v1/professionals/me/clients"
          ),
        ]);
        if (!active) return;
        setProfile(unwrapData(pRes) ?? null);
        const unwrappedApts = unwrapData(aRes);
        const unwrappedClients = unwrapData(cRes);
        setAppointments(Array.isArray(unwrappedApts) ? unwrappedApts : []);
        setClients(Array.isArray(unwrappedClients) ? unwrappedClients : []);
      } catch {
        if (active) setPortalError(COPY_VI.professional.loadError);
      }
    }
    loadPortal();
    return () => {
      active = false;
    };
  }, [application?.status]);

  async function handleStatus(id: string, status: "confirmed" | "cancelled") {
    try {
      const res = await apiClient.patch<ProAppointment | { data: ProAppointment }>(
        `/api/v1/professionals/me/appointments/${id}`,
        { status }
      );
      const updated = unwrapData(res);
      setAppointments((prev) => prev.map((a) => (a.id === id ? updated : a)));
    } catch {
      setPortalError(COPY_VI.professional.updateError);
    }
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
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-ink">{COPY_VI.professional.pageTitle}</h1>
        <p className="text-sm text-ink-muted">{COPY_VI.professional.pageSubtitle}</p>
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

          <Card className="space-y-3 p-4">
            <h2 className="text-lg font-semibold text-ink">{COPY_VI.professional.appointmentsTitle}</h2>
            {appointments.length === 0 ? (
              <p className="text-sm text-ink-muted">{COPY_VI.professional.noAppointments}</p>
            ) : (
              <ul className="space-y-2">
                {appointments.map((apt) => (
                  <li
                    key={apt.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-strong p-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-ink">{apt.scheduled_time}</p>
                      <p className="text-xs text-ink-muted">
                        {apt.format} • {apt.status}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        className="border border-strong motion-reduce:transition-none"
                        onClick={() => handleStatus(apt.id, "confirmed")}
                      >
                        {COPY_VI.professional.confirmBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        className="border border-strong motion-reduce:transition-none"
                        onClick={() => handleStatus(apt.id, "cancelled")}
                      >
                        {COPY_VI.professional.cancelBtn}
                      </Button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>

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
