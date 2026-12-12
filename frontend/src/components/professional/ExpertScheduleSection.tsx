"use client";

import React, { useState } from "react";
import Link from "next/link";
import { CheckCircle2, FileText, MapPin, MessageSquare, Video } from "lucide-react";
import {
  checkInAppointment,
  getSessionTypeLabelVi,
  PAYMENT_STATUS_LABELS_VI,
} from "@/lib/billingApi";
import { AppointmentMessagesPanel } from "@/components/appointments/AppointmentMessagesPanel";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import {
  acceptProfessionalAppointment,
  cancelProfessionalAppointment,
  completeProfessionalAppointment,
  declineProfessionalAppointment,
  formatDateTimeVi,
  formatVnd,
  getAppointmentNotes,
  MAX_DECLINE_REASON_LENGTH,
  MAX_NOTES_FOLLOWUP_LENGTH,
  MAX_NOTES_PRIVATE_LENGTH,
  MAX_NOTES_SHAREABLE_LENGTH,
  upsertAppointmentNotes,
  type ProAppointmentItem,
} from "@/lib/appointmentsApi";
import { COPY_VI } from "../../../../shared/copy/vi";

interface ExpertScheduleSectionProps {
  appointments: ProAppointmentItem[];
  hasMore: boolean;
  isLoading: boolean;
  loadingMore: boolean;
  onLoadMore: () => Promise<void>;
  onAppointmentUpdated: (updated: ProAppointmentItem) => void;
}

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

