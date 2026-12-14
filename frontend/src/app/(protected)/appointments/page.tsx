"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  Edit3,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Star,
  Video,
} from "lucide-react";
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
  submitAppointmentReview,
  type UserAppointmentItem,
} from "@/lib/appointmentsApi";
import {
  PAYMENT_STATUS_LABELS_VI,
} from "@/lib/billingApi";
import { cn } from "@/lib/utils";
import { COPY_VI } from "../../../../../shared/copy/vi";

const STAR_LABELS = [
  "",
  COPY_VI.appointmentsFlow.reviewStarLabel1,
  COPY_VI.appointmentsFlow.reviewStarLabel2,
  COPY_VI.appointmentsFlow.reviewStarLabel3,
  COPY_VI.appointmentsFlow.reviewStarLabel4,
  COPY_VI.appointmentsFlow.reviewStarLabel5,
];

function getStatusLabel(status: string): string {
  switch (status) {
    case "requested":
      return COPY_VI.appointmentsFlow.statusRequested;
    case "accepted":
      return COPY_VI.appointmentsFlow.statusAccepted;
    case "in_progress":
      return COPY_VI.appointmentsFlow.statusInProgress;
    case "declined":
      return COPY_VI.appointmentsFlow.statusDeclined;
    case "completed":
      return COPY_VI.appointmentsFlow.statusCompleted;
    case "cancelled":
      return COPY_VI.appointmentsFlow.statusCancelled;
    case "expired_no_show":
      return COPY_VI.appointmentsFlow.statusExpiredNoShow;
    case "user_no_show":
      return COPY_VI.appointmentsFlow.statusUserNoShow;
    case "expert_no_show":
      return COPY_VI.appointmentsFlow.statusExpertNoShow;
    default:
      return status;
  }
}

