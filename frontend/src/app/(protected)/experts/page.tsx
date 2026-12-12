"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Calendar, Clock, MapPin, ShieldCheck, Star, UserCheck, Video, X } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import { usePaginatedList } from "@/lib/usePaginatedList";
import {
  areSlotsConsecutive,
  bookAppointment,
  computeBookingSummary,
  formatDateTimeVi,
  formatVnd,
  LIST_PAGE_SIZE,
  listExperts,
  MAX_CONSECUTIVE_SLOTS,
  type AppointmentFormat,
  type ExpertDirectoryItem,
} from "@/lib/appointmentsApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function ExpertsPage() {
  const router = useRouter();
  const [topic, setTopic] = useState("");
  const [formatFilter, setFormatFilter] = useState<string>("");
  const [sort, setSort] = useState<"fit" | "price" | "rating">("fit");
  const [appliedFilters, setAppliedFilters] = useState<{
    topic: string;
    format: string;
    sort: "fit" | "price" | "rating";
  }>({ topic: "", format: "", sort: "fit" });

  const fetchExpertsPage = useCallback(
    async (limit: number, offset: number) =>
      listExperts({
        topic: appliedFilters.topic,
        format: appliedFilters.format,
        sort: appliedFilters.sort,
        limit,
        offset,
      }),
    [appliedFilters]
  );

  const getExpertKey = useCallback((item: ExpertDirectoryItem) => item.id, []);
  const mapExpertError = useCallback(() => COPY_VI.appointmentsFlow.loadExpertsError, []);

  const {
    items: experts,
    isLoading: loading,
    isLoadingMore: loadingMore,
    hasMore,
    error: loadError,
    loadInitial,
    loadMore,
  } = usePaginatedList<ExpertDirectoryItem>({
    limit: LIST_PAGE_SIZE,
    fetchPage: fetchExpertsPage,
    getKey: getExpertKey,
    mapError: mapExpertError,
  });

  const [selectedExpert, setSelectedExpert] = useState<ExpertDirectoryItem | null>(null);
  const [bookingFormat, setBookingFormat] = useState<AppointmentFormat>("online");
  const [slotFilter, setSlotFilter] = useState<"all" | "free" | "paid">("all");
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [defaultReason, setDefaultReason] = useState("");
  const [reasonTopic, setReasonTopic] = useState("");
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const initialTopic = (params.get("topic") || "").trim();
    const initialReason = (params.get("reason") || "").trim();
    if (initialTopic) {
      setTopic(initialTopic);
      setAppliedFilters((prev) => ({ ...prev, topic: initialTopic }));
    }
    if (initialReason) {
      setDefaultReason(initialReason);
      setReasonTopic(initialReason);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  function handleFilterSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setAppliedFilters({ topic, format: formatFilter, sort });
  }

  function handleOpenBooking(expert: ExpertDirectoryItem) {
    setSelectedExpert(expert);
    setBookingFormat(expert.formats.includes("online") ? "online" : "offline");
    setSlotFilter("all");
    setSelectedSlotIds([]);
    setReasonTopic(defaultReason);
    setBookingError(null);
    setBookingSuccess(false);
  }

  function handleToggleSlot(slotId: string) {
    setBookingError(null);
    if (selectedSlotIds.includes(slotId)) {
      setSelectedSlotIds((prev) => prev.filter((id) => id !== slotId));
      return;
    }
    if (selectedSlotIds.length >= MAX_CONSECUTIVE_SLOTS) {
      setBookingError(COPY_VI.appointmentsFlow.errorMaxSlots);
      return;
    }
    if (selectedExpert && selectedSlotIds.length > 0) {
      const targetSlot = selectedExpert.open_slots.find((s) => s.id === slotId);
      const firstSelected = selectedExpert.open_slots.find((s) => s.id === selectedSlotIds[0]);
      if (targetSlot && firstSelected) {
        const targetIsFree = targetSlot.session_type === "CHAT_FREE";
        const firstIsFree = firstSelected.session_type === "CHAT_FREE";
        if (targetIsFree !== firstIsFree) {
          setBookingError(COPY_VI.appointmentsFlow.slotMixError);
          return;
        }
      }
    }
    const targetSlot = selectedExpert?.open_slots.find((s) => s.id === slotId);
    if (targetSlot?.session_type === "CHAT_FREE" && bookingFormat === "offline") {
      setBookingFormat("online");
    }
    setSelectedSlotIds((prev) => [...prev, slotId]);
  }

  const selectedSlots = useMemo(() => {
    if (!selectedExpert) return [];
    const byId = new Map(selectedExpert.open_slots.map((s) => [s.id, s]));
    return selectedSlotIds
      .map((id) => byId.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));
  }, [selectedExpert, selectedSlotIds]);

  const modalFreeSlotsCount = useMemo(
    () =>
      selectedExpert
        ? selectedExpert.open_slots.filter((s) => s.session_type === "CHAT_FREE").length
        : 0,
    [selectedExpert]
  );

  const modalPaidSlotsCount = useMemo(
    () =>
      selectedExpert
        ? selectedExpert.open_slots.filter((s) => s.session_type !== "CHAT_FREE").length
        : 0,
    [selectedExpert]
  );

  const filteredModalSlots = useMemo(() => {
    if (!selectedExpert) return [];
    if (slotFilter === "free") {
      return selectedExpert.open_slots.filter((s) => s.session_type === "CHAT_FREE");
    }
    if (slotFilter === "paid") {
      return selectedExpert.open_slots.filter((s) => s.session_type !== "CHAT_FREE");
    }
    return selectedExpert.open_slots;
  }, [selectedExpert, slotFilter]);

  const bookingSummary = useMemo(() => {
    if (!selectedExpert) return null;
    return computeBookingSummary(selectedSlots, selectedExpert.hourly_rate_vnd);
  }, [selectedExpert, selectedSlots]);

  async function handleSubmitBooking(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBookingError(null);

    if (selectedSlots.length === 0) {
      setBookingError(COPY_VI.appointmentsFlow.errorNoSlotSelected);
      return;
    }
    if (selectedSlots.length > MAX_CONSECUTIVE_SLOTS) {
      setBookingError(COPY_VI.appointmentsFlow.errorMaxSlots);
      return;
    }
    if (!areSlotsConsecutive(selectedSlots)) {
      setBookingError(COPY_VI.appointmentsFlow.errorNonConsecutive);
      return;
    }

    setSubmitting(true);
    try {
      const created = await bookAppointment({
        slot_ids: selectedSlots.map((s) => s.id),
        format: bookingFormat,
        reason_topic: reasonTopic.trim() || undefined,
      });
      setBookingSuccess(true);
      if (created?.payment_status === "PENDING_PAYMENT") {
        router.push(`/appointments/${created.id}/checkout`);
      } else {
        router.push("/appointments");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setBookingError(COPY_VI.appointmentsFlow.errorSlotConflict);
        } else if (err.status === 422) {
          setBookingError(COPY_VI.appointmentsFlow.errorBookingValidation);
        } else {
          setBookingError(err.message || COPY_VI.appointmentsFlow.errorBookingGeneric);
        }
      } else {
        setBookingError(COPY_VI.appointmentsFlow.errorBookingGeneric);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-12">
      <header className="border-b border-strong pb-5 space-y-1">
        <div className="flex items-center gap-2 text-xs font-semibold text-ink">
          <UserCheck className="h-4 w-4 text-primary" />
          <span>{COPY_VI.appointmentsFlow.searchPageEyebrow}</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
          {COPY_VI.appointmentsFlow.searchPageTitle}
        </h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          {COPY_VI.appointmentsFlow.searchPageSubtitle}
        </p>
      </header>

      <Card className="p-5">
        <form
          onSubmit={handleFilterSubmit}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
        >
          <div className="space-y-2">
            <label htmlFor="expert-filter-topic" className="block text-sm font-semibold text-ink">
              {COPY_VI.appointmentsFlow.filterTopicLabel}
            </label>
            <input
              id="expert-filter-topic"
              type="text"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              placeholder={COPY_VI.appointmentsFlow.filterTopicPlaceholder}
              className="w-full h-11 min-h-[44px] rounded-xl border border-strong bg-surface px-3.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
            />
          </div>

          <div className="space-y-2">
            <label htmlFor="expert-filter-format" className="block text-sm font-semibold text-ink">
              {COPY_VI.appointmentsFlow.filterFormatLabel}
            </label>
            <select
              id="expert-filter-format"
              value={formatFilter}
              onChange={(e) => setFormatFilter(e.target.value)}
              className="w-full h-11 min-h-[44px] rounded-xl border border-strong bg-surface px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="">{COPY_VI.appointmentsFlow.filterFormatAll}</option>
              <option value="online">{COPY_VI.appointmentsFlow.filterFormatOnline}</option>
              <option value="offline">{COPY_VI.appointmentsFlow.filterFormatOffline}</option>
            </select>
          </div>

          <div className="space-y-2">
            <label htmlFor="expert-filter-sort" className="block text-sm font-semibold text-ink">
              {COPY_VI.appointmentsFlow.filterSortLabel}
            </label>
            <select
              id="expert-filter-sort"
              value={sort}
              onChange={(e) => {
                const v = e.target.value;
                setSort(v === "price" ? "price" : v === "rating" ? "rating" : "fit");
              }}
              className="w-full h-11 min-h-[44px] rounded-xl border border-strong bg-surface px-3.5 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-primary"
            >
              <option value="fit">{COPY_VI.appointmentsFlow.filterSortFit}</option>
              <option value="rating">{COPY_VI.appointmentsFlow.filterSortRating}</option>
              <option value="price">{COPY_VI.appointmentsFlow.filterSortPrice}</option>
            </select>
          </div>

          <Button
            type="submit"
            variant="primary"
            className="h-11 min-h-[44px] w-full text-sm font-semibold motion-reduce:transition-none"
          >
            {COPY_VI.appointmentsFlow.searchBtn}
          </Button>
        </form>
      </Card>

      {loadError && <Alert variant="warning">{loadError}</Alert>}

      {loading ? (
        <Card className="p-6">
          <LoadingSkeleton lines={4} />
        </Card>
      ) : experts.length === 0 ? (
        <EmptyState
          title={COPY_VI.appointmentsFlow.emptyExpertsTitle}
          description={COPY_VI.appointmentsFlow.emptyExpertsDesc}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {experts.map((expert) => {
            const nameToShow = expert.display_name || expert.title;
            const initial = (nameToShow || "C").trim().charAt(0).toUpperCase();
            return (
            <Card key={expert.id} className="flex flex-col justify-between space-y-4 p-5">
              <div className="space-y-3">
                <div className="flex items-start gap-3">
                  <Link
                    href={`/experts/${expert.id}`}
                    className="shrink-0 focus:outline-none"
                    aria-label={nameToShow}
                  >
                    {expert.avatar_url ? (
                      <img
                        src={expert.avatar_url}
                        alt={nameToShow}
                        className="h-12 w-12 rounded-2xl object-cover border border-border bg-surface-muted"
                      />
                    ) : (
                      <div className="h-12 w-12 rounded-2xl border border-border bg-primary-soft text-primary font-bold text-base flex items-center justify-center">
                        {initial}
                      </div>
                    )}
                  </Link>
                  <div className="min-w-0 flex-1">
                    <Link
                      href={`/experts/${expert.id}`}
                      className="group inline-block focus:outline-none"
                    >
                      <h2 className="text-base font-bold text-ink group-hover:text-primary transition-colors truncate">
                        {nameToShow}
                      </h2>
                    </Link>
                    {expert.display_name && expert.title && expert.display_name !== expert.title && (
                      <p className="text-xs font-medium text-primary truncate">{expert.title}</p>
                    )}
                    <p className="text-xs text-ink-muted">
                      {expert.experience_years} {COPY_VI.appointmentsFlow.experienceSuffix}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {(expert.reviews_count ?? 0) > 0 ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/12 border border-amber-500/30 text-[11px] font-bold text-amber-700 dark:text-amber-300">
                          <Star className="w-3 h-3 fill-amber-500 text-amber-500 shrink-0" />
                          <span>{(expert.rating ?? 0).toFixed(1)}</span>
                          <span className="font-normal opacity-85">
                            ({expert.reviews_count} {COPY_VI.appointmentsFlow.expertReviewsSuffix})
                          </span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                          <ShieldCheck className="w-3 h-3 text-primary shrink-0" />
                          <span>{COPY_VI.appointmentsFlow.expertNoReviewsYet}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {expert.bio && (
                  <p className="line-clamp-3 text-xs leading-relaxed text-ink-muted">{expert.bio}</p>
                )}

                <div className="flex flex-wrap gap-1.5">
                  {expert.specializations.map((spec) => (
                    <span
                      key={spec}
                      className="rounded-md border border-strong bg-surface-muted px-2 py-0.5 text-xs text-ink"
                    >
                      {spec}
                    </span>
                  ))}
                </div>

                <div className="space-y-1 text-xs text-ink">
                  <p>
                    <span className="text-ink-muted">{COPY_VI.appointmentsFlow.formatsLabel} </span>
                    {expert.formats
                      .map((f) =>
                        f === "online"
                          ? COPY_VI.appointmentsFlow.formatOnline
                          : COPY_VI.appointmentsFlow.formatOffline
                      )
                      .join(" • ")}
                  </p>
                  <p className="font-semibold">
                    <span className="font-normal text-ink-muted">
                      {COPY_VI.appointmentsFlow.hourlyRateLabel}{" "}
                    </span>
                    {expert.hourly_rate_vnd > 0
                      ? formatVnd(expert.hourly_rate_vnd)
                      : expert.hourly_rate}
                  </p>
                  <p className="text-ink-muted">
                    {COPY_VI.appointmentsFlow.openSlotsLabel}{" "}
                    {expert.open_slots.length > 0
                      ? `${expert.open_slots.length} ${COPY_VI.appointmentsFlow.openSlotsCountSuffix}`
                      : COPY_VI.appointmentsFlow.noOpenSlots}
                  </p>
                  {expert.open_slots.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      <span className="inline-flex items-center rounded-full bg-emerald-500/12 border border-emerald-500/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {expert.open_slots.filter((s) => s.session_type === "CHAT_FREE").length}{" "}
                        {COPY_VI.appointmentsFlow.slotSummaryFreeCount}
                      </span>
                      <span className="inline-flex items-center rounded-full bg-amber-500/12 border border-amber-500/30 px-2 py-0.5 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                        {expert.open_slots.filter((s) => s.session_type !== "CHAT_FREE").length}{" "}
                        {COPY_VI.appointmentsFlow.slotSummaryPaidCount}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Link
                  href={`/experts/${expert.id}`}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl border border-strong bg-surface-muted hover:border-primary hover:text-primary px-3 py-2 text-xs font-semibold text-ink transition-colors motion-reduce:transition-none"
                >
                  <UserCheck className="h-4 w-4" />
                  <span>{COPY_VI.appointmentsFlow.viewProfileBtn}</span>
                </Link>
                <Button
                  type="button"
                  variant="primary"
                  disabled={expert.open_slots.length === 0}
                  onClick={() => handleOpenBooking(expert)}
                  className="w-full min-h-[42px] motion-reduce:transition-none"
                >
                  <Calendar className="h-4 w-4" />
                  <span>{COPY_VI.appointmentsFlow.chooseScheduleBtn}</span>
                </Button>
              </div>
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

      {selectedExpert && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={COPY_VI.appointmentsFlow.bookingModalEyebrow}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
        >
          <Card className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto p-6">
            <button
              type="button"
              aria-label={COPY_VI.appointmentsFlow.bookingCancelBtn}
              onClick={() => setSelectedExpert(null)}
              className="absolute right-4 top-4 text-ink-muted hover:text-ink"
            >
              <X className="h-5 w-5" />
            </button>

            {bookingSuccess ? (
              <div className="space-y-4 py-4">
                <Alert variant="info" className="space-y-1">
                  <p className="font-semibold">{COPY_VI.appointmentsFlow.bookingSuccessTitle}</p>
                  <p className="text-xs">{COPY_VI.appointmentsFlow.bookingSuccessDesc}</p>
                </Alert>
                <Link
                  href="/appointments"
                  className="inline-flex rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-white"
                >
                  {COPY_VI.appointmentsFlow.goToMyAppointmentsBtn}
                </Link>
              </div>
            ) : (
              <form onSubmit={handleSubmitBooking} className="space-y-4">
                <div className="border-b border-border pb-3">
                  <p className="text-xs font-semibold text-ink-muted">
                    {COPY_VI.appointmentsFlow.bookingModalEyebrow}
                  </p>
                  <h2 className="text-base font-bold text-ink">{selectedExpert.title}</h2>
                </div>

                {bookingError && <Alert variant="warning">{bookingError}</Alert>}

                <div className="space-y-1.5">
                  <span className="block text-xs font-semibold text-ink">
                    {COPY_VI.appointmentsFlow.bookingFormatLabel}
                  </span>
                  <div className="flex gap-2">
                    {(["online", "offline"] as const).map((fmt) => {
                      const active = bookingFormat === fmt;
                      const isOffline = fmt === "offline";
                      return (
                        <button
                          key={fmt}
                          type="button"
                          onClick={() => setBookingFormat(fmt)}
                          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold motion-reduce:transition-none ${
                            active
                              ? isOffline
                                ? "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200"
                                : "border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200"
                              : "border-strong bg-surface text-ink-muted"
                          }`}
                        >
                          {isOffline ? (
                            <MapPin className="h-3.5 w-3.5 shrink-0" />
                          ) : (
                            <Video className="h-3.5 w-3.5 shrink-0" />
                          )}
                          <span>
                            {isOffline
                              ? COPY_VI.appointmentsFlow.formatOffline
                              : COPY_VI.appointmentsFlow.formatOnline}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="text-[11px] text-ink-muted">
                    {bookingFormat === "offline"
                      ? COPY_VI.appointmentsFlow.formatBannerOfflineHint
                      : COPY_VI.appointmentsFlow.formatBannerOnlineHint}
                  </p>
                </div>

                <div className="rounded-xl border border-primary/25 bg-surface-muted p-3 space-y-1 text-xs">
                  <p className="font-bold text-ink">{COPY_VI.appointmentsFlow.slotNoticeTitle}</p>
                  <p className="text-[11px] text-ink-muted">
                    <strong className="text-emerald-700 dark:text-emerald-300">
                      {COPY_VI.appointmentsFlow.slotBadgeFree} ({modalFreeSlotsCount}):
                    </strong>{" "}
                    {COPY_VI.appointmentsFlow.slotNoticeFreeDesc}
                  </p>
                  <p className="text-[11px] text-ink-muted">
                    <strong className="text-amber-700 dark:text-amber-300">
                      {COPY_VI.appointmentsFlow.slotBadgePaid} ({modalPaidSlotsCount}):
                    </strong>{" "}
                    {COPY_VI.appointmentsFlow.slotNoticePaidDesc}
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="block text-xs font-semibold text-ink">
                      {COPY_VI.appointmentsFlow.bookingSlotsLabel}
                    </span>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          {
                            key: "all",
                            label: `${COPY_VI.appointmentsFlow.slotFilterAll} (${selectedExpert.open_slots.length})`,
                          },
                          {
                            key: "free",
                            label: `${COPY_VI.appointmentsFlow.slotFilterFree} (${modalFreeSlotsCount})`,
                          },
                          {
                            key: "paid",
                            label: `${COPY_VI.appointmentsFlow.slotFilterPaid} (${modalPaidSlotsCount})`,
                          },
                        ] as const
                      ).map((tab) => (
                        <button
                          key={tab.key}
                          type="button"
                          onClick={() => setSlotFilter(tab.key)}
                          className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold motion-reduce:transition-none ${
                            slotFilter === tab.key
                              ? "border-primary bg-surface-muted text-primary"
                              : "border-strong bg-surface text-ink-muted hover:text-ink"
                          }`}
                        >
                          {tab.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  {filteredModalSlots.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-strong p-3 text-center text-xs text-ink-muted">
                      {COPY_VI.appointmentsFlow.slotEmptyForFilter}
                    </p>
                  ) : (
                    <div className="grid max-h-52 grid-cols-2 gap-2 overflow-y-auto pr-1 sm:grid-cols-3">
                      {filteredModalSlots.map((slot) => {
                        const isSelected = selectedSlotIds.includes(slot.id);
                        const isFree = slot.session_type === "CHAT_FREE";
                        return (
                          <button
                            key={slot.id}
                            type="button"
                            data-testid={`slot-btn-${slot.id}`}
                            aria-pressed={isSelected}
                            onClick={() => handleToggleSlot(slot.id)}
                            className={`flex flex-col items-start gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium motion-reduce:transition-none ${
                              isSelected
                                ? "border-primary bg-surface-muted font-semibold text-ink"
                                : isFree
                                  ? "border-emerald-500/35 bg-emerald-500/5 text-ink hover:border-emerald-500/70"
                                  : "border-amber-500/35 bg-amber-500/5 text-ink hover:border-amber-500/70"
                            }`}
                          >
                            <span className="flex items-center gap-1">
                              <Clock className="h-3.5 w-3.5 shrink-0" />
                              <span>{formatDateTimeVi(slot.starts_at)}</span>
                            </span>
                            <span
                              className={`inline-flex rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                                isFree
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300"
                              }`}
                            >
                              {isFree
                                ? COPY_VI.appointmentsFlow.slotBadgeFree
                                : COPY_VI.appointmentsFlow.slotBadgePaid}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {bookingSummary && (
                  <div className="space-y-1.5 rounded-xl border border-border bg-surface-muted p-3 text-xs text-ink">
                    <p
                      className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold ${
                        bookingSummary.isFreeChat
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                          : "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                      }`}
                    >
                      {bookingSummary.isFreeChat
                        ? COPY_VI.appointmentsFlow.selectedFreeNotice
                        : COPY_VI.appointmentsFlow.selectedPaidNotice}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <span className="text-ink-muted">
                        {COPY_VI.appointmentsFlow.bookingFormatSummaryLabel}{" "}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                          bookingFormat === "offline"
                            ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                            : "bg-sky-500/15 text-sky-800 dark:text-sky-300"
                        }`}
                      >
                        {bookingFormat === "offline" ? (
                          <MapPin className="h-3 w-3 shrink-0" />
                        ) : (
                          <Video className="h-3 w-3 shrink-0" />
                        )}
                        <span>
                          {bookingFormat === "offline"
                            ? COPY_VI.appointmentsFlow.formatOffline
                            : COPY_VI.appointmentsFlow.formatOnline}
                        </span>
                      </span>
                    </p>
                    <p>
                      <span className="text-ink-muted">{COPY_VI.appointmentsFlow.bookingStartLabel} </span>
                      <strong>{formatDateTimeVi(bookingSummary.startIso)}</strong>
                    </p>
                    <p>
                      <span className="text-ink-muted">{COPY_VI.appointmentsFlow.bookingEndLabel} </span>
                      <strong>{formatDateTimeVi(bookingSummary.endIso)}</strong>
                    </p>
                    <p>
                      <span className="text-ink-muted">
                        {COPY_VI.appointmentsFlow.bookingTotalPriceLabel}{" "}
                      </span>
                      <strong>
                        {bookingSummary.isFreeChat
                          ? COPY_VI.appointmentsFlow.slotBadgeFree
                          : formatVnd(bookingSummary.totalVnd)}
                      </strong>
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <label htmlFor="booking-reason-topic" className="block text-xs font-semibold text-ink">
                    {COPY_VI.appointmentsFlow.bookingReasonLabel}
                  </label>
                  <textarea
                    id="booking-reason-topic"
                    rows={2}
                    maxLength={500}
                    value={reasonTopic}
                    onChange={(e) => setReasonTopic(e.target.value)}
                    placeholder={COPY_VI.appointmentsFlow.bookingReasonPlaceholder}
                    className="w-full rounded-xl border border-strong bg-surface p-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                </div>

                <div className="flex justify-end gap-2 border-t border-border pt-3">
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={() => setSelectedExpert(null)}
                    className="border border-strong motion-reduce:transition-none"
                  >
                    {COPY_VI.appointmentsFlow.bookingCancelBtn}
                  </Button>
                  <Button
                    type="submit"
                    variant="primary"
                    disabled={submitting}
                    className="motion-reduce:transition-none"
                  >
                    {submitting
                      ? COPY_VI.appointmentsFlow.bookingSubmittingBtn
                      : COPY_VI.appointmentsFlow.bookingSubmitBtn}
                  </Button>
                </div>
              </form>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
