"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { formatDateVi } from "@/lib/utils";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  Lock,
  MapPin,
  MessageSquare,
  Plus,
  Trash2,
  Unlock,
  UserCheck,
  Video,
  X,
  Save,
  List,
  LayoutGrid,
  CalendarDays,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/apiClient";
import {
  cancelProfessionalAppointment,
  upsertAppointmentNotes,
  type ProAppointmentItem,
} from "@/lib/appointmentsApi";
import {
  createRecurringExpertSlots,
  createSingleExpertSlots,
  deleteExpertSlot,
  listMyExpertSlots,
  updateExpertSlotStatus,
  updateExpertSlotType,
  type ExpertSlotItem,
  type RecurringRepeatMode,
} from "@/lib/expertPortalApi";

export interface CalendarAppointmentItem extends ProAppointmentItem {
  client_name?: string;
  summary_shareable?: string | null;
  private_notes?: string | null;
  follow_up_plan?: string | null;
}

interface ExpertGoogleCalendarSectionProps {
  appointments: CalendarAppointmentItem[];
  slots: ExpertSlotItem[];
  onSlotsChanged: (next: ExpertSlotItem[]) => void;
  onAppointmentUpdated: (updated: CalendarAppointmentItem) => void;
}

type CalendarViewMode = "week" | "day" | "agenda";
type SlotSessionType = "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID";

const DAY_LABELS = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "CN"];
const HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];

function getStartOfWeekMonday(base: Date): Date {
  const d = new Date(base);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  d.setHours(0, 0, 0, 0);
  return d;
}

