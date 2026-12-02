"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Calendar, Clock, MapPin, MessageSquare } from "lucide-react";
import { AppointmentMessagesPanel } from "@/components/appointments/AppointmentMessagesPanel";
import { UpcomingReminderBanner } from "@/components/appointments/UpcomingReminderBanner";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import { usePaginatedList } from "@/lib/usePaginatedList";
import {
  cancelMyAppointment,
  confirmAppointmentShare,
  formatDateTimeVi,
  formatVnd,
  LIST_PAGE_SIZE,
  listMyAppointments,
  type UserAppointmentItem,
} from "@/lib/appointmentsApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

function getStatusLabel(status: string): string {
  switch (status) {
    case "requested":
      return COPY_VI.appointmentsFlow.statusRequested;
    case "accepted":
      return COPY_VI.appointmentsFlow.statusAccepted;
    case "declined":
      return COPY_VI.appointmentsFlow.statusDeclined;
    case "completed":
      return COPY_VI.appointmentsFlow.statusCompleted;
    case "cancelled":
      return COPY_VI.appointmentsFlow.statusCancelled;
    default:
      return status;
  }
}

export default function AppointmentsPage() {
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [openMessagesId, setOpenMessagesId] = useState<string | null>(null);

  const fetchAppointmentsPage = useCallback(
    async (limit: number, offset: number) => listMyAppointments(limit, offset),
    []
  );
  const getAppointmentKey = useCallback((item: UserAppointmentItem) => item.id, []);
  const mapAppointmentsError = useCallback(
    () => COPY_VI.appointmentsFlow.loadAppointmentsError,
    []
  );

  const {
    items: appointments,
    isLoading: loading,
    isLoadingMore: loadingMore,
    hasMore,
    error: errorMsg,
    setError: setErrorMsg,
    loadInitial: loadAppointments,
    loadMore,
  } = usePaginatedList<UserAppointmentItem>({
    limit: LIST_PAGE_SIZE,
    fetchPage: fetchAppointmentsPage,
    getKey: getAppointmentKey,
    mapError: mapAppointmentsError,
  });

  useEffect(() => {
    void loadAppointments();
  }, [loadAppointments]);

  async function handleConfirmCancel(appointmentId: string) {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyId(appointmentId);
    try {
      await cancelMyAppointment(appointmentId);
      setConfirmCancelId(null);
      setNoticeMsg(COPY_VI.appointmentsFlow.cancelSuccess);
      await loadAppointments();
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(COPY_VI.appointmentsFlow.actionErrorGeneric);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleShareChoice(appointmentId: string, agreed: boolean) {
    setErrorMsg(null);
    setNoticeMsg(null);
    setBusyId(appointmentId);
    try {
      await confirmAppointmentShare(appointmentId, agreed);
      setNoticeMsg(COPY_VI.appointmentsFlow.shareSuccess);
      await loadAppointments();
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(COPY_VI.appointmentsFlow.actionErrorGeneric);
      }
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div>
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-accent">
            <Calendar className="h-4 w-4" />
            <span>{COPY_VI.appointmentsFlow.myAppointmentsEyebrow}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-ink">
            {COPY_VI.appointmentsFlow.myAppointmentsTitle}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            {COPY_VI.appointmentsFlow.myAppointmentsSubtitle}
          </p>
        </div>

        <Link
          href="/experts"
          className="gradient-btn-gold inline-flex items-center gap-2 self-start rounded-xl px-4 py-2.5 text-xs font-semibold sm:self-auto"
        >
          <span>{COPY_VI.appointmentsFlow.bookNewBtn}</span>
          <ArrowRight className="h-3.5 w-3.5" />
        </Link>
      </header>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      <UpcomingReminderBanner appointments={appointments} />

      {loading ? (
        <Card className="p-6">
          <LoadingSkeleton lines={4} />
        </Card>
      ) : appointments.length === 0 ? (
        <EmptyState
          title={COPY_VI.appointmentsFlow.emptyAppointmentsTitle}
          description={COPY_VI.appointmentsFlow.emptyAppointmentsDesc}
        />
      ) : (
        <div className="space-y-4">
          {appointments.map((apt) => {
            const canCancel = apt.status === "requested" || apt.status === "accepted";
            const canMessage = apt.status === "requested" || apt.status === "accepted";
            const isAccepted = apt.status === "accepted";
            const isMessagesOpen = openMessagesId === apt.id;

            return (
              <Card key={apt.id} className="space-y-4 p-6">
                <div className="flex flex-col justify-between gap-2 border-b border-border pb-3 sm:flex-row sm:items-center">
                  <div>
                    <h2 className="text-sm font-bold text-ink">{apt.professional_title}</h2>
                    <p className="text-xs text-ink-muted">
                      {apt.format === "offline"
                        ? COPY_VI.appointmentsFlow.formatOffline
                        : COPY_VI.appointmentsFlow.formatOnline}
                    </p>
                  </div>

                  <span className="w-fit rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-semibold text-ink">
                    {getStatusLabel(apt.status)}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 text-xs sm:grid-cols-2">
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted p-3 text-ink">
                    <Clock className="h-4 w-4 shrink-0 text-primary" />
                    <span>{formatDateTimeVi(apt.scheduled_at || apt.scheduled_time)}</span>
                  </div>

                  <div className="rounded-xl border border-border bg-surface-muted p-3 text-ink">
                    <span className="text-ink-muted">{COPY_VI.appointmentsFlow.priceTotalLabel} </span>
                    <strong>{formatVnd(apt.price_total)}</strong>
                  </div>
                </div>

                {apt.location_text && (
                  <div className="flex items-center gap-2 rounded-xl border border-border bg-surface-muted p-3 text-xs text-ink">
                    <MapPin className="h-4 w-4 shrink-0 text-primary" />
                    <span>
                      <strong>{COPY_VI.appointmentsFlow.locationLabel}</strong> {apt.location_text}
                    </span>
                  </div>
                )}

                {apt.notes && (
                  <p className="rounded-xl border border-border bg-surface-muted p-3 text-xs text-ink-muted">
                    <strong>{COPY_VI.appointmentsFlow.reasonLabel}</strong> {apt.notes}
                  </p>
                )}

                {(apt.summary_shareable || apt.follow_up_plan) && (
                  <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs">
                    <p className="font-bold text-primary">
                      {COPY_VI.appointmentsFlow.expertSummaryTitle}
                    </p>
                    {apt.summary_shareable && (
                      <p className="text-ink leading-relaxed">{apt.summary_shareable}</p>
                    )}
                    {apt.follow_up_plan && (
                      <p className="text-ink-muted leading-relaxed">
                        <strong>{COPY_VI.appointmentsFlow.followUpPlanLabel}</strong>{" "}
                        {apt.follow_up_plan}
                      </p>
                    )}
                  </div>
                )}

                {apt.status === "declined" && (apt.decline_reason || apt.proposed_alt_time) && (
                  <Alert variant="warning" className="space-y-1 text-xs">
                    {apt.decline_reason && (
                      <p>
                        <strong>{COPY_VI.appointmentsFlow.declineReasonLabel}</strong>{" "}
                        {apt.decline_reason}
                      </p>
                    )}
                    {apt.proposed_alt_time && (
                      <p>
                        <strong>{COPY_VI.appointmentsFlow.proposedAltTimeLabel}</strong>{" "}
                        {formatDateTimeVi(apt.proposed_alt_time)}
                      </p>
                    )}
                  </Alert>
                )}

                {isAccepted && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-4">
                    <p className="text-xs font-semibold text-ink">
                      {COPY_VI.appointmentsFlow.shareSectionLabel}{" "}
                      <span className="font-normal text-ink-muted">
                        {apt.agreed_share
                          ? COPY_VI.appointmentsFlow.shareAgreedBadge
                          : COPY_VI.appointmentsFlow.shareNotAgreedBadge}
                      </span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busyId === apt.id}
                        onClick={() => handleShareChoice(apt.id, true)}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.agreeShareBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyId === apt.id}
                        onClick={() => handleShareChoice(apt.id, false)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.rejectShareBtn}
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  {canMessage ? (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setOpenMessagesId(isMessagesOpen ? null : apt.id)}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>
                        {isMessagesOpen
                          ? COPY_VI.appointmentsFlow.messagesToggleClose
                          : COPY_VI.appointmentsFlow.messagesToggleOpen}
                      </span>
                    </Button>
                  ) : (
                    <span />
                  )}

                  {canCancel && confirmCancelId !== apt.id && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyId === apt.id}
                      onClick={() => setConfirmCancelId(apt.id)}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      {COPY_VI.appointmentsFlow.cancelAppointmentBtn}
                    </Button>
                  )}
                </div>

                {canCancel && confirmCancelId === apt.id && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-4">
                    <p className="text-xs text-ink">{COPY_VI.appointmentsFlow.cancelConfirmPrompt}</p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busyId === apt.id}
                        onClick={() => handleConfirmCancel(apt.id)}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.cancelConfirmBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        disabled={busyId === apt.id}
                        onClick={() => setConfirmCancelId(null)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.cancelKeepBtn}
                      </Button>
                    </div>
                  </div>
                )}

                {canMessage && isMessagesOpen && (
                  <AppointmentMessagesPanel appointmentId={apt.id} />
                )}
              </Card>
            );
          })}
        </div>
      )}

      {!loading && hasMore && (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="secondary"
            disabled={loadingMore}
            onClick={() => void loadMore()}
            className="border border-strong motion-reduce:transition-none"
          >
            {loadingMore
              ? COPY_VI.appointmentsFlow.loadingMoreBtn
              : COPY_VI.appointmentsFlow.loadMoreBtn}
          </Button>
        </div>
      )}
    </div>
  );
}