export default function AppointmentsPage() {
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [filterTab, setFilterTab] = useState<"all" | "active" | "completed">("all");

  const [confirmCancelId, setConfirmCancelId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [shareFeedbackById, setShareFeedbackById] = useState<Record<string, string>>({});

  // Review form state per appointment
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [reviewRatingById, setReviewRatingById] = useState<Record<string, number>>({});
  const [reviewCommentById, setReviewCommentById] = useState<Record<string, string>>({});
  const [reviewAnonById, setReviewAnonById] = useState<Record<string, boolean>>({});
  const [reviewFeedbackById, setReviewFeedbackById] = useState<Record<string, string>>({});
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);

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

  const filteredAppointments = useMemo(() => {
    if (filterTab === "active") {
      return appointments.filter(
        (a) => a.status === "requested" || a.status === "accepted" || a.status === "in_progress"
      );
    }
    if (filterTab === "completed") {
      return appointments.filter((a) => a.status === "completed");
    }
    return appointments;
  }, [appointments, filterTab]);

  const activeCount = useMemo(
    () =>
      appointments.filter(
        (a) => a.status === "requested" || a.status === "accepted" || a.status === "in_progress"
      ).length,
    [appointments]
  );
  const completedCount = useMemo(
    () => appointments.filter((a) => a.status === "completed").length,
    [appointments]
  );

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
      const inlineMsg = agreed
        ? COPY_VI.appointmentsFlow.shareInlineAgreed
        : COPY_VI.appointmentsFlow.shareInlineRejected;
      setShareFeedbackById((prev) => ({ ...prev, [appointmentId]: inlineMsg }));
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

  async function handleSubmitReview(apt: UserAppointmentItem) {
    const rating = reviewRatingById[apt.id] ?? apt.my_review?.rating ?? 5;
    const comment = (reviewCommentById[apt.id] ?? apt.my_review?.comment ?? "").trim();
    const isAnonymous = reviewAnonById[apt.id] ?? apt.my_review?.is_anonymous ?? false;

    setReviewBusyId(apt.id);
    setErrorMsg(null);
    try {
      const res = await submitAppointmentReview(apt.id, {
        rating,
        comment: comment || undefined,
        is_anonymous: isAnonymous,
      });
      const msg =
        res.review.moderation_status === "flagged"
          ? COPY_VI.appointmentsFlow.reviewSuccessFlagged
          : res.updated_existing
          ? COPY_VI.appointmentsFlow.reviewSuccessUpdated
          : COPY_VI.appointmentsFlow.reviewSuccessCreated;
      setReviewFeedbackById((prev) => ({ ...prev, [apt.id]: msg }));
      setEditingReviewId(null);
      await loadAppointments();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError && err.message
          ? err.message
          : COPY_VI.appointmentsFlow.reviewSubmitError
      );
    } finally {
      setReviewBusyId(null);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-12 min-w-0">
      <header className="flex flex-col justify-between gap-4 border-b border-border pb-4 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <div className="mb-1 flex items-center gap-2 text-xs font-semibold text-accent">
            <Calendar className="h-4 w-4 shrink-0" />
            <span>{COPY_VI.appointmentsFlow.myAppointmentsEyebrow}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-ink break-words">
            {COPY_VI.appointmentsFlow.myAppointmentsTitle}
          </h1>
          <p className="mt-1 text-xs text-ink-muted">
            {COPY_VI.appointmentsFlow.myAppointmentsSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto shrink-0">
          <Link
            href="/appointments/debt/checkout"
            className="inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-muted px-3.5 py-2.5 text-xs font-semibold text-ink hover:border-primary hover:text-primary transition-colors"
          >
            <span>{COPY_VI.appointmentsFlow.walletDebtNavBtn}</span>
          </Link>
          <Link
            href="/experts"
            className="gradient-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold"
          >
            <span>{COPY_VI.appointmentsFlow.bookNewBtn}</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
        </div>
      </header>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      <UpcomingReminderBanner appointments={appointments} />

      {/* Filter Tabs: All / Active / Completed & Reviews */}
      {!loading && appointments.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setFilterTab("all")}
            className={cn(
              "min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors",
              filterTab === "all"
                ? "bg-primary text-[var(--primary-foreground)] border-primary"
                : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:text-ink"
            )}
          >
            {COPY_VI.appointmentsFlow.filterTabAll} ({appointments.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab("active")}
            className={cn(
              "min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors",
              filterTab === "active"
                ? "bg-primary text-[var(--primary-foreground)] border-primary"
                : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:text-ink"
            )}
          >
            {COPY_VI.appointmentsFlow.filterTabActive} ({activeCount})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab("completed")}
            className={cn(
              "min-h-[38px] px-3.5 py-1.5 rounded-xl text-xs font-semibold border transition-colors",
              filterTab === "completed"
                ? "bg-primary text-[var(--primary-foreground)] border-primary"
                : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:text-ink"
            )}
          >
            {COPY_VI.appointmentsFlow.filterTabCompleted} ({completedCount})
          </button>
        </div>
      )}

      {loading ? (
        <Card className="p-6">
          <LoadingSkeleton lines={4} />
        </Card>
      ) : filteredAppointments.length === 0 ? (
        <EmptyState
          title={COPY_VI.appointmentsFlow.emptyAppointmentsTitle}
          description={COPY_VI.appointmentsFlow.emptyAppointmentsDesc}
        />
      ) : (
        <div className="space-y-4">
          {filteredAppointments.map((apt) => {
            const isFreeChat = apt.session_type === "CHAT_FREE";
            const isInProgress = apt.status === "in_progress";
            const isCompleted = apt.status === "completed";
            const isCancelled = apt.status === "cancelled" || apt.status === "declined";
            const isNoShow =
              apt.status === "expired_no_show" ||
              apt.status === "user_no_show" ||
              apt.status === "expert_no_show";
            const scheduledTs = apt.scheduled_at ? Date.parse(apt.scheduled_at) : NaN;
            const isPast =
              isCompleted ||
              isNoShow ||
              (!isCancelled && !isInProgress && !Number.isNaN(scheduledTs) && scheduledTs < Date.now());
            const isPendingPayment = !isFreeChat && apt.payment_status === "PENDING_PAYMENT";
            const canCancel =
              apt.status === "requested" ||
              (apt.status === "accepted" &&
                !isPast &&
                !apt.user_checked_in_at &&
                !apt.expert_checked_in_at);
            const canOpenChat =
              apt.status === "requested" ||
              apt.status === "accepted" ||
              isInProgress ||
              isCompleted;
            const canShare =
              apt.status === "requested" ||
              apt.status === "accepted" ||
              isInProgress ||
              isCompleted;
            const shareFeedback = shareFeedbackById[apt.id];
            const reviewFeedback = reviewFeedbackById[apt.id];
            const currentRating = reviewRatingById[apt.id] ?? apt.my_review?.rating ?? 5;
            const currentComment = reviewCommentById[apt.id] ?? apt.my_review?.comment ?? "";
            const currentAnon = reviewAnonById[apt.id] ?? apt.my_review?.is_anonymous ?? false;
            const showReviewForm = isCompleted && (!apt.my_review || editingReviewId === apt.id);

            return (
              <Card
                key={apt.id}
                className={cn(
                  "space-y-4 p-5 sm:p-6 transition-opacity",
                  isCancelled
                    ? "border-rose-500/50 bg-rose-500/5"
                    : isPast
                      ? "opacity-80 hover:opacity-100"
                      : ""
                )}
              >
                {isCancelled && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs space-y-1">
                    <p className="font-extrabold text-rose-700 dark:text-rose-300">
                      {apt.cancelled_by_role === "professional"
                        ? COPY_VI.appointmentsFlow.cancelledByProBadge
                        : COPY_VI.appointmentsFlow.cancelledHeaderTitle}
                    </p>
                    {(apt.cancellation_reason || apt.decline_reason) && (
                      <p className="text-ink break-words">
                        <strong>{COPY_VI.appointmentsFlow.cancelReasonLabel}</strong>{" "}
                        {apt.cancellation_reason || apt.decline_reason}
                      </p>
                    )}
                  </div>
                )}

                {isCompleted && !apt.my_review && (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3.5 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-2">
                    <Star className="h-4 w-4 text-amber-500 fill-amber-500 shrink-0" />
                    <span>{COPY_VI.appointmentsFlow.reviewReminderBadge}</span>
                  </div>
                )}

                <div className="flex flex-col justify-between gap-2 border-b border-border pb-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 space-y-1.5">
                    <Link
                      href={`/experts/${apt.professional_id}`}
                      className={cn(
                        "text-sm font-bold transition-colors break-words",
                        isCancelled
                          ? "text-rose-700 dark:text-rose-300 hover:underline"
                          : "text-ink hover:text-primary"
                      )}
                    >
                      {apt.professional_title}
                    </Link>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold",
                          apt.session_type === "CHAT_FREE"
                            ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-700 dark:text-emerald-300"
                            : apt.format === "offline"
                              ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                              : "border-sky-500/40 bg-sky-500/15 text-sky-800 dark:text-sky-300"
                        )}
                      >
                        {apt.format === "offline" && apt.session_type !== "CHAT_FREE" ? (
                          <MapPin className="h-3 w-3 shrink-0" />
                        ) : (
                          <Video className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {apt.session_type === "CHAT_FREE"
                            ? COPY_VI.appointmentsFlow.sessionTypeFreePill
                            : apt.format === "offline"
                              ? COPY_VI.appointmentsFlow.slotBadgeOfflinePaid
                              : COPY_VI.appointmentsFlow.slotBadgeOnlinePaid}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {!isFreeChat && apt.payment_status && apt.payment_status !== "NOT_REQUIRED" && (
                      <span
                        className={cn(
                          "w-fit rounded-full border px-2.5 py-1 text-[11px] font-bold",
                          isPendingPayment
                            ? "border-amber-500/40 bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "border-primary/25 bg-primary/10 text-primary"
                        )}
                      >
                        {PAYMENT_STATUS_LABELS_VI[apt.payment_status] || apt.payment_status}
                      </span>
                    )}
                    <span
                      className={cn(
                        "w-fit rounded-full border px-3 py-1 text-xs font-semibold shrink-0",
                        isCancelled
                          ? "border-rose-500/45 bg-rose-500/15 text-rose-700 dark:text-rose-300"
                          : isInProgress
                            ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            : isCompleted
                              ? "border-primary/35 bg-[var(--sage-soft)] text-primary"
                              : "border-border bg-surface-muted text-ink"
                      )}
                    >
                      {getStatusLabel(apt.status)}
                    </span>
                  </div>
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
                    <span className="break-words">
                      <strong>{COPY_VI.appointmentsFlow.locationLabel}</strong> {apt.location_text}
                    </span>
                  </div>
                )}

                {apt.notes && (
                  <p className="rounded-xl border border-border bg-surface-muted p-3 text-xs text-ink-muted break-words">
                    <strong>{COPY_VI.appointmentsFlow.reasonLabel}</strong> {apt.notes}
                  </p>
                )}

                {(apt.summary_shareable || apt.follow_up_plan) && (
                  <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-4 text-xs">
                    <p className="font-bold text-primary">
                      {COPY_VI.appointmentsFlow.expertSummaryTitle}
                    </p>
                    {apt.summary_shareable && (
                      <p className="text-ink leading-relaxed break-words">{apt.summary_shareable}</p>
                    )}
                    {apt.follow_up_plan && (
                      <p className="text-ink-muted leading-relaxed break-words">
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

                {/* Summary Share Toggle Section (works for requested, accepted, and completed) */}
                {canShare && (
                  <div className="space-y-2.5 rounded-xl border border-border bg-surface-muted p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-semibold text-ink">
                        {COPY_VI.appointmentsFlow.shareSectionLabel}
                      </p>
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border",
                          apt.agreed_share
                            ? "bg-[var(--sage-soft)] text-primary border-primary/30"
                            : "bg-[var(--card)] text-ink-muted border-border"
                        )}
                      >
                        {apt.agreed_share && <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />}
                        <span>
                          {apt.agreed_share
                            ? COPY_VI.appointmentsFlow.shareAgreedBadge
                            : COPY_VI.appointmentsFlow.shareNotAgreedBadge}
                        </span>
                      </span>
                    </div>

                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        variant={apt.agreed_share ? "primary" : "secondary"}
                        disabled={busyId === apt.id}
                        onClick={() => handleShareChoice(apt.id, true)}
                        className={cn(
                          "motion-reduce:transition-none",
                          !apt.agreed_share && "border border-primary text-primary hover:bg-primary hover:text-white"
                        )}
                      >
                        {busyId === apt.id
                          ? COPY_VI.appointmentsFlow.shareUpdatingBtn
                          : COPY_VI.appointmentsFlow.agreeShareBtn}
                      </Button>
                      <Button
                        type="button"
                        variant={!apt.agreed_share ? "secondary" : "secondary"}
                        disabled={busyId === apt.id}
                        onClick={() => handleShareChoice(apt.id, false)}
                        className="border border-strong motion-reduce:transition-none"
                      >
                        {COPY_VI.appointmentsFlow.rejectShareBtn}
                      </Button>
                    </div>

                    {shareFeedback && (
                      <p className="text-xs text-primary font-medium flex items-start gap-1.5 pt-1">
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                        <span>{shareFeedback}</span>
                      </p>
                    )}
                  </div>
                )}

                {/* Verified Consultation Session Review & Rating Section (Completed only) */}
                {isCompleted && (
                  <div className="space-y-3 rounded-2xl border border-primary/25 bg-[var(--surface-secondary)]/70 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Star className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                        <span className="text-xs font-bold text-ink">
                          {COPY_VI.appointmentsFlow.reviewSectionTitle}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                        <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                        <span>{COPY_VI.appointmentsFlow.reviewAntiSpamHint}</span>
                      </span>
                    </div>

                    {reviewFeedback && (
                      <Alert variant="info" className="text-xs">
                        {reviewFeedback}
                      </Alert>
                    )}

                    {apt.my_review && !showReviewForm ? (
                      <div className="space-y-2 rounded-xl bg-[var(--card)] border border-border p-3.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <Star
                                key={star}
                                className={cn(
                                  "w-4 h-4",
                                  star <= (apt.my_review?.rating || 0)
                                    ? "text-amber-500 fill-amber-500"
                                    : "text-ink-muted/30"
                                )}
                              />
                            ))}
                            <span className="ml-1.5 text-xs font-bold text-ink">
                              {apt.my_review.rating}/5 • {STAR_LABELS[apt.my_review.rating] || ""}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              setReviewRatingById((prev) => ({
                                ...prev,
                                [apt.id]: apt.my_review?.rating || 5,
                              }));
                              setReviewCommentById((prev) => ({
                                ...prev,
                                [apt.id]: apt.my_review?.comment || "",
                              }));
                              setReviewAnonById((prev) => ({
                                ...prev,
                                [apt.id]: Boolean(apt.my_review?.is_anonymous),
                              }));
                              setEditingReviewId(apt.id);
                            }}
                            className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            <span>{COPY_VI.appointmentsFlow.reviewEditBtn}</span>
                          </button>
                        </div>
                        {apt.my_review.comment && (
                          <p className="text-xs text-ink/90 leading-relaxed break-words">
                            &ldquo;{apt.my_review.comment}&rdquo;
                          </p>
                        )}
                        <p className="text-[11px] text-ink-muted">
                          {apt.my_review.is_anonymous
                            ? COPY_VI.appointmentsFlow.reviewAnonDisplay
                            : COPY_VI.appointmentsFlow.reviewPublicDisplay}{" "}
                          •{" "}
                          {apt.my_review.moderation_status === "flagged"
                            ? COPY_VI.appointmentsFlow.reviewStatusFlagged
                            : COPY_VI.appointmentsFlow.reviewStatusPublished}
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <button
                              key={star}
                              type="button"
                              aria-label={`${COPY_VI.appointmentsFlow.reviewSelectStarAriaPrefix} ${star}`}
                              onClick={() =>
                                setReviewRatingById((prev) => ({ ...prev, [apt.id]: star }))
                              }
                              className="p-1 rounded-lg hover:bg-[var(--card)] transition-colors"
                            >
                              <Star
                                className={cn(
                                  "w-6 h-6 transition-transform",
                                  star <= currentRating
                                    ? "text-amber-500 fill-amber-500 scale-105"
                                    : "text-ink-muted/35"
                                )}
                              />
                            </button>
                          ))}
                          <span className="ml-2 text-xs font-semibold text-ink">
                            {currentRating}/5 — {STAR_LABELS[currentRating]}
                          </span>
                        </div>

                        <textarea
                          rows={2}
                          maxLength={1000}
                          value={currentComment}
                          onChange={(e) =>
                            setReviewCommentById((prev) => ({
                              ...prev,
                              [apt.id]: e.target.value,
                            }))
                          }
                          placeholder={COPY_VI.appointmentsFlow.reviewCommentPlaceholder}
                          className="w-full rounded-xl border border-border bg-[var(--card)] px-3 py-2 text-xs text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary"
                        />

                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                          <label className="inline-flex items-center gap-2 text-xs text-ink-muted cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={currentAnon}
                              onChange={(e) =>
                                setReviewAnonById((prev) => ({
                                  ...prev,
                                  [apt.id]: e.target.checked,
                                }))
                              }
                              className="h-4 w-4 rounded accent-[var(--primary)]"
                            />
                            <span>{COPY_VI.appointmentsFlow.reviewAnonToggle}</span>
                          </label>

                          <div className="flex items-center gap-2">
                            {editingReviewId === apt.id && (
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setEditingReviewId(null)}
                                className="min-h-[38px]"
                              >
                                {COPY_VI.appointmentsFlow.reviewCancelEditBtn}
                              </Button>
                            )}
                            <Button
                              type="button"
                              variant="primary"
                              disabled={reviewBusyId === apt.id}
                              onClick={() => void handleSubmitReview(apt)}
                              className="min-h-[38px]"
                            >
                              {reviewBusyId === apt.id
                                ? COPY_VI.appointmentsFlow.reviewSubmittingBtn
                                : apt.my_review
                                ? COPY_VI.appointmentsFlow.reviewUpdateBtn
                                : COPY_VI.appointmentsFlow.reviewSubmitBtn}
                            </Button>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border/60">
                  <div className="flex flex-wrap items-center gap-2">
                    {/* Paid Session Primary Action: Pay Escrow OR Enter Session & Timer */}
                    {!isFreeChat && isPendingPayment && apt.status !== "cancelled" && apt.status !== "declined" && (
                      <Link
                        href={`/appointments/${apt.id}/checkout`}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:opacity-95 transition-opacity"
                      >
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>{COPY_VI.appointmentsFlow.payEscrowFullCta}</span>
                      </Link>
                    )}

                    {!isFreeChat && !isPendingPayment && (apt.status === "accepted" || isInProgress) && (
                      <Link
                        href={`/appointments/${apt.id}/checkout`}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-bold text-white hover:opacity-95 transition-opacity"
                      >
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>
                          {isInProgress
                            ? COPY_VI.appointmentsFlow.enterLiveSessionCta
                            : COPY_VI.appointmentsFlow.enterSessionTimerCta}
                        </span>
                      </Link>
                    )}

                    {/* Unified Full Realtime 1-1 Consultation Chat Room */}
                    {canOpenChat && (
                      <Link
                        href={`/consultation-chat?room=${encodeURIComponent(apt.id)}`}
                        className={cn(
                          "min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition-colors",
                          isFreeChat && !isCompleted
                            ? "bg-primary text-white hover:opacity-95"
                            : "border border-strong bg-surface text-ink hover:border-primary hover:text-primary"
                        )}
                      >
                        <MessageSquare className="h-4 w-4 shrink-0" />
                        <span>
                          {isCompleted
                            ? COPY_VI.appointmentsFlow.viewChatHistoryCta
                            : COPY_VI.appointmentsFlow.openChatRoomCta}
                        </span>
                      </Link>
                    )}

                    {!isFreeChat && isCompleted && (
                      <Link
                        href={`/appointments/${apt.id}/checkout`}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-border bg-surface-muted px-3.5 py-2 text-xs font-semibold text-ink hover:border-primary hover:text-primary transition-colors"
                      >
                        <span>{COPY_VI.appointmentsFlow.escrowInvoiceDetailCta}</span>
                      </Link>
                    )}
                  </div>

                  {canCancel && confirmCancelId !== apt.id && (
                    <Button
                      type="button"
                      variant="secondary"
                      disabled={busyId === apt.id}
                      onClick={() => setConfirmCancelId(apt.id)}
                      className="min-h-[44px] border border-strong motion-reduce:transition-none"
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