export function ExpertScheduleSection({
  appointments,
  hasMore,
  isLoading,
  loadingMore,
  onLoadMore,
  onAppointmentUpdated,
}: ExpertScheduleSectionProps) {
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Accept form state
  const [acceptOpenId, setAcceptOpenId] = useState<string | null>(null);
  const [acceptLocation, setAcceptLocation] = useState("");
  const [acceptPrice, setAcceptPrice] = useState("");

  // Decline form state
  const [declineOpenId, setDeclineOpenId] = useState<string | null>(null);
  const [declineReason, setDeclineReason] = useState("");
  const [declineAltTime, setDeclineAltTime] = useState("");

  // Cancel confirmation state
  const [cancelConfirmId, setCancelConfirmId] = useState<string | null>(null);

  // Notes panel state
  const [notesOpenId, setNotesOpenId] = useState<string | null>(null);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesSaving, setNotesSaving] = useState(false);
  const [summaryShareable, setSummaryShareable] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [followUpPlan, setFollowUpPlan] = useState("");

  // Messages panel state
  const [messagesOpenId, setMessagesOpenId] = useState<string | null>(null);

  function openAcceptForm(apt: ProAppointmentItem) {
    setActionError(null);
    setActionNotice(null);
    setDeclineOpenId(null);
    setCancelConfirmId(null);
    setAcceptOpenId(apt.id);
    setAcceptLocation(apt.location_text || "");
    setAcceptPrice(apt.price_total || "");
  }

  function openDeclineForm(apt: ProAppointmentItem) {
    setActionError(null);
    setActionNotice(null);
    setAcceptOpenId(null);
    setCancelConfirmId(null);
    setDeclineOpenId(apt.id);
    setDeclineReason("");
    setDeclineAltTime("");
  }

  async function handleSubmitAccept(apt: ProAppointmentItem) {
    setActionError(null);
    setActionNotice(null);

    const locClean = acceptLocation.trim();
    if (apt.format === "offline" && !locClean) {
      setActionError(COPY_VI.appointmentsFlow.errorOfflineLocationRequired);
      return;
    }

    setBusyId(apt.id);
    try {
      const updated = await acceptProfessionalAppointment(apt.id, {
        location_text: locClean || undefined,
        price_total: acceptPrice.trim() || undefined,
      });
      onAppointmentUpdated(updated);
      setAcceptOpenId(null);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setActionError(err.message);
      } else {
        setActionError(COPY_VI.appointmentsFlow.actionErrorGeneric);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSubmitDecline(apt: ProAppointmentItem) {
    setActionError(null);
    setActionNotice(null);

    const reasonClean = declineReason.trim();
    const altTimeClean = declineAltTime.trim();
    if (!reasonClean && !altTimeClean) {
      setActionError(COPY_VI.appointmentsFlow.errorDeclineRequired);
      return;
    }
    if (reasonClean.length > MAX_DECLINE_REASON_LENGTH) {
      setActionError(COPY_VI.appointmentsFlow.errorDeclineReasonTooLong);
      return;
    }

    setBusyId(apt.id);
    try {
      const updated = await declineProfessionalAppointment(apt.id, {
        reason: reasonClean || undefined,
        proposed_alt_time: altTimeClean ? new Date(altTimeClean).toISOString() : undefined,
      });
      onAppointmentUpdated(updated);
      setDeclineOpenId(null);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setActionError(err.message);
      } else {
        setActionError(COPY_VI.appointmentsFlow.actionErrorGeneric);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleComplete(apt: ProAppointmentItem) {
    setActionError(null);
    setActionNotice(null);
    setBusyId(apt.id);
    try {
      const updated = await completeProfessionalAppointment(apt.id);
      onAppointmentUpdated(updated);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setActionError(err.message);
      } else {
        setActionError(COPY_VI.appointmentsFlow.actionErrorGeneric);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleConfirmCancel(apt: ProAppointmentItem) {
    setActionError(null);
    setActionNotice(null);
    setBusyId(apt.id);
    try {
      const updated = await cancelProfessionalAppointment(apt.id);
      onAppointmentUpdated(updated);
      setCancelConfirmId(null);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setActionError(err.message);
      } else {
        setActionError(COPY_VI.appointmentsFlow.actionErrorGeneric);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleToggleNotes(aptId: string) {
    setActionError(null);
    setActionNotice(null);
    if (notesOpenId === aptId) {
      setNotesOpenId(null);
      return;
    }
    setNotesOpenId(aptId);
    setSummaryShareable("");
    setPrivateNotes("");
    setFollowUpPlan("");
    setNotesLoading(true);
    try {
      const existing = await getAppointmentNotes(aptId);
      if (existing) {
        setSummaryShareable(existing.summary_shareable || "");
        setPrivateNotes(existing.private_notes || "");
        setFollowUpPlan(existing.follow_up_plan || "");
      }
    } catch {
      setActionError(COPY_VI.appointmentsFlow.notesLoadError);
    } finally {
      setNotesLoading(false);
    }
  }

  async function handleSaveNotes(aptId: string) {
    setActionError(null);
    setActionNotice(null);
    setNotesSaving(true);
    try {
      await upsertAppointmentNotes(aptId, {
        summary_shareable: summaryShareable,
        private_notes: privateNotes,
        follow_up_plan: followUpPlan,
      });
      setActionNotice(COPY_VI.appointmentsFlow.notesSaved);
    } catch (err) {
      if (err instanceof ApiError && err.message) {
        setActionError(err.message);
      } else {
        setActionError(COPY_VI.appointmentsFlow.notesSaveError);
      }
    } finally {
      setNotesSaving(false);
    }
  }

  const displayedAppointments = appointments;
  const showLoadMore = !isLoading && hasMore;

  return (
    <Card className="space-y-4 p-5">
      <h2 className="text-lg font-semibold text-ink">{COPY_VI.appointmentsFlow.expertScheduleTitle}</h2>

      {actionError && <Alert variant="warning">{actionError}</Alert>}
      {actionNotice && <Alert variant="info">{actionNotice}</Alert>}

      {isLoading ? (
        <LoadingSkeleton lines={3} />
      ) : displayedAppointments.length === 0 ? (
        <EmptyState
          title={COPY_VI.appointmentsFlow.expertScheduleEmptyTitle}
          description={COPY_VI.appointmentsFlow.expertScheduleEmptyDesc}
        />
      ) : (
        <ul className="space-y-3">
          {displayedAppointments.map((apt) => {
            const isRequested = apt.status === "requested";
            const isAccepted = apt.status === "accepted";
            const canCancel = isRequested || isAccepted;
            const canMessage = isRequested || isAccepted;
            const isFreeChat = apt.session_type === "CHAT_FREE";

            return (
              <li
                key={apt.id}
                className="space-y-3 rounded-xl border border-strong bg-surface p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-ink">
                      {formatDateTimeVi(apt.scheduled_at || apt.scheduled_time)}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {apt.format === "offline"
                        ? COPY_VI.appointmentsFlow.formatOffline
                        : COPY_VI.appointmentsFlow.formatOnline}{" "}
                      • {isFreeChat ? COPY_VI.appointmentsFlow.slotBadgeFree : formatVnd(apt.price_total)}
                    </p>
                    {apt.location_text && (
                      <p className="text-xs text-ink-muted">
                        {COPY_VI.appointmentsFlow.locationLabel} {apt.location_text}
                      </p>
                    )}
                    {apt.notes && (
                      <p className="text-xs text-ink-muted">
                        {COPY_VI.appointmentsFlow.reasonLabel} {apt.notes}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-extrabold ${
                        apt.format === "offline"
                          ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                          : "border-sky-500/40 bg-sky-500/15 text-sky-800 dark:text-sky-300"
                      }`}
                    >
                      {apt.format === "offline" ? (
                        <MapPin className="h-3 w-3 shrink-0" />
                      ) : (
                        <Video className="h-3 w-3 shrink-0" />
                      )}
                      <span>
                        {apt.format === "offline"
                          ? COPY_VI.appointmentsFlow.formatBadgeOffline
                          : COPY_VI.appointmentsFlow.formatBadgeOnline}
                      </span>
                    </span>
                    <span
                      className={`rounded-full border px-2.5 py-1 text-[11px] font-bold ${
                        isFreeChat
                          ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                          : "border-amber-500/35 bg-amber-500/12 text-amber-700 dark:text-amber-300"
                      }`}
                    >
                      {isFreeChat
                        ? COPY_VI.appointmentsFlow.sessionTypeFreePill
                        : getSessionTypeLabelVi(apt.session_type, apt.format)}
                    </span>
                    {apt.payment_status && (
                      <span className="rounded-full border border-primary/30 bg-primary/10 px-2.5 py-1 text-[11px] font-bold text-primary">
                        {PAYMENT_STATUS_LABELS_VI[apt.payment_status] || apt.payment_status}
                      </span>
                    )}
                    <span className="rounded-full border border-border bg-surface-muted px-3 py-1 text-xs font-semibold text-ink">
                      {getStatusLabel(apt.status)}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  {isAccepted && (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busyId === apt.id || Boolean(apt.expert_checked_in_at)}
                        onClick={async () => {
                          setBusyId(apt.id);
                          setActionError(null);
                          setActionNotice(null);
                          try {
                            const updated = await checkInAppointment(apt.id);
                            setActionNotice(
                              updated.both_checked_in
                                ? "Cả hai đã xác nhận tham gia! Khoản tiền Escrow đã được giải ngân vào ví của bạn."
                                : "Đã ghi nhận bạn tham gia! Đang chờ khách hàng bấm 'Tôi đã tham gia'."
                            );
                            onAppointmentUpdated({
                              ...apt,
                              expert_checked_in_at: updated.expert_checked_in_at,
                              user_checked_in_at: updated.user_checked_in_at,
                              payment_status: updated.payment_status,
                            });
                          } catch (err) {
                            setActionError(
                              err instanceof ApiError
                                ? err.message
                                : "Chưa thể xác nhận tham gia lúc này."
                            );
                          } finally {
                            setBusyId(null);
                          }
                        }}
                        className="motion-reduce:transition-none"
                      >
                        <CheckCircle2 className="w-4 h-4 mr-1.5" />
                        {apt.expert_checked_in_at ? "Đã xác nhận tham gia ✓" : "Tôi đã tham gia"}
                      </Button>
                      <Link
                        href={`/appointments/${apt.id}/checkout`}
                        className="inline-flex items-center rounded-xl border border-border bg-surface-muted px-3 py-2 text-xs font-semibold text-ink hover:border-primary"
                      >
                        Chi tiết Escrow →
                      </Link>
                    </>
                  )}
                  {isRequested && (
                    <>
                      <Button
                        type="button"
                        variant="primary"
                        data-testid={`open-accept-${apt.id}`}
                        disabled={busyId === apt.id}
                        onClick={() => openAcceptForm(apt)}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.acceptBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        data-testid={`open-decline-${apt.id}`}
                        disabled={busyId === apt.id}
                        onClick={() => openDeclineForm(apt)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.declineBtn}
                      </Button>
                    </>
                  )}

                  {isAccepted && (
                    <Button
                      type="button"
                      variant="primary"
                      disabled={busyId === apt.id}
                      onClick={() => handleComplete(apt)}
                      className="motion-reduce:transition-none"
                    >
                      {COPY_VI.appointmentsFlow.completeBtn}
                    </Button>
                  )}

                  {canCancel && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyId === apt.id}
                      onClick={() => setCancelConfirmId(apt.id)}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      {COPY_VI.appointmentsFlow.cancelAppointmentBtn}
                    </Button>
                  )}

                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => handleToggleNotes(apt.id)}
                    className="border border-strong motion-reduce:transition-none"
                  >
                    <FileText className="h-4 w-4" />
                    <span>
                      {notesOpenId === apt.id
                        ? COPY_VI.appointmentsFlow.notesCloseBtn
                        : COPY_VI.appointmentsFlow.notesBtn}
                    </span>
                  </Button>

                  {canMessage && (
                    <Button
                      type="button"
                      variant="secondary"
                      onClick={() => setMessagesOpenId(messagesOpenId === apt.id ? null : apt.id)}
                      className="border border-strong motion-reduce:transition-none"
                    >
                      <MessageSquare className="h-4 w-4" />
                      <span>
                        {messagesOpenId === apt.id
                          ? COPY_VI.appointmentsFlow.messagesToggleClose
                          : COPY_VI.appointmentsFlow.messagesToggleOpen}
                      </span>
                    </Button>
                  )}
                </div>

                {acceptOpenId === apt.id && isRequested && (
                  <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
                    <div className="space-y-1">
                      <label
                        htmlFor={`accept-location-${apt.id}`}
                        className="block text-xs font-semibold text-ink"
                      >
                        {COPY_VI.appointmentsFlow.acceptLocationLabel}
                      </label>
                      <input
                        id={`accept-location-${apt.id}`}
                        type="text"
                        maxLength={255}
                        value={acceptLocation}
                        onChange={(e) => setAcceptLocation(e.target.value)}
                        placeholder={COPY_VI.appointmentsFlow.acceptLocationPlaceholder}
                        className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`accept-price-${apt.id}`}
                        className="block text-xs font-semibold text-ink"
                      >
                        {COPY_VI.appointmentsFlow.acceptPriceLabel}
                      </label>
                      <input
                        id={`accept-price-${apt.id}`}
                        type="text"
                        maxLength={50}
                        value={acceptPrice}
                        onChange={(e) => setAcceptPrice(e.target.value)}
                        placeholder={COPY_VI.appointmentsFlow.acceptPricePlaceholder}
                        className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        data-testid={`submit-accept-${apt.id}`}
                        disabled={busyId === apt.id}
                        onClick={() => handleSubmitAccept(apt)}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.acceptSubmitBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setAcceptOpenId(null)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.bookingCancelBtn}
                      </Button>
                    </div>
                  </div>
                )}

                {declineOpenId === apt.id && isRequested && (
                  <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
                    <div className="space-y-1">
                      <label
                        htmlFor={`decline-reason-${apt.id}`}
                        className="block text-xs font-semibold text-ink"
                      >
                        {COPY_VI.appointmentsFlow.declineReasonFieldLabel}
                      </label>
                      <textarea
                        id={`decline-reason-${apt.id}`}
                        rows={2}
                        maxLength={MAX_DECLINE_REASON_LENGTH}
                        value={declineReason}
                        onChange={(e) => setDeclineReason(e.target.value)}
                        placeholder={COPY_VI.appointmentsFlow.declineReasonFieldPlaceholder}
                        className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="space-y-1">
                      <label
                        htmlFor={`decline-alt-${apt.id}`}
                        className="block text-xs font-semibold text-ink"
                      >
                        {COPY_VI.appointmentsFlow.declineAltTimeLabel}
                      </label>
                      <input
                        id={`decline-alt-${apt.id}`}
                        type="datetime-local"
                        value={declineAltTime}
                        onChange={(e) => setDeclineAltTime(e.target.value)}
                        className="w-full rounded-xl border border-strong bg-surface px-3 py-2 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
                      />
                    </div>

                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        data-testid={`submit-decline-${apt.id}`}
                        disabled={busyId === apt.id}
                        onClick={() => handleSubmitDecline(apt)}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.declineSubmitBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setDeclineOpenId(null)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.bookingCancelBtn}
                      </Button>
                    </div>
                  </div>
                )}

                {cancelConfirmId === apt.id && canCancel && (
                  <div className="space-y-2 rounded-xl border border-border bg-surface-muted p-4">
                    <p className="text-xs text-ink">{COPY_VI.appointmentsFlow.cancelConfirmPrompt}</p>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="primary"
                        disabled={busyId === apt.id}
                        onClick={() => handleConfirmCancel(apt)}
                        className="motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.cancelConfirmBtn}
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        onClick={() => setCancelConfirmId(null)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.cancelKeepBtn}
                      </Button>
                    </div>
                  </div>
                )}

                {notesOpenId === apt.id && (
                  <div className="space-y-3 rounded-xl border border-border bg-surface-muted p-4">
                    {notesLoading ? (
                      <LoadingSkeleton lines={3} />
                    ) : (
                      <>
                        <div className="space-y-1">
                          <label
                            htmlFor={`notes-shareable-${apt.id}`}
                            className="block text-xs font-semibold text-ink"
                          >
                            {COPY_VI.appointmentsFlow.notesShareableLabel}
                          </label>
                          <textarea
                            id={`notes-shareable-${apt.id}`}
                            rows={2}
                            maxLength={MAX_NOTES_SHAREABLE_LENGTH}
                            value={summaryShareable}
                            onChange={(e) => setSummaryShareable(e.target.value)}
                            className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`notes-private-${apt.id}`}
                            className="block text-xs font-semibold text-ink"
                          >
                            {COPY_VI.appointmentsFlow.notesPrivateLabel}
                          </label>
                          <textarea
                            id={`notes-private-${apt.id}`}
                            rows={3}
                            maxLength={MAX_NOTES_PRIVATE_LENGTH}
                            value={privateNotes}
                            onChange={(e) => setPrivateNotes(e.target.value)}
                            className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="space-y-1">
                          <label
                            htmlFor={`notes-followup-${apt.id}`}
                            className="block text-xs font-semibold text-ink"
                          >
                            {COPY_VI.appointmentsFlow.notesFollowUpLabel}
                          </label>
                          <textarea
                            id={`notes-followup-${apt.id}`}
                            rows={2}
                            maxLength={MAX_NOTES_FOLLOWUP_LENGTH}
                            value={followUpPlan}
                            onChange={(e) => setFollowUpPlan(e.target.value)}
                            className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <Button
                          type="button"
                          variant="primary"
                          disabled={notesSaving}
                          onClick={() => handleSaveNotes(apt.id)}
                          className="motion-reduce:transition-none"
                        >
                          {notesSaving
                            ? COPY_VI.appointmentsFlow.notesSavingBtn
                            : COPY_VI.appointmentsFlow.notesSaveBtn}
                        </Button>
                      </>
                    )}
                  </div>
                )}

                {canMessage && messagesOpenId === apt.id && (
                  <AppointmentMessagesPanel appointmentId={apt.id} />
                )}
              </li>
            );
          })}
        </ul>
      )}

      {showLoadMore && (
        <div className="flex justify-center pt-2">
          <Button
            type="button"
            variant="secondary"
            data-testid="schedule-load-more"
            disabled={loadingMore}
            onClick={onLoadMore}
            className="border border-strong motion-reduce:transition-none"
          >
            {loadingMore
              ? COPY_VI.appointmentsFlow.loadingMoreBtn
              : COPY_VI.appointmentsFlow.loadMoreBtn}
          </Button>
        </div>
      )}
    </Card>
  );
}