function sameLocalDay(a: Date, b: Date): boolean {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function toLocalDateInput(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatTimeHHMM(iso: string | null | undefined): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function getSlotTypeShortLabel(sessionType?: string | null): string {
  const st = (sessionType || "").toUpperCase();
  if (st === "CHAT_FREE") return "Online 0đ";
  if (st === "CALL_PAID") return "Online Phí";
  return "Offline Phí";
}

export function ExpertGoogleCalendarSection({
  appointments,
  slots,
  onSlotsChanged,
  onAppointmentUpdated,
}: ExpertGoogleCalendarSectionProps) {
  const [viewMode, setViewMode] = useState<CalendarViewMode>("week");
  const [weekOffset, setWeekOffset] = useState(0);
  const [dayOffset, setDayOffset] = useState(0);
  const [selectedApt, setSelectedApt] = useState<CalendarAppointmentItem | null>(null);
  const [selectedSlot, setSelectedSlot] = useState<ExpertSlotItem | null>(null);
  const [summaryDraft, setSummaryDraft] = useState("");
  const [privateDraft, setPrivateDraft] = useState("");
  const [followupDraft, setFollowupDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Google Calendar-style Inline Create Slot Modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createMode, setCreateMode] = useState<"single" | "recurring">("single");
  const [createDate, setCreateDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalDateInput(d);
  });
  const [createStartHour, setCreateStartHour] = useState(9);
  const [createEndHour, setCreateEndHour] = useState(11);
  const [createWeekdays, setCreateWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [createRepeatMode, setCreateRepeatMode] = useState<RecurringRepeatMode>("until_changed");
  const [createWeeks, setCreateWeeks] = useState(4);
  const [createStartDate, setCreateStartDate] = useState(() => toLocalDateInput(new Date()));
  const [createEndDate, setCreateEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 28);
    return toLocalDateInput(d);
  });
  const [createSessionType, setCreateSessionType] = useState<SlotSessionType>("OFFLINE_PAID");
  const [createDuration, setCreateDuration] = useState(30);
  const [creatingSlot, setCreatingSlot] = useState(false);

  // Inline Expert Cancel (12h + AI-graded reason)
  const [cancelFormOpen, setCancelFormOpen] = useState(false);
  const [cancelReasonDraft, setCancelReasonDraft] = useState("");
  const [cancellingApt, setCancellingApt] = useState(false);

  const today = useMemo(() => new Date(), []);
  const nowHour = today.getHours();

  const weekDays = useMemo(() => {
    const monday = getStartOfWeekMonday(new Date());
    monday.setDate(monday.getDate() + weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [weekOffset]);

  const focusedDay = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + dayOffset);
    d.setHours(0, 0, 0, 0);
    return d;
  }, [dayOffset]);

  const activeDays = viewMode === "day" ? [focusedDay] : weekDays;

  const openQuickCreate = (date?: Date, hour?: number) => {
    setSelectedApt(null);
    setSelectedSlot(null);
    setError(null);
    setNotice(null);
    if (date) {
      setCreateDate(toLocalDateInput(date));
      const dow = date.getDay() === 0 ? 6 : date.getDay() - 1;
      setCreateWeekdays([dow]);
    }
    if (typeof hour === "number") {
      setCreateStartHour(hour);
      setCreateEndHour(Math.min(22, hour + 1));
    }
    setCreateMode("single");
    setCreateOpen(true);
  };

  const handleSubmitQuickCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingSlot) return;
    setCreatingSlot(true);
    setError(null);
    setNotice(null);
    try {
      if (createMode === "single") {
        const starts: string[] = [];
        const safeEnd = Math.max(createStartHour + 1, createEndHour);
        const startMin = createStartHour * 60;
        const endMin = safeEnd * 60;
        for (let m = startMin; m + createDuration <= endMin; m += createDuration) {
          const hh = String(Math.floor(m / 60)).padStart(2, "0");
          const mm = String(m % 60).padStart(2, "0");
          starts.push(new Date(`${createDate}T${hh}:${mm}:00`).toISOString());
        }
        if (starts.length === 0) {
          starts.push(
            new Date(`${createDate}T${String(createStartHour).padStart(2, "0")}:00:00`).toISOString()
          );
        }
        const created = await createSingleExpertSlots(starts, {
          session_type: createSessionType,
          duration_minutes: createDuration,
        });
        setNotice(`Đã thêm ${created.length} khung giờ mới lên lịch.`);
      } else {
        if (createWeekdays.length === 0) {
          setError("Vui lòng chọn ít nhất 1 thứ trong tuần.");
          setCreatingSlot(false);
          return;
        }
        if (createRepeatMode === "date_range" && createEndDate < createStartDate) {
          setError("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");
          setCreatingSlot(false);
          return;
        }
        const created = await createRecurringExpertSlots({
          weekdays: createWeekdays,
          start_hour: createStartHour,
          end_hour: Math.max(createStartHour + 1, createEndHour),
          repeat_mode: createRepeatMode,
          weeks: createRepeatMode === "count_weeks" ? createWeeks : undefined,
          start_date: createRepeatMode === "date_range" ? createStartDate : undefined,
          end_date: createRepeatMode === "date_range" ? createEndDate : undefined,
          status: "open",
          session_type: createSessionType,
          duration_minutes: createDuration,
        });
        const modeDesc =
          createRepeatMode === "until_changed"
            ? "lặp lại liên tục đến khi thay đổi"
            : createRepeatMode === "date_range"
              ? `từ ${createStartDate} đến ${createEndDate}`
              : `trong ${createWeeks} tuần`;
        setNotice(`Đã tạo ${created.length} khung giờ (${modeDesc}).`);
      }
      const fresh = await listMyExpertSlots().catch(() => null);
      if (fresh) onSlotsChanged(fresh);
      setCreateOpen(false);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không thể tạo khung giờ lúc này (kiểm tra giờ trong tương lai)."
      );
    } finally {
      setCreatingSlot(false);
    }
  };

  const openEventDetail = (apt: CalendarAppointmentItem) => {
    setSelectedSlot(null);
    setSelectedApt(apt);
    setSummaryDraft(apt.summary_shareable || "");
    setPrivateDraft(apt.private_notes || "");
    setFollowupDraft(apt.follow_up_plan || "");
    setCancelFormOpen(false);
    setCancelReasonDraft("");
    setNotice(null);
    setError(null);
  };

  const handleCancelSelectedApt = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApt || cancellingApt) return;
    const reason = cancelReasonDraft.trim();
    if (reason.length < 10) {
      setError("Vui lòng nhập lý do hủy rõ ràng (tối thiểu 10 ký tự) để thông báo tới khách hàng.");
      return;
    }
    setCancellingApt(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await cancelProfessionalAppointment(selectedApt.id, reason);
      const merged: CalendarAppointmentItem = { ...selectedApt, ...updated };
      setSelectedApt(merged);
      onAppointmentUpdated(merged);
      setCancelFormOpen(false);
      setCancelReasonDraft("");
      setNotice("Đã hủy lịch hẹn và gửi thông báo kèm lý do cho khách hàng.");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể hủy lịch hẹn lúc này (lưu ý cần hủy trước giờ hẹn tối thiểu 12 giờ)."
      );
    } finally {
      setCancellingApt(false);
    }
  };

  const handleSaveInlineNotes = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApt || savingNotes) return;
    setSavingNotes(true);
    setError(null);
    setNotice(null);
    try {
      await upsertAppointmentNotes(selectedApt.id, {
        summary_shareable: summaryDraft.trim() || undefined,
        private_notes: privateDraft.trim() || undefined,
        follow_up_plan: followupDraft.trim() || undefined,
      });
      const updated: CalendarAppointmentItem = {
        ...selectedApt,
        summary_shareable: summaryDraft.trim() || null,
        private_notes: privateDraft.trim() || null,
        follow_up_plan: followupDraft.trim() || null,
      };
      setSelectedApt(updated);
      onAppointmentUpdated(updated);
      setNotice("Đã lưu ghi chú cho buổi hẹn và đồng bộ lên lịch.");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể lưu ghi chú buổi hẹn lúc này."
      );
    } finally {
      setSavingNotes(false);
    }
  };

  const handleToggleSlotStatus = async (slot: ExpertSlotItem) => {
    if (busySlotId || slot.status === "booked") return;
    const nextStatus = slot.status === "blocked" ? "open" : "blocked";
    setBusySlotId(slot.id);
    setError(null);
    try {
      const updated = await updateExpertSlotStatus(slot.id, nextStatus);
      onSlotsChanged(slots.map((s) => (s.id === slot.id ? updated : s)));
      setSelectedSlot(updated);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể đổi trạng thái khung giờ."
      );
    } finally {
      setBusySlotId(null);
    }
  };

  const handleChangeSlotType = async (slot: ExpertSlotItem, nextType: SlotSessionType) => {
    if (busySlotId || slot.status === "booked") return;
    setBusySlotId(slot.id);
    setError(null);
    try {
      const updated = await updateExpertSlotType(slot.id, nextType);
      onSlotsChanged(slots.map((s) => (s.id === slot.id ? updated : s)));
      setSelectedSlot(updated);
      setNotice(`Đã chuyển khung giờ sang ${getSlotTypeShortLabel(nextType)}.`);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không thể đổi loại khung giờ."
      );
    } finally {
      setBusySlotId(null);
    }
  };

  const handleDeleteInlineSlot = async (slot: ExpertSlotItem) => {
    if (busySlotId || slot.status === "booked") return;
    setBusySlotId(slot.id);
    setError(null);
    try {
      await deleteExpertSlot(slot.id);
      onSlotsChanged(slots.filter((s) => s.id !== slot.id));
      setSelectedSlot(null);
      setNotice("Đã xóa khung giờ khỏi lịch.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể xóa khung giờ.");
    } finally {
      setBusySlotId(null);
    }
  };

  const rangeLabel =
    viewMode === "day"
      ? focusedDay.toLocaleDateString("vi-VN", {
          weekday: "long",
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })
      : `${weekDays[0].toLocaleDateString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
        })} – ${weekDays[6].toLocaleDateString("vi-VN", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
        })}`;

  return (
    <Card className="p-5 sm:p-6 space-y-4 overflow-hidden" data-testid="expert-google-calendar">
      {/* Smooth Google Calendar Toolbar */}
      <div className="space-y-3 border-b border-border pb-4">
        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Calendar className="w-4 h-4 text-primary shrink-0" />
              <span>Lịch làm việc &amp; Tham vấn</span>
            </h2>
            <p className="text-xs text-ink-muted">
              Trục giờ trực quan 08:00–20:00 • Bấm trực tiếp dấu + trên ô giờ để tạo khung giờ rảnh (Online 0đ / Online Có phí / Offline), hoặc bấm vào sự kiện để quản lý ngay.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openQuickCreate()}
              className="min-h-[38px] px-3.5 rounded-xl text-xs font-bold bg-primary text-[var(--primary-foreground)] inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Tạo khung giờ</span>
            </button>

            <Link
              href="/professional/availability"
              className="min-h-[38px] px-3 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
            >
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>Quản lý nâng cao</span>
            </Link>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* View Mode Switcher */}
          <div className="inline-flex items-center p-0.5 rounded-xl bg-surface-muted border border-border">
            {(
              [
                { id: "week", label: "Tuần", icon: LayoutGrid },
                { id: "day", label: "Ngày", icon: CalendarDays },
                { id: "agenda", label: "Danh sách", icon: List },
              ] as const
            ).map((m) => {
              const Icon = m.icon;
              const active = viewMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setViewMode(m.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-200 motion-reduce:transition-none ${
                    active
                      ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setWeekOffset(0);
                setDayOffset(0);
              }}
              className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary transition-colors whitespace-nowrap"
            >
              Hôm nay
            </button>

            <div className="inline-flex items-center rounded-xl border border-border bg-surface-muted">
              <button
                type="button"
                aria-label="Khoảng trước"
                onClick={() =>
                  viewMode === "day"
                    ? setDayOffset((d) => d - 1)
                    : setWeekOffset((w) => w - 1)
                }
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-ink-muted hover:text-ink transition-colors"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 sm:px-2.5 text-xs font-semibold text-ink truncate max-w-[165px] sm:max-w-none">
                {rangeLabel}
              </span>
              <button
                type="button"
                aria-label="Khoảng sau"
                onClick={() =>
                  viewMode === "day"
                    ? setDayOffset((d) => d + 1)
                    : setWeekOffset((w) => w + 1)
                }
                className="min-h-[36px] min-w-[36px] flex items-center justify-center text-ink-muted hover:text-ink transition-colors"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3.5 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-primary inline-block" /> Đã có lịch hẹn
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-emerald-500/20 border border-emerald-500/50 inline-block" /> Online • Miễn phí (0đ)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-sky-500/20 border border-sky-500/50 inline-block" /> Online • Có phí
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-amber-500/20 border border-amber-500/50 inline-block" /> Offline • Trực tiếp
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-surface-muted border border-border inline-block" /> Đã khóa bận
        </span>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {/* INLINE GOOGLE-CALENDAR CREATE SLOT DRAWER */}
      {createOpen && (
        <form
          onSubmit={handleSubmitQuickCreate}
          className="rounded-2xl border border-primary/40 bg-surface-muted p-4 sm:p-5 space-y-4 shadow-sm"
          data-testid="calendar-create-slot-form"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
            <h3 className="text-sm font-bold text-ink flex items-center gap-2">
              <Plus className="w-4 h-4 text-primary" />
              <span>Tạo khung giờ mới trực tiếp trên lịch</span>
            </h3>
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="p-1 rounded-lg text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {(
              [
                { k: "single", label: "Một ngày cụ thể" },
                { k: "recurring", label: "Lặp lại hàng tuần" },
              ] as const
            ).map((m) => (
              <button
                key={m.k}
                type="button"
                onClick={() => setCreateMode(m.k)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                  createMode === m.k
                    ? "bg-primary text-[var(--primary-foreground)] border-primary"
                    : "bg-surface text-ink-muted border-border"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          <div>
            <p className="text-xs font-semibold text-ink mb-2">Chọn hình thức & mức phí:</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  {
                    k: "CHAT_FREE",
                    label: "Online • Hỗ trợ nhắn tin (0đ)",
                    activeClass: "border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
                  },
                  {
                    k: "CALL_PAID",
                    label: "Online • Gọi điện tham vấn (Có phí)",
                    activeClass: "border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200",
                  },
                  {
                    k: "OFFLINE_PAID",
                    label: "Offline • Tham vấn trực tiếp (Có phí)",
                    activeClass: "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200",
                  },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.k}
                  type="button"
                  onClick={() => setCreateSessionType(opt.k)}
                  className={`px-3 py-2 rounded-xl text-xs font-bold border text-left transition-colors ${
                    createSessionType === opt.k
                      ? opt.activeClass
                      : "bg-surface text-ink-muted border-border hover:text-ink"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          {createMode === "single" ? (
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Ngày</label>
                <input
                  type="date"
                  value={createDate}
                  onChange={(e) => setCreateDate(e.target.value)}
                  className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Từ giờ</label>
                <input
                  type="number"
                  min={6}
                  max={22}
                  value={createStartHour}
                  onChange={(e) => setCreateStartHour(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Đến giờ</label>
                <input
                  type="number"
                  min={7}
                  max={23}
                  value={createEndHour}
                  onChange={(e) => setCreateEndHour(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-ink-muted mb-1">Thời lượng / slot</label>
                <select
                  value={createDuration}
                  onChange={(e) => setCreateDuration(Number(e.target.value))}
                  className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                >
                  <option value={30}>30 phút</option>
                  <option value={45}>45 phút</option>
                  <option value={60}>60 phút</option>
                </select>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <p className="text-[11px] font-semibold text-ink-muted mb-1.5">Chọn các thứ lặp lại:</p>
                <div className="flex flex-wrap gap-1.5">
                  {DAY_LABELS.map((lbl, idx) => {
                    const active = createWeekdays.includes(idx);
                    const activeColor =
                      createSessionType === "CHAT_FREE"
                        ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                        : createSessionType === "CALL_PAID"
                          ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                          : "bg-amber-600 text-white border-amber-600 shadow-sm";
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() =>
                          setCreateWeekdays((prev) =>
                            prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort()
                          )
                        }
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all ${
                          active
                            ? activeColor
                            : "bg-surface text-ink-muted border-border hover:text-ink"
                        }`}
                      >
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <p className="text-[11px] font-semibold text-ink-muted mb-1.5">
                  Kiểu lặp lại:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {(
                    [
                      {
                        k: "until_changed",
                        label: "Lặp lại đến khi thay đổi",
                        sub: "Tự động mở liên tục 12 tuần tới",
                      },
                      {
                        k: "count_weeks",
                        label: "Lặp lại theo số tuần",
                        sub: "Tùy chỉnh từ 1 đến 12 tuần",
                      },
                      {
                        k: "date_range",
                        label: "Lặp lại theo khoảng ngày",
                        sub: "Chọn rõ từ ngày đến ngày",
                      },
                    ] as const
                  ).map((opt) => {
                    const selected = createRepeatMode === opt.k;
                    return (
                      <button
                        key={opt.k}
                        type="button"
                        onClick={() => setCreateRepeatMode(opt.k)}
                        className={`px-3 py-2 rounded-xl border text-left transition-all ${
                          selected
                            ? "border-primary bg-primary/15 text-primary ring-2 ring-primary/20"
                            : "border-border bg-surface text-ink-muted hover:text-ink"
                        }`}
                      >
                        <p className="text-xs font-bold">{opt.label}</p>
                        <p className="text-[10px] opacity-80">{opt.sub}</p>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">Từ giờ</label>
                  <input
                    type="number"
                    min={6}
                    max={22}
                    value={createStartHour}
                    onChange={(e) => setCreateStartHour(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">Đến giờ</label>
                  <input
                    type="number"
                    min={7}
                    max={23}
                    value={createEndHour}
                    onChange={(e) => setCreateEndHour(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">Thời lượng / slot</label>
                  <select
                    value={createDuration}
                    onChange={(e) => setCreateDuration(Number(e.target.value))}
                    className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                  >
                    <option value={30}>30 phút</option>
                    <option value={45}>45 phút</option>
                    <option value={60}>60 phút</option>
                  </select>
                </div>
              </div>

              {createRepeatMode === "count_weeks" && (
                <div className="max-w-xs">
                  <label className="block text-[11px] font-semibold text-ink-muted mb-1">
                    Số tuần lặp lại (1–12 tuần)
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={12}
                    value={createWeeks}
                    onChange={(e) => setCreateWeeks(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                    className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                  />
                </div>
              )}

              {createRepeatMode === "date_range" && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">Từ ngày</label>
                    <input
                      type="date"
                      value={createStartDate}
                      onChange={(e) => setCreateStartDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-ink-muted mb-1">Đến ngày</label>
                    <input
                      type="date"
                      value={createEndDate}
                      min={createStartDate}
                      onChange={(e) => setCreateEndDate(e.target.value)}
                      className="w-full min-h-[38px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[38px] px-4 rounded-xl text-xs font-semibold border border-border bg-surface text-ink-muted"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creatingSlot}
              className="min-h-[38px] px-4 rounded-xl text-xs font-bold bg-primary text-[var(--primary-foreground)] disabled:opacity-60"
            >
              {creatingSlot ? "Đang tạo..." : "Lưu lên lịch"}
            </button>
          </div>
        </form>
      )}

      {/* AGENDA VIEW */}
      {viewMode === "agenda" ? (
        <div key="agenda" className="space-y-2.5 tab-panel-enter">
          {appointments.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-8">
              Chưa có lịch hẹn nào trong danh sách.
            </p>
          ) : (
            appointments.map((apt) => {
              const isFree = apt.session_type === "CHAT_FREE";
              const isOffline = apt.format === "offline" && !isFree;
              return (
                <button
                  key={apt.id}
                  type="button"
                  onClick={() => openEventDetail(apt)}
                  className="w-full text-left p-4 rounded-2xl bg-surface-muted border border-border hover:border-primary hover:shadow-sm hover:-translate-y-0.5 transition-all duration-200 motion-reduce:transition-none flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-bold text-primary">
                        {formatTimeHHMM(apt.scheduled_at)}
                      </span>
                      <span className="text-sm font-bold text-ink">
                        {apt.client_name || "Khách hàng"}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold border ${
                          isFree
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300"
                            : isOffline
                              ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                              : "bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-300"
                        }`}
                      >
                        {isOffline ? <MapPin className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                        <span>
                          {isFree
                            ? "Online • Miễn phí 0đ"
                            : isOffline
                              ? "Offline • Trực tiếp có phí"
                              : "Online • Tham vấn có phí"}
                        </span>
                      </span>
                    </div>
                    <p className="text-xs text-ink-muted">
                      {apt.scheduled_time || apt.scheduled_at
                        ? formatDateVi((apt.scheduled_time || apt.scheduled_at) as string)
                        : "—"}
                    </p>
                  </div>
                  <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-primary/15 text-primary self-start sm:self-center">
                    {({
                      requested: "Chờ xác nhận",
                      accepted: "Đã xác nhận",
                      confirmed: "Đã xác nhận",
                      in_progress: "Đang diễn ra",
                      completed: "Đã hoàn tất",
                      cancelled: "Đã hủy",
                      declined: "Đã từ chối",
                      expired_no_show: "Hết hạn không tham gia",
                      user_no_show: "Khách vắng mặt",
                      expert_no_show: "Chuyên gia vắng mặt",
                    } as Record<string, string>)[apt.status] || apt.status}
                  </span>
                </button>
              );
            })
          )}
        </div>
      ) : (
        /* ALIGNED TIME-AXIS SCHEDULE GRID (Single scroll container guarantees 1:1 header/body column alignment) */
        <div className="rounded-2xl border border-[var(--border-strong)] bg-surface shadow-xs overflow-hidden">
          <div className="max-h-[70dvh] sm:max-h-[580px] overflow-auto">
            <div className={viewMode === "week" ? "min-w-[820px] w-full" : "min-w-[300px] w-full"}>
              {/* Sticky Day Header Row with Uniform Rounded Weekday+Date Blocks */}
              <div
                className={`grid border-b border-[var(--border-strong)] bg-surface-muted/95 backdrop-blur-sm sticky top-0 z-20 ${
                  viewMode === "week"
                    ? "grid-cols-[64px_repeat(7,minmax(108px,1fr))] sm:grid-cols-[72px_repeat(7,minmax(106px,1fr))]"
                    : "grid-cols-[64px_minmax(0,1fr)] sm:grid-cols-[72px_minmax(0,1fr)]"
                }`}
              >
                <div className="sticky left-0 z-30 p-2 sm:p-2.5 flex items-center justify-center text-[10px] font-extrabold text-ink-muted border-r border-[var(--border-strong)]/80 bg-surface-muted">
                  GIỜ
                </div>
                {activeDays.map((day) => {
                  const isToday = sameLocalDay(day, today);
                  const dayIdx = day.getDay() === 0 ? 6 : day.getDay() - 1;
                  return (
                    <div
                      key={day.toISOString()}
                      className="p-2 border-r last:border-r-0 border-[var(--border-strong)]/70 flex items-center justify-center min-w-0"
                    >
                      <div
                        className={`w-full rounded-xl border px-2 py-1.5 text-center transition-colors ${
                          isToday
                            ? "border-primary bg-primary text-[var(--primary-foreground)] shadow-sm"
                            : "border-[var(--border-strong)]/80 bg-surface text-ink"
                        }`}
                      >
                        <p
                          className={`text-[10px] font-bold uppercase tracking-wide ${
                            isToday ? "text-white/90" : "text-ink-muted"
                          }`}
                        >
                          {DAY_LABELS[dayIdx]}
                        </p>
                        <p className="text-sm font-extrabold leading-tight mt-0.5 tabular-nums">
                          {String(day.getDate()).padStart(2, "0")}/{String(day.getMonth() + 1).padStart(2, "0")}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Hourly Rows (08:00 -> 20:00) sharing exact column template */}
              <div className="divide-y divide-[var(--border-strong)]/60">
                {HOURS.map((hour) => {
                  const isCurrentHour = hour === nowHour;
                  return (
                    <div
                      key={hour}
                      className={`grid min-h-[68px] relative ${
                        viewMode === "week"
                          ? "grid-cols-[64px_repeat(7,minmax(108px,1fr))] sm:grid-cols-[72px_repeat(7,minmax(106px,1fr))]"
                          : "grid-cols-[64px_minmax(0,1fr)] sm:grid-cols-[72px_minmax(0,1fr)]"
                      } ${isCurrentHour ? "bg-primary/5" : ""}`}
                    >
                      <div className="sticky left-0 z-10 px-1.5 sm:px-2 py-2.5 text-[11px] font-bold text-ink-muted text-center border-r border-[var(--border-strong)]/80 bg-surface-muted/95 backdrop-blur-xs select-none tabular-nums">
                        {String(hour).padStart(2, "0")}:00
                      </div>

                      {activeDays.map((day) => {
                        const cellApts = appointments.filter((a) => {
                          if (!a.scheduled_at) return false;
                          const dt = new Date(a.scheduled_at);
                          if (!sameLocalDay(dt, day)) return false;
                          const h = dt.getHours();
                          if (h < 8) return hour === 8;
                          if (h > 20) return hour === 20;
                          return h === hour;
                        });

                        const cellSlots = slots.filter((s) => {
                          if (s.status === "booked") return false;
                          const dt = new Date(s.starts_at);
                          return sameLocalDay(dt, day) && dt.getHours() === hour;
                        });

                        return (
                          <div
                            key={`${day.toISOString()}-${hour}`}
                            className="group relative p-1.5 border-r last:border-r-0 border-[var(--border-strong)]/60 space-y-1 min-w-0 transition-colors hover:bg-surface-muted/45"
                          >
                          {cellApts.map((apt) => {
                            const hasNote = Boolean(
                              apt.summary_shareable || apt.private_notes || apt.follow_up_plan
                            );
                            const isCancelled = apt.status === "cancelled" || apt.status === "declined";
                            const isFree = apt.session_type === "CHAT_FREE";
                            const isOffline = apt.format === "offline" && !isFree;
                            const aptColorCls = isCancelled
                              ? "bg-rose-600/90 text-white border border-rose-700/60 line-through opacity-85"
                              : isFree
                                ? "bg-emerald-600 text-white border border-emerald-700/40"
                                : isOffline
                                  ? "bg-amber-600 text-white border border-amber-700/40"
                                  : "bg-sky-600 text-white border border-sky-700/40";
                            return (
                              <button
                                key={apt.id}
                                type="button"
                                onClick={() => openEventDetail(apt)}
                                className={`w-full text-left px-2 py-1.5 rounded-xl shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 motion-reduce:transition-none space-y-0.5 ${aptColorCls}`}
                              >
                                <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                                  <span className="truncate">
                                    {formatTimeHHMM(apt.scheduled_at)} •{" "}
                                    {isCancelled
                                      ? "Đã hủy"
                                      : isOffline
                                        ? "Offline"
                                        : "Online"}{" "}
                                    {!isCancelled && (isFree ? "• 0đ" : "• Phí")}
                                  </span>
                                  {hasNote && <FileText className="w-3 h-3 shrink-0" />}
                                </div>
                                <p className="text-[11px] font-semibold truncate">
                                  {apt.client_name || "Khách hàng"}
                                </p>
                              </button>
                            );
                          })}

                          {cellSlots.map((slot) => {
                            const isBlocked = slot.status === "blocked";
                            const st = (slot.session_type || "").toUpperCase();
                            const slotStyle = isBlocked
                              ? "bg-surface-muted text-ink-muted border-border line-through hover:border-primary"
                              : st === "CHAT_FREE"
                                ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/40 hover:bg-emerald-500/25"
                                : st === "CALL_PAID"
                                  ? "bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-500/40 hover:bg-sky-500/25"
                                  : "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/40 hover:bg-amber-500/25";
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                disabled={busySlotId === slot.id}
                                onClick={() => {
                                  setSelectedApt(null);
                                  setSelectedSlot(slot);
                                }}
                                className={`w-full text-left px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-1 transition-all duration-150 motion-reduce:transition-none ${slotStyle}`}
                              >
                                <span>{formatTimeHHMM(slot.starts_at)}</span>
                                <span className="truncate">
                                  {isBlocked ? "Bận" : getSlotTypeShortLabel(slot.session_type)}
                                </span>
                              </button>
                            );
                          })}

                          {cellApts.length === 0 && cellSlots.length === 0 && (
                            <button
                              type="button"
                              aria-label={`Thêm khung giờ ${String(hour).padStart(2, "0")}:00`}
                              onClick={() => openQuickCreate(day, hour)}
                              className="opacity-50 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 w-full h-full min-h-[44px] rounded-lg border border-dashed border-primary/40 text-primary text-[10px] font-bold flex items-center justify-center gap-0.5 hover:bg-primary/10 transition-all"
                            >
                              <Plus className="w-3 h-3" />
                              <span>Thêm</span>
                            </button>
                          )}
                        </div>
                      );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* INLINE QUICK SLOT ACTION BAR (Google Calendar Style) */}
      {selectedSlot && (
        <div className="rounded-2xl border border-primary/35 bg-surface-muted p-4 flex flex-wrap items-center justify-between gap-3 shadow-sm">
          <div className="space-y-0.5">
            <p className="text-xs font-bold text-ink">
              Khung giờ{" "}
              {new Date(selectedSlot.starts_at).toLocaleString("vi-VN", {
                weekday: "short",
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}
            </p>
            <p className="text-[11px] text-ink-muted">
              Hiện tại:{" "}
              <strong>
                {selectedSlot.status === "blocked"
                  ? "Đã khóa bận"
                  : getSlotTypeShortLabel(selectedSlot.session_type)}
              </strong>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { k: "CHAT_FREE", label: "Online 0đ" },
                { k: "CALL_PAID", label: "Online Phí" },
                { k: "OFFLINE_PAID", label: "Offline Phí" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.k}
                type="button"
                disabled={busySlotId === selectedSlot.id}
                onClick={() => void handleChangeSlotType(selectedSlot, opt.k)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border ${
                  (selectedSlot.session_type || "OFFLINE_PAID") === opt.k
                    ? "bg-primary text-[var(--primary-foreground)] border-primary"
                    : "bg-surface text-ink border-border hover:border-primary"
                }`}
              >
                {opt.label}
              </button>
            ))}

            <button
              type="button"
              disabled={busySlotId === selectedSlot.id}
              onClick={() => void handleToggleSlotStatus(selectedSlot)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-border bg-surface text-ink inline-flex items-center gap-1 hover:border-primary"
            >
              {selectedSlot.status === "blocked" ? (
                <>
                  <Unlock className="w-3 h-3" /> Mở rảnh
                </>
              ) : (
                <>
                  <Lock className="w-3 h-3" /> Khóa bận
                </>
              )}
            </button>

            <button
              type="button"
              disabled={busySlotId === selectedSlot.id}
              onClick={() => void handleDeleteInlineSlot(selectedSlot)}
              className="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300 inline-flex items-center gap-1"
            >
              <Trash2 className="w-3 h-3" /> Xóa
            </button>

            <button
              type="button"
              aria-label="Đóng thanh quản lý khung giờ"
              onClick={() => setSelectedSlot(null)}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {/* Smooth Slide-In Event Detail & Inline Per-Person Notes Drawer */}
      {selectedApt && (
        <div
          className="calendar-drawer-enter rounded-2xl border border-primary/40 bg-surface-muted p-5 space-y-4 shadow-md"
          data-testid="calendar-event-detail"
        >
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-ink">
                  {selectedApt.client_name || "Khách hàng"} —{" "}
                  {formatTimeHHMM(selectedApt.scheduled_at)}
                </h3>
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border ${
                    selectedApt.session_type === "CHAT_FREE"
                      ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-800 dark:text-emerald-300"
                      : selectedApt.format === "offline"
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                        : "bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-300"
                  }`}
                >
                  {selectedApt.format === "offline" && selectedApt.session_type !== "CHAT_FREE" ? (
                    <MapPin className="w-3 h-3" />
                  ) : (
                    <Video className="w-3 h-3" />
                  )}
                  <span>
                    {selectedApt.session_type === "CHAT_FREE"
                      ? "Online • Miễn phí 0đ"
                      : selectedApt.format === "offline"
                        ? "Offline • Trực tiếp có phí"
                        : "Online • Tham vấn có phí"}
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface text-ink border border-border">
                  {({
                    requested: "Chờ xác nhận",
                    accepted: "Đã xác nhận",
                    confirmed: "Đã xác nhận",
                    in_progress: "Đang diễn ra",
                    completed: "Đã hoàn tất",
                    cancelled: "Đã hủy",
                    declined: "Đã từ chối",
                    expired_no_show: "Hết hạn không tham gia",
                    user_no_show: "Khách vắng mặt",
                    expert_no_show: "Chuyên gia vắng mặt",
                  } as Record<string, string>)[selectedApt.status] || selectedApt.status}
                </span>
              </div>
              {selectedApt.notes && (
                <p className="text-xs text-ink-muted">
                  Chủ đề khách đăng ký: {selectedApt.notes}
                </p>
              )}
              {selectedApt.location_text && (
                <p className="text-xs text-ink-muted">
                  Địa điểm / Link: {selectedApt.location_text}
                </p>
              )}
            </div>
            <button
              type="button"
              aria-label="Đóng chi tiết lịch"
              onClick={() => setSelectedApt(null)}
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {selectedApt.session_type !== "CHAT_FREE" && (
              <Link
                href={`/appointments/${encodeURIComponent(selectedApt.id)}/checkout`}
                className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-primary text-[var(--primary-foreground)] hover:opacity-90 inline-flex items-center gap-1.5 transition-opacity"
              >
                <Clock className="w-3.5 h-3.5" />
                <span>Vào phiên &amp; Escrow</span>
              </Link>
            )}
            <Link
              href={`/consultation-chat?room=${encodeURIComponent(selectedApt.id)}`}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface text-primary border border-primary/40 hover:bg-primary hover:text-white inline-flex items-center gap-1.5 transition-colors"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Nhắn tin với khách hàng</span>
            </Link>
            <Link
              href={`/professional/clients?userId=${encodeURIComponent(selectedApt.user_id)}`}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface text-ink border border-border hover:border-primary inline-flex items-center gap-1.5 transition-colors"
            >
              <UserCheck className="w-3.5 h-3.5 text-primary" />
              <span>Xem chỉ số & phân tích khách hàng</span>
            </Link>
            {(selectedApt.status === "requested" || selectedApt.status === "accepted") && (
              <button
                type="button"
                onClick={() => setCancelFormOpen((prev) => !prev)}
                className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/40 hover:bg-rose-500/20 inline-flex items-center gap-1.5 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{cancelFormOpen ? "Đóng form hủy" : "Hủy lịch hẹn (trước 12h)"}</span>
              </button>
            )}
          </div>

          {selectedApt.cancellation_reason && (
            <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 p-3 text-xs space-y-1">
              <p className="font-bold text-rose-700 dark:text-rose-300">
                Lịch hẹn đã bị hủy — Lý do:
              </p>
              <p className="text-ink">{selectedApt.cancellation_reason}</p>
            </div>
          )}

          {cancelFormOpen && (selectedApt.status === "requested" || selectedApt.status === "accepted") && (
            <form
              onSubmit={handleCancelSelectedApt}
              className="rounded-xl border border-rose-500/40 bg-rose-500/5 p-3.5 space-y-2.5"
            >
              <p className="text-xs font-semibold text-rose-700 dark:text-rose-300">
                Lưu ý: Chuyên gia cần hủy trước giờ hẹn tối thiểu 12 giờ và nêu rõ lý do (AI sẽ kiểm định chất lượng lý do).
              </p>
              <textarea
                rows={2}
                value={cancelReasonDraft}
                onChange={(e) => setCancelReasonDraft(e.target.value)}
                placeholder="Nhập lý do hủy lịch rõ ràng (tối thiểu 10 ký tự) để thông báo tới khách hàng..."
                className="w-full bg-surface border border-rose-500/40 rounded-xl p-2.5 text-xs text-ink focus:outline-none focus:border-rose-500"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setCancelFormOpen(false)}
                  className="min-h-[34px] px-3 rounded-lg text-xs font-semibold border border-border bg-surface text-ink-muted"
                >
                  Giữ lịch
                </button>
                <button
                  type="submit"
                  disabled={cancellingApt}
                  className="min-h-[34px] px-3.5 rounded-lg text-xs font-bold bg-rose-600 text-white disabled:opacity-60"
                >
                  {cancellingApt ? "Đang hủy..." : "Xác nhận hủy lịch"}
                </button>
              </div>
            </form>
          )}

          <form onSubmit={handleSaveInlineNotes} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                Tóm tắt chia sẻ với khách hàng:
              </label>
              <textarea
                rows={2}
                value={summaryDraft}
                onChange={(e) => setSummaryDraft(e.target.value)}
                placeholder="Ghi nhận những điểm tích cực và gợi ý sau buổi trao đổi..."
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-ink focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                Ghi chú riêng tư của chuyên gia (mã hóa, chỉ bạn xem được):
              </label>
              <textarea
                rows={2}
                value={privateDraft}
                onChange={(e) => setPrivateDraft(e.target.value)}
                placeholder="Ghi chú theo dõi tiến trình cá nhân cho buổi gặp kế tiếp..."
                className="w-full bg-surface border border-border rounded-xl p-2.5 text-xs text-ink focus:outline-none focus:border-primary"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink block mb-1">
                Kế hoạch buổi tiếp theo:
              </label>
              <input
                type="text"
                value={followupDraft}
                onChange={(e) => setFollowupDraft(e.target.value)}
                placeholder="VD: Kiểm tra lại nhật ký giấc ngủ sau 1 tuần"
                className="w-full min-h-[40px] bg-surface border border-border rounded-xl px-3 text-xs text-ink focus:outline-none focus:border-primary"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                disabled={savingNotes}
                className="min-h-[40px] px-4 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 hover:opacity-90 transition-opacity"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingNotes ? "Đang lưu..." : "Lưu ghi chú lịch hẹn"}</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </Card>
  );
}
