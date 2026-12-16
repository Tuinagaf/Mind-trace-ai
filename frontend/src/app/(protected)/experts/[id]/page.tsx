"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  BookOpen,
  Briefcase,
  Building2,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  GraduationCap,
  MapPin,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Video,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/apiClient";
import {
  areSlotsConsecutive,
  bookAppointment,
  computeBookingSummary,
  formatDateTimeVi,
  formatVnd,
  getExpertDetail,
  MAX_CONSECUTIVE_SLOTS,
  type AppointmentFormat,
  type ExpertDetailProfile,
  type ExpertSlotItem,
} from "@/lib/appointmentsApi";
import { getMyBillingStatus, type UserBillingStatus } from "@/lib/billingApi";
import { cn, formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../../../shared/copy/vi";

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "CG";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function groupSlotsByDate(slots: ExpertSlotItem[]): Array<{ dateLabel: string; slots: ExpertSlotItem[] }> {
  const map = new Map<string, ExpertSlotItem[]>();
  for (const slot of slots) {
    const dt = new Date(slot.starts_at);
    const label = Number.isNaN(dt.getTime())
      ? "Khung giờ mở"
      : dt.toLocaleDateString("vi-VN", {
          weekday: "short",
          day: "2-digit",
          month: "2-digit",
        });
    const list = map.get(label) || [];
    list.push(slot);
    map.set(label, list);
  }
  return Array.from(map.entries()).map(([dateLabel, items]) => ({ dateLabel, slots: items }));
}

function formatTimeOnlyVi(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return iso;
  return dt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

export default function ExpertDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const expertId = typeof params?.id === "string" ? params.id : "";

  const [expert, setExpert] = useState<ExpertDetailProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isCopied, setIsCopied] = useState(false);

  // Booking panel state
  const [bookingFormat, setBookingFormat] = useState<AppointmentFormat>("online");
  const [slotFilter, setSlotFilter] = useState<"online" | "online_free" | "online_paid" | "offline">("online");
  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [reasonTopic, setReasonTopic] = useState("");
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookingSuccess, setBookingSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [billingStatus, setBillingStatus] = useState<UserBillingStatus | null>(null);

  const fetchDetail = useCallback(async () => {
    if (!expertId) return;
    setIsLoading(true);
    setLoadError(null);
    try {
      const [data, bStatus] = await Promise.all([
        getExpertDetail(expertId),
        getMyBillingStatus().catch(() => null),
      ]);
      setExpert(data);
      setBillingStatus(bStatus);
      const defaultFmt: AppointmentFormat = data.formats.includes("online") ? "online" : "offline";
      setBookingFormat(defaultFmt);
      setSlotFilter(defaultFmt === "offline" ? "offline" : "online");
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) {
        setLoadError("Không tìm thấy hồ sơ chuyên gia hoặc chuyên gia chưa được xác minh.");
      } else {
        setLoadError(COPY_VI.appointmentsFlow.loadExpertsError);
      }
      setExpert(null);
    } finally {
      setIsLoading(false);
    }
  }, [expertId]);

  useEffect(() => {
    void fetchDetail();
  }, [fetchDetail]);

  const getSlotKind = (slot: ExpertSlotItem): "online_free" | "online_paid" | "offline" => {
    const st = (slot.session_type || "").toUpperCase();
    if (st === "CHAT_FREE") return "online_free";
    if (st === "CALL_PAID") return "online_paid";
    if (st === "OFFLINE_PAID") return "offline";
    return bookingFormat === "offline" ? "offline" : "online_paid";
  };

  const handleToggleSlot = (slotId: string) => {
    setBookingError(null);
    if (selectedSlotIds.includes(slotId)) {
      setSelectedSlotIds((prev) => prev.filter((id) => id !== slotId));
      return;
    }
    if (selectedSlotIds.length >= MAX_CONSECUTIVE_SLOTS) {
      setBookingError(COPY_VI.appointmentsFlow.errorMaxSlots);
      return;
    }
    const targetSlot = expert?.open_slots.find((s) => s.id === slotId);
    if (expert && selectedSlotIds.length > 0 && targetSlot) {
      const firstSelected = expert.open_slots.find((s) => s.id === selectedSlotIds[0]);
      if (firstSelected && getSlotKind(targetSlot) !== getSlotKind(firstSelected)) {
        setBookingError(COPY_VI.appointmentsFlow.slotMixTypeError);
        return;
      }
    }
    if (targetSlot) {
      const kind = getSlotKind(targetSlot);
      setBookingFormat(kind === "offline" ? "offline" : "online");
    }
    setSelectedSlotIds((prev) => [...prev, slotId]);
  };

  const selectedSlots = useMemo(() => {
    if (!expert) return [];
    const byId = new Map(expert.open_slots.map((s) => [s.id, s]));
    return selectedSlotIds
      .map((id) => byId.get(id))
      .filter((s): s is ExpertSlotItem => Boolean(s));
  }, [expert, selectedSlotIds]);

  const bookingSummary = useMemo(() => {
    if (!expert) return null;
    return computeBookingSummary(selectedSlots, expert.hourly_rate_vnd);
  }, [expert, selectedSlots]);

  const onlineFreeSlots = useMemo(
    () => (expert ? expert.open_slots.filter((s) => s.session_type === "CHAT_FREE") : []),
    [expert]
  );

  const onlinePaidSlots = useMemo(
    () => (expert ? expert.open_slots.filter((s) => s.session_type === "CALL_PAID") : []),
    [expert]
  );

  const offlineSlots = useMemo(
    () => (expert ? expert.open_slots.filter((s) => s.session_type !== "CHAT_FREE" && s.session_type !== "CALL_PAID") : []),
    [expert]
  );

  const freeSlotsCount = onlineFreeSlots.length;
  const paidSlotsCount = onlinePaidSlots.length + offlineSlots.length;

  const onlineCombinedSlots = useMemo(
    () =>
      [...onlineFreeSlots, ...onlinePaidSlots].sort(
        (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
      ),
    [onlineFreeSlots, onlinePaidSlots]
  );

  const groupedOnlineSlots = useMemo(() => {
    if (slotFilter === "offline") return [];
    if (slotFilter === "online_free") return groupSlotsByDate(onlineFreeSlots);
    if (slotFilter === "online_paid") return groupSlotsByDate(onlinePaidSlots);
    return groupSlotsByDate(onlineCombinedSlots);
  }, [slotFilter, onlineFreeSlots, onlinePaidSlots, onlineCombinedSlots]);

  const groupedOfflineSlots = useMemo(() => {
    if (slotFilter !== "offline") return [];
    return groupSlotsByDate(offlineSlots);
  }, [slotFilter, offlineSlots]);

  const handleShareProfile = async () => {
    const shareUrl = typeof window !== "undefined" ? window.location.href : "";
    if (!shareUrl) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied && typeof document !== "undefined") {
      try {
        const ta = document.createElement("textarea");
        ta.value = shareUrl;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        copied = document.execCommand("copy");
        document.body.removeChild(ta);
      } catch {
        copied = false;
      }
    }
    if (copied) {
      setIsCopied(true);
      setTimeout(() => setIsCopied(false), 2000);
    }
  };

  const handleSubmitBooking = async (e: React.FormEvent<HTMLFormElement>) => {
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
    const resolvedFormat: AppointmentFormat =
      selectedSlots[0]?.session_type === "OFFLINE_PAID"
        ? "offline"
        : selectedSlots[0]?.session_type === "CHAT_FREE" ||
            selectedSlots[0]?.session_type === "CALL_PAID"
          ? "online"
          : bookingFormat;
    try {
      const created = await bookAppointment({
        slot_ids: selectedSlots.map((s) => s.id),
        format: resolvedFormat,
        reason_topic: reasonTopic.trim() || undefined,
      });
      setBookingSuccess(true);
      if (created?.payment_status === "PENDING_PAYMENT") {
        router.push(`/appointments/${created.id}/checkout`);
      } else if (created?.session_type === "CHAT_FREE") {
        router.push(`/consultation-chat?room=${encodeURIComponent(created.id)}`);
      } else {
        router.push("/appointments");
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 402) {
          setBookingError(
            err.message || "Tài khoản đang có khoản dư nợ quá giờ chưa thanh toán."
          );
          void getMyBillingStatus().then(setBillingStatus).catch(() => {});
        } else if (err.status === 409) {
          setBookingError(COPY_VI.appointmentsFlow.errorSlotConflict);
        } else if (err.status === 422) {
          setBookingError(err.message || COPY_VI.appointmentsFlow.errorBookingValidation);
        } else {
          setBookingError(err.message || COPY_VI.appointmentsFlow.errorBookingGeneric);
        }
      } else {
        setBookingError(COPY_VI.appointmentsFlow.errorBookingGeneric);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-14">
      {/* Top Breadcrumb */}
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/experts"
          className="inline-flex items-center gap-2 text-xs font-semibold text-ink-muted hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại danh bạ chuyên gia</span>
        </Link>
        {expert && (
          <button
            type="button"
            onClick={() => void handleShareProfile()}
            className={cn(
              "inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border text-xs font-semibold transition-colors",
              isCopied
                ? "border-primary bg-[var(--sage-soft)] text-primary"
                : "border-border bg-[var(--card)] text-ink-muted hover:text-ink hover:border-primary/50"
            )}
          >
            {isCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
            <span>{isCopied ? "Đã sao chép liên kết" : "Chia sẻ hồ sơ"}</span>
          </button>
        )}
      </div>

      {isLoading ? (
        <Card className="p-6">
          <LoadingSkeleton lines={6} />
        </Card>
      ) : loadError || !expert ? (
        <Card className="p-6">
          <EmptyState
            title="Không thể hiển thị hồ sơ chuyên gia"
            description={loadError || "Hồ sơ không tồn tại hoặc đã tạm ẩn."}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {/* LINKEDIN-STYLE HERO PROFILE CARD */}
          <Card className="p-0 overflow-hidden">
            {/* Cover Banner */}
            <div className="relative h-32 sm:h-44 bg-gradient-to-r from-[var(--primary)] via-[var(--blue-accent)] to-[var(--primary)]/85">
              <div className="absolute top-4 right-4 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-black/25 backdrop-blur-sm text-white text-xs font-semibold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Chuyên gia đã xác minh Mind Trace</span>
              </div>
            </div>

            {/* Avatar + Headline Row */}
            <div className="px-6 sm:px-8 pb-7">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 sm:-mt-14 mb-5">
                <div className="relative w-fit shrink-0">
                  {expert.avatar_url ? (
                    <img
                      src={expert.avatar_url}
                      alt={expert.display_name}
                      className="w-24 h-24 sm:w-28 sm:h-28 rounded-full object-cover border-4 border-[var(--card)] shadow-lg bg-[var(--surface-secondary)]"
                    />
                  ) : (
                    <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full border-4 border-[var(--card)] shadow-lg bg-[var(--sage-soft)] text-primary flex items-center justify-center text-2xl sm:text-3xl font-extrabold">
                      {getInitials(expert.display_name)}
                    </div>
                  )}
                  {expert.is_verified && (
                    <span
                      title="Đã xác minh chứng chỉ hành nghề"
                      className="absolute bottom-1 right-1 w-7 h-7 rounded-full bg-[var(--card)] flex items-center justify-center shadow-sm"
                    >
                      <BadgeCheck className="w-5 h-5 text-primary" />
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="px-3.5 py-1.5 rounded-full bg-amber-500/12 border border-amber-500/30 text-amber-700 dark:text-amber-300 text-xs font-bold inline-flex items-center gap-1.5">
                    <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500 shrink-0" />
                    {(expert.reviews_count ?? 0) > 0 ? (
                      <span>
                        {(expert.rating ?? 0).toFixed(1)} / 5.0 ({expert.reviews_count} đánh giá)
                      </span>
                    ) : (
                      <span>Chưa có đánh giá</span>
                    )}
                  </span>
                  <span className="px-3.5 py-1.5 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold inline-flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {expert.hourly_rate_vnd > 0
                        ? `${formatVnd(expert.hourly_rate_vnd)} / giờ`
                        : expert.hourly_rate}
                    </span>
                  </span>
                  <span className="px-3.5 py-1.5 rounded-full bg-[var(--surface-secondary)] border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-primary" />
                    <span>
                      {expert.open_slots.length} khung giờ trống
                      {expert.open_slots.length > 0 &&
                        ` (${freeSlotsCount} miễn phí • ${paidSlotsCount} có phí)`}
                    </span>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
                    {expert.display_name}
                  </h1>
                  {expert.is_verified && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-semibold">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>Đã xác thực</span>
                    </span>
                  )}
                </div>

                <p className="text-base font-semibold text-ink/90">{expert.title}</p>

                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-ink-muted pt-1">
                  {expert.workplace && (
                    <span className="inline-flex items-center gap-1.5">
                      <Building2 className="w-3.5 h-3.5 text-primary" />
                      <span>{expert.workplace}</span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Briefcase className="w-3.5 h-3.5 text-primary" />
                    <span>{expert.experience_years} năm kinh nghiệm lâm sàng</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Video className="w-3.5 h-3.5 text-primary" />
                    <span>Trực tuyến (Online) & Trực tiếp (Offline)</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Award className="w-3.5 h-3.5 text-primary" />
                    <span>{expert.completed_sessions_count} buổi tham vấn đã hoàn tất</span>
                  </span>
                </div>
              </div>
            </div>
          </Card>

          {/* 2-COLUMN LINKEDIN BODY + STICKY BOOKING PANEL */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT MAIN LINKEDIN SECTIONS */}
            <div className="lg:col-span-8 space-y-5 min-w-0">
              {/* About / Giới thiệu */}
              <Card className="p-6 space-y-3">
                <h2 className="text-base font-bold text-ink flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span>Giới thiệu & Phong cách đồng hành</span>
                </h2>
                {expert.introduction && (
                  <FormattedArticleBody content={expert.introduction} />
                )}
                {expert.bio && expert.bio !== expert.introduction && (
                  <div className="pt-2 border-t border-border/70 space-y-1.5">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      Tiểu sử chuyên môn
                    </h3>
                    <FormattedArticleBody content={expert.bio} compact />
                  </div>
                )}
                {(expert.approach || expert.target_clients || expert.languages) && (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-border/70">
                    {expert.approach && (
                      <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-border/70 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          Phương pháp tiếp cận
                        </p>
                        <p className="text-xs font-semibold text-ink break-words">
                          {expert.approach}
                        </p>
                      </div>
                    )}
                    {expert.target_clients && (
                      <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-border/70 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          Đối tượng đồng hành
                        </p>
                        <p className="text-xs font-semibold text-ink break-words">
                          {expert.target_clients}
                        </p>
                      </div>
                    )}
                    {expert.languages && (
                      <div className="p-3 rounded-xl bg-[var(--surface-secondary)] border border-border/70 space-y-1">
                        <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                          Ngôn ngữ tham vấn
                        </p>
                        <p className="text-xs font-semibold text-ink break-words">
                          {expert.languages}
                        </p>
                      </div>
                    )}
                  </div>
                )}
              </Card>

              {/* Experience / Kinh nghiệm & Nơi công tác */}
              <Card className="p-6 space-y-4">
                <h2 className="text-base font-bold text-ink flex items-center gap-2">
                  <Briefcase className="w-4 h-4 text-primary" />
                  <span>Kinh nghiệm & Thực hành</span>
                </h2>
                <div className="flex items-start gap-4">
                  <div className="w-11 h-11 rounded-2xl bg-[var(--sage-soft)] text-primary flex items-center justify-center shrink-0">
                    <Building2 className="w-5 h-5" />
                  </div>
                  <div className="space-y-1 min-w-0">
                    <h3 className="text-sm font-bold text-ink">{expert.title}</h3>
                    <p className="text-xs font-medium text-ink/85">
                      {expert.workplace || "Chuyên gia tham vấn độc lập trên Mind Trace AI"}
                    </p>
                    <p className="text-xs text-ink-muted">
                      {expert.experience_years} năm kinh nghiệm •{" "}
                      {expert.completed_sessions_count} phiên đồng hành hoàn tất
                    </p>
                    {expert.specialization_text && (
                      <p className="text-sm text-ink/90 leading-relaxed pt-1.5">
                        {expert.specialization_text}
                      </p>
                    )}
                  </div>
                </div>
              </Card>

              {/* Education & Verified Credentials */}
              <Card className="p-6 space-y-4">
                <h2 className="text-base font-bold text-ink flex items-center gap-2">
                  <GraduationCap className="w-4 h-4 text-primary" />
                  <span>Học vấn & Chứng chỉ đã xác minh</span>
                </h2>
                <div className="space-y-4">
                  {expert.education && (
                    <div className="flex items-start gap-4">
                      <div className="w-11 h-11 rounded-2xl bg-[var(--soft-blue)] text-[var(--soft-blue-text)] flex items-center justify-center shrink-0">
                        <GraduationCap className="w-5 h-5" />
                      </div>
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-bold text-ink">{expert.education}</h3>
                        <p className="text-xs text-ink-muted">Đào tạo chuyên ngành tâm lý & sức khỏe tinh thần</p>
                      </div>
                    </div>
                  )}

                  <div className="flex items-start gap-4 pt-3 border-t border-border/70">
                    <div className="w-11 h-11 rounded-2xl bg-[var(--sage-soft)] text-primary flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-sm font-bold text-ink">
                          Chứng chỉ hành nghề đã thẩm định
                        </h3>
                        <span className="px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-[11px] font-semibold">
                          Hợp lệ
                        </span>
                      </div>
                      {expert.issuing_authority && (
                        <p className="text-xs text-ink/85">
                          Cơ quan cấp phép: <span className="font-semibold">{expert.issuing_authority}</span>
                        </p>
                      )}
                      {expert.verified_at && (
                        <p className="text-xs text-ink-muted">
                          Ngày xác minh hệ thống: {formatDateVi(expert.verified_at)}
                        </p>
                      )}
                      <p className="text-[11px] text-ink-muted">
                        Mã số chứng chỉ chi tiết được mã hóa bảo vệ theo tiêu chuẩn quyền riêng tư.
                      </p>
                    </div>
                  </div>
                </div>
              </Card>

              {/* Specializations / Skills */}
              <Card className="p-6 space-y-4">
                <h2 className="text-base font-bold text-ink flex items-center gap-2">
                  <Award className="w-4 h-4 text-primary" />
                  <span>Lĩnh vực chuyên môn & Kỹ năng trị liệu</span>
                </h2>
                {expert.specializations.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {expert.specializations.map((spec) => (
                      <span
                        key={spec}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full border border-border bg-[var(--surface-secondary)] text-xs font-semibold text-ink"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                        <span>{spec}</span>
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">Đang cập nhật danh sách lĩnh vực chuyên sâu.</p>
                )}
              </Card>

              {/* Approved Knowledge Articles authored by this Expert */}
              <Card className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-base font-bold text-ink flex items-center gap-2">
                    <BookOpen className="w-4 h-4 text-primary" />
                    <span>Bài viết Kiến thức đã duyệt ({expert.knowledge_posts?.length || 0})</span>
                  </h2>
                  <Link
                    href="/community"
                    className="text-xs font-semibold text-primary hover:underline"
                  >
                    Xem Cộng đồng
                  </Link>
                </div>
                {expert.knowledge_posts && expert.knowledge_posts.length > 0 ? (
                  <div className="space-y-3">
                    {expert.knowledge_posts.map((kp) => (
                      <Link
                        key={kp.id}
                        href={`/community/${kp.id}`}
                        className="block rounded-2xl border border-border bg-[var(--surface-secondary)]/70 hover:border-primary/50 p-4 transition-colors space-y-1.5"
                      >
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-[11px] font-bold">
                            #Kiến thức
                          </span>
                          {kp.created_at && (
                            <span className="text-[11px] text-ink-muted">
                              {formatDateVi(kp.created_at)}
                            </span>
                          )}
                        </div>
                        <h3 className="text-sm font-bold text-ink hover:text-primary transition-colors">
                          {kp.title}
                        </h3>
                        <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                          {kp.excerpt}
                        </p>
                      </Link>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">
                    Chuyên gia chưa có bài viết Kiến thức đã duyệt nào trên Cộng đồng.
                  </p>
                )}
              </Card>

              {/* Verified Client Reviews & Anti-Spam Rating Breakdown */}
              <Card className="p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
                  <div className="space-y-1">
                    <h2 className="text-base font-bold text-ink flex items-center gap-2">
                      <Star className="w-4 h-4 text-amber-500 fill-amber-500 shrink-0" />
                      <span>
                        Đánh giá từ khách hàng đã tham vấn ({expert.reviews_count ?? 0})
                      </span>
                    </h2>
                    <p className="text-xs text-ink-muted flex items-center gap-1.5">
                      <ShieldCheck className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span>
                        100% đánh giá xác thực từ buổi tham vấn đã hoàn tất • Hệ thống tự động lọc chống spam & bom review.
                      </span>
                    </p>
                  </div>
                </div>

                {/* Rating Summary + 5..1 Breakdown */}
                <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center p-4 rounded-2xl bg-[var(--surface-secondary)]/70 border border-border">
                  <div className="sm:col-span-4 text-center space-y-1.5">
                    <p className="text-3xl font-extrabold text-ink">
                      {(expert.reviews_count ?? 0) > 0
                        ? (expert.rating ?? 0).toFixed(1)
                        : "—"}
                    </p>
                    <div className="flex items-center justify-center gap-1">
                      {[1, 2, 3, 4, 5].map((s) => (
                        <Star
                          key={s}
                          className={cn(
                            "w-4 h-4",
                            s <= Math.round(expert.rating ?? 0)
                              ? "text-amber-500 fill-amber-500"
                              : "text-ink-muted/30"
                          )}
                        />
                      ))}
                    </div>
                    <p className="text-xs text-ink-muted">
                      {expert.reviews_count ?? 0} đánh giá xác thực
                    </p>
                  </div>

                  <div className="sm:col-span-8 space-y-1.5">
                    {["5", "4", "3", "2", "1"].map((starKey) => {
                      const count = expert.rating_breakdown?.[starKey] ?? 0;
                      const total = expert.reviews_count ?? 0;
                      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
                      return (
                        <div key={starKey} className="flex items-center gap-2 text-xs">
                          <span className="w-8 font-semibold text-ink shrink-0">{starKey} ★</span>
                          <div className="flex-1 h-2 rounded-full bg-[var(--card)] border border-border/60 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-amber-500 transition-all"
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                          <span className="w-8 text-right text-ink-muted shrink-0">{count}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Reviews List */}
                {expert.reviews && expert.reviews.length > 0 ? (
                  <div className="space-y-3">
                    {expert.reviews.map((rev) => (
                      <div
                        key={rev.id}
                        className="p-4 rounded-2xl bg-[var(--surface-secondary)]/50 border border-border space-y-2"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-xs font-bold text-ink">
                              {rev.reviewer_display}
                            </span>
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-[10px] font-semibold">
                              <CheckCircle2 className="w-3 h-3 shrink-0" />
                              <span>Đã tham vấn</span>
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <div className="flex items-center gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <Star
                                  key={s}
                                  className={cn(
                                    "w-3.5 h-3.5",
                                    s <= rev.rating
                                      ? "text-amber-500 fill-amber-500"
                                      : "text-ink-muted/30"
                                  )}
                                />
                              ))}
                            </div>
                            {rev.created_at && (
                              <span className="text-[11px] text-ink-muted">
                                {formatDateVi(rev.created_at)}
                              </span>
                            )}
                          </div>
                        </div>
                        {rev.comment && (
                          <p className="text-xs sm:text-sm text-ink/90 leading-relaxed break-words">
                            {rev.comment}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className="text-xs text-ink-muted">
                    Chưa có đánh giá nào. Đánh giá sẽ hiển thị sau khi khách hàng hoàn tất buổi tham vấn với chuyên gia.
                  </p>
                )}
              </Card>
            </div>

            {/* RIGHT STICKY BOOKING PANEL */}
            <aside className="lg:col-span-4 lg:sticky lg:top-32 space-y-4">
              <Card className="p-4 sm:p-6 space-y-4 border-primary/25">
                <div className="border-b border-border pb-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-primary">
                    Đặt lịch tham vấn trực tiếp
                  </p>
                  <div className="flex items-baseline justify-between mt-1">
                    <span className="text-lg font-extrabold text-ink">
                      {expert.hourly_rate_vnd > 0
                        ? formatVnd(expert.hourly_rate_vnd)
                        : expert.hourly_rate}
                    </span>
                    <span className="text-xs text-ink-muted">/ 60 phút</span>
                  </div>
                </div>

                {user?.id && expert.user_id === user.id ? (
                  <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-center">
                    <p className="text-xs font-semibold text-ink">
                      Đây là trang hồ sơ chuyên gia công khai của chính bạn.
                    </p>
                    <p className="text-xs text-ink-muted">
                      Bạn không thể tự đặt lịch với chính mình. Hãy quản lý lịch làm việc và hồ sơ tại Cổng Chuyên gia.
                    </p>
                    <Link
                      href="/professional"
                      className="w-full inline-flex items-center justify-center rounded-xl bg-primary text-[var(--primary-foreground)] px-4 py-2.5 text-xs font-bold"
                    >
                      Đi tới Cổng Chuyên gia →
                    </Link>
                  </div>
                ) : bookingSuccess ? (
                  <div className="space-y-3">
                    <Alert variant="info" className="space-y-1">
                      <p className="font-semibold">{COPY_VI.appointmentsFlow.bookingSuccessTitle}</p>
                      <p className="text-xs">{COPY_VI.appointmentsFlow.bookingSuccessDesc}</p>
                    </Alert>
                    <Link
                      href="/appointments"
                      className="w-full inline-flex items-center justify-center rounded-xl gradient-btn-primary px-4 py-2.5 text-xs font-semibold"
                    >
                      {COPY_VI.appointmentsFlow.goToMyAppointmentsBtn}
                    </Link>
                  </div>
                ) : expert.open_slots.length === 0 ? (
                  <div className="space-y-3 text-center py-4">
                    <p className="text-xs text-ink-muted leading-relaxed">
                      Hiện chuyên gia chưa mở thêm khung giờ trống trong 14 ngày tới. Bạn có thể quay lại sau hoặc tìm chuyên gia khác.
                    </p>
                    <Link
                      href="/experts"
                      className="inline-flex items-center justify-center rounded-full border border-border px-4 py-2 text-xs font-semibold text-ink hover:border-primary"
                    >
                      Xem chuyên gia khác
                    </Link>
                  </div>
                ) : billingStatus?.has_overdue_overtime ? (
                  <div className="space-y-3 rounded-2xl border border-primary/40 bg-primary/5 p-4">
                    <Alert variant="warning">
                      Tài khoản đang có công nợ quá giờ{" "}
                      <strong>
                        {billingStatus.total_overdue_vnd.toLocaleString("vi-VN")} VNĐ
                      </strong>{" "}
                      từ phiên trước. Vui lòng tất toán trước khi đặt lịch mới.
                    </Alert>
                    <Link
                      href="/appointments/debt/checkout"
                      className="w-full inline-flex items-center justify-center rounded-xl bg-primary text-white px-4 py-2.5 text-xs font-bold"
                    >
                      Đi tới trang thanh toán công nợ →
                    </Link>
                  </div>
                ) : (
                  <form onSubmit={handleSubmitBooking} className="space-y-4">
                    {bookingError && <Alert variant="warning">{bookingError}</Alert>}

                    {/* Format selector */}
                    <div className="space-y-1.5">
                      <span className="block text-xs font-semibold text-ink">
                        {COPY_VI.appointmentsFlow.bookingFormatLabel}
                      </span>
                      <div className="grid grid-cols-1 xl:grid-cols-2 gap-2">
                        {(["online", "offline"] as const).map((fmt) => {
                          const active = bookingFormat === fmt;
                          const isOffline = fmt === "offline";
                          return (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => {
                                setBookingFormat(fmt);
                                setSlotFilter(fmt === "offline" ? "offline" : "online");
                                setSelectedSlotIds([]);
                                setBookingError(null);
                              }}
                              className={cn(
                                "flex flex-col items-center justify-center gap-0.5 rounded-xl border px-3 py-2.5 text-xs font-bold transition-colors",
                                active
                                  ? isOffline
                                    ? "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200 ring-2 ring-amber-500/25"
                                    : "border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200 ring-2 ring-sky-500/25"
                                  : "border-border bg-[var(--surface-secondary)] text-ink-muted hover:text-ink"
                              )}
                            >
                              <span className="inline-flex items-center gap-1.5">
                                {isOffline ? (
                                  <MapPin className="w-3.5 h-3.5 shrink-0" />
                                ) : (
                                  <Video className="w-3.5 h-3.5 shrink-0" />
                                )}
                                <span>{isOffline ? "Trực tiếp (Offline)" : "Trực tuyến (Online)"}</span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] text-ink-muted leading-relaxed">
                        {bookingFormat === "offline"
                          ? COPY_VI.appointmentsFlow.formatBannerOfflineHint
                          : COPY_VI.appointmentsFlow.formatBannerOnlineHint}
                      </p>
                    </div>

                    {/* Notice box explaining Online Free, Online Paid & Offline Paid slots */}
                    <div className="rounded-xl border border-primary/25 bg-[var(--sage-soft)]/45 p-3 space-y-1.5 text-xs">
                      <p className="font-bold text-ink">{COPY_VI.appointmentsFlow.slotNoticeTitle}</p>
                      <p className="text-[11px] leading-relaxed text-ink/90">
                        <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1.5 align-middle" />
                        <strong className="text-emerald-700 dark:text-emerald-300">
                          {COPY_VI.appointmentsFlow.slotFilterOnlineFree} ({onlineFreeSlots.length}):
                        </strong>{" "}
                        {COPY_VI.appointmentsFlow.slotNoticeFreeDesc}
                      </p>
                      <p className="text-[11px] leading-relaxed text-ink/90">
                        <span className="inline-block w-2 h-2 rounded-full bg-sky-500 mr-1.5 align-middle" />
                        <strong className="text-sky-700 dark:text-sky-300">
                          {COPY_VI.appointmentsFlow.slotFilterOnlinePaid} ({onlinePaidSlots.length}):
                        </strong>{" "}
                        Tham vấn trực tuyến có phí qua nền tảng Mind Trace (tạm giữ Escrow).
                      </p>
                      <p className="text-[11px] leading-relaxed text-ink/90">
                        <span className="inline-block w-2 h-2 rounded-full bg-amber-500 mr-1.5 align-middle" />
                        <strong className="text-amber-700 dark:text-amber-300">
                          {COPY_VI.appointmentsFlow.slotFilterOfflinePaid} ({offlineSlots.length}):
                        </strong>{" "}
                        Gặp mặt trực tiếp tại địa điểm chuyên gia xác nhận (tạm giữ Escrow).
                      </p>
                      <p className="text-[11px] text-ink-muted pt-0.5">
                        {COPY_VI.appointmentsFlow.slotAutoFormatHint}
                      </p>
                    </div>

                    {/* Split Online vs Offline slot sections */}
                    <div className="space-y-3">
                      {bookingFormat === "online" && (
                        <div className="flex flex-wrap gap-1.5">
                          {(
                            [
                              { key: "online", label: `Tất cả Online (${onlineCombinedSlots.length})` },
                              { key: "online_free", label: `${COPY_VI.appointmentsFlow.slotFilterOnlineFree} (${onlineFreeSlots.length})` },
                              { key: "online_paid", label: `${COPY_VI.appointmentsFlow.slotFilterOnlinePaid} (${onlinePaidSlots.length})` },
                            ] as const
                          ).map((tab) => (
                            <button
                              key={tab.key}
                              type="button"
                              onClick={() => {
                                setSlotFilter(tab.key);
                                setBookingFormat("online");
                              }}
                              className={cn(
                                "px-2.5 py-1 rounded-full text-[11px] font-semibold border transition-colors",
                                slotFilter === tab.key
                                  ? "border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200"
                                  : "border-border bg-[var(--surface-secondary)] text-ink-muted hover:text-ink"
                              )}
                            >
                              {tab.label}
                            </button>
                          ))}
                        </div>
                      )}

                      {groupedOnlineSlots.length === 0 && groupedOfflineSlots.length === 0 ? (
                        <p className="text-xs text-ink-muted py-3 text-center rounded-xl border border-dashed border-border">
                          {COPY_VI.appointmentsFlow.slotEmptyForFilter}
                        </p>
                      ) : (
                        <div className="max-h-72 overflow-y-auto pr-1 space-y-4">
                          {/* SECTION A: ONLINE SLOTS */}
                          {groupedOnlineSlots.length > 0 && (
                            <div className="rounded-xl border border-sky-500/30 bg-sky-500/5 p-3 space-y-2.5">
                              <p className="text-xs font-extrabold text-sky-800 dark:text-sky-300 flex items-center gap-1.5">
                                <Video className="w-3.5 h-3.5 shrink-0" />
                                <span>{COPY_VI.appointmentsFlow.slotGroupOnlineTitle}</span>
                              </p>
                              {groupedOnlineSlots.map((group) => (
                                <div key={`on-${group.dateLabel}`} className="space-y-1.5">
                                  <p className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                                    {group.dateLabel}
                                  </p>
                                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
                                    {group.slots.map((slot) => {
                                      const isSelected = selectedSlotIds.includes(slot.id);
                                      const isFree = slot.session_type === "CHAT_FREE";
                                      const slotHalfHourPrice =
                                        slot.price_vnd && slot.price_vnd > 0
                                          ? slot.price_vnd
                                          : Math.round((expert.hourly_rate_vnd || 0) / 2);
                                      return (
                                        <button
                                          key={slot.id}
                                          type="button"
                                          aria-pressed={isSelected}
                                          onClick={() => handleToggleSlot(slot.id)}
                                          className={cn(
                                            "flex flex-col items-start gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors",
                                            isSelected
                                              ? "border-primary bg-[var(--sage-soft)] text-primary font-bold"
                                              : isFree
                                                ? "border-emerald-500/35 bg-emerald-500/5 text-ink hover:border-emerald-500/70"
                                                : "border-sky-500/35 bg-[var(--card)] text-ink hover:border-sky-500/70"
                                          )}
                                        >
                                          <span className="inline-flex items-center gap-1 font-semibold">
                                            <Clock className="w-3.5 h-3.5 shrink-0" />
                                            <span>{formatTimeOnlyVi(slot.starts_at)}</span>
                                          </span>
                                          <span
                                            className={cn(
                                              "inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                                              isFree
                                                ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                                : "bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                            )}
                                          >
                                            {isFree
                                              ? COPY_VI.appointmentsFlow.slotBadgeOnlineFree
                                              : slotHalfHourPrice > 0
                                                ? `Online • ${Math.round(slotHalfHourPrice / 1000)}k`
                                                : COPY_VI.appointmentsFlow.slotBadgeOnlinePaid}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}

                          {/* SECTION B: OFFLINE SLOTS */}
                          {groupedOfflineSlots.length > 0 && (
                            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2.5">
                              <p className="text-xs font-extrabold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                                <span>{COPY_VI.appointmentsFlow.slotGroupOfflineTitle}</span>
                              </p>
                              {groupedOfflineSlots.map((group) => (
                                <div key={`off-${group.dateLabel}`} className="space-y-1.5">
                                  <p className="text-[11px] font-bold text-ink-muted uppercase tracking-wider">
                                    {group.dateLabel}
                                  </p>
                                  <div className="grid grid-cols-1 min-[360px]:grid-cols-2 gap-1.5">
                                    {group.slots.map((slot) => {
                                      const isSelected = selectedSlotIds.includes(slot.id);
                                      const slotHalfHourPrice =
                                        slot.price_vnd && slot.price_vnd > 0
                                          ? slot.price_vnd
                                          : Math.round((expert.hourly_rate_vnd || 0) / 2);
                                      return (
                                        <button
                                          key={slot.id}
                                          type="button"
                                          aria-pressed={isSelected}
                                          onClick={() => handleToggleSlot(slot.id)}
                                          className={cn(
                                            "flex flex-col items-start gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium transition-colors",
                                            isSelected
                                              ? "border-amber-500 bg-amber-500/20 text-amber-900 dark:text-amber-100 font-bold"
                                              : "border-amber-500/35 bg-[var(--card)] text-ink hover:border-amber-500/70"
                                          )}
                                        >
                                          <span className="inline-flex items-center gap-1 font-semibold">
                                            <Clock className="w-3.5 h-3.5 shrink-0" />
                                            <span>{formatTimeOnlyVi(slot.starts_at)}</span>
                                          </span>
                                          <span className="inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-bold bg-amber-500/15 text-amber-700 dark:text-amber-300">
                                            {slotHalfHourPrice > 0
                                              ? `Offline • ${Math.round(slotHalfHourPrice / 1000)}k`
                                              : COPY_VI.appointmentsFlow.slotBadgeOfflinePaid}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Booking summary */}
                    {bookingSummary && (
                      <div className="space-y-1.5 rounded-xl border border-primary/25 bg-[var(--sage-soft)]/50 p-3 text-xs text-ink">
                        <p
                          className={cn(
                            "rounded-lg px-2.5 py-1.5 text-[11px] font-semibold",
                            bookingSummary.isFreeChat
                              ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200"
                              : bookingFormat === "offline"
                                ? "bg-amber-500/15 text-amber-800 dark:text-amber-200"
                                : "bg-sky-500/15 text-sky-800 dark:text-sky-200"
                          )}
                        >
                          {bookingSummary.isFreeChat
                            ? COPY_VI.appointmentsFlow.selectedFreeNotice
                            : bookingFormat === "offline"
                              ? COPY_VI.appointmentsFlow.selectedOfflineNotice
                              : COPY_VI.appointmentsFlow.selectedOnlinePaidNotice}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <span className="text-ink-muted">{COPY_VI.appointmentsFlow.bookingFormatSummaryLabel} </span>
                          <span
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold",
                              bookingFormat === "offline"
                                ? "bg-amber-500/15 text-amber-800 dark:text-amber-300"
                                : "bg-sky-500/15 text-sky-800 dark:text-sky-300"
                            )}
                          >
                            {bookingFormat === "offline" ? (
                              <MapPin className="w-3 h-3 shrink-0" />
                            ) : (
                              <Video className="w-3 h-3 shrink-0" />
                            )}
                            <span>
                              {bookingFormat === "offline"
                                ? COPY_VI.appointmentsFlow.formatOffline
                                : COPY_VI.appointmentsFlow.formatOnline}
                            </span>
                          </span>
                        </p>
                        <p>
                          <span className="text-ink-muted">Bắt đầu: </span>
                          <strong>{formatDateTimeVi(bookingSummary.startIso)}</strong>
                        </p>
                        <p>
                          <span className="text-ink-muted">Thời lượng: </span>
                          <strong>{bookingSummary.durationMinutes} phút</strong>
                        </p>
                        <p>
                          <span className="text-ink-muted">Dự kiến: </span>
                          <strong className="text-primary">
                            {bookingSummary.isFreeChat
                              ? COPY_VI.appointmentsFlow.slotBadgeFree
                              : formatVnd(bookingSummary.totalVnd)}
                          </strong>
                        </p>
                      </div>
                    )}

                    {/* Topic / Reason */}
                    <div className="space-y-1.5">
                      <label
                        htmlFor="detail-booking-reason"
                        className="block text-xs font-semibold text-ink"
                      >
                        {COPY_VI.appointmentsFlow.bookingReasonLabel}
                      </label>
                      <textarea
                        id="detail-booking-reason"
                        rows={2}
                        maxLength={500}
                        value={reasonTopic}
                        onChange={(e) => setReasonTopic(e.target.value)}
                        placeholder={COPY_VI.appointmentsFlow.bookingReasonPlaceholder}
                        className="w-full rounded-xl border border-border bg-[var(--surface-secondary)] p-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
                      />
                    </div>

                    <Button
                      type="submit"
                      variant="primary"
                      disabled={submitting}
                      className="w-full min-h-[44px] font-semibold"
                    >
                      <Calendar className="w-4 h-4" />
                      <span>
                        {submitting
                          ? COPY_VI.appointmentsFlow.bookingSubmittingBtn
                          : COPY_VI.appointmentsFlow.bookingSubmitBtn}
                      </span>
                    </Button>
                  </form>
                )}
              </Card>
            </aside>
          </div>
        </div>
      )}
    </div>
  );
}
