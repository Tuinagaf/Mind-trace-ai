"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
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
  upsertAppointmentNotes,
  type ProAppointmentItem,
} from "@/lib/appointmentsApi";
import {
  updateExpertSlotStatus,
  type ExpertSlotItem,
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

function formatTimeHHMM(iso: string | null | undefined): string {
  if (!iso) return "--:--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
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
  const [summaryDraft, setSummaryDraft] = useState("");
  const [privateDraft, setPrivateDraft] = useState("");
  const [followupDraft, setFollowupDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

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

  const openEventDetail = (apt: CalendarAppointmentItem) => {
    setSelectedApt(apt);
    setSummaryDraft(apt.summary_shareable || "");
    setPrivateDraft(apt.private_notes || "");
    setFollowupDraft(apt.follow_up_plan || "");
    setNotice(null);
    setError(null);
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

  const handleToggleSlot = async (slot: ExpertSlotItem) => {
    if (busySlotId || slot.status === "booked") return;
    const nextStatus = slot.status === "blocked" ? "open" : "blocked";
    setBusySlotId(slot.id);
    setError(null);
    try {
      const updated = await updateExpertSlotStatus(slot.id, nextStatus);
      onSlotsChanged(slots.map((s) => (s.id === slot.id ? updated : s)));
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
      <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Calendar className="w-4 h-4 text-primary" />
            <span>Lịch làm việc & Tham vấn (Google Calendar View)</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Trục giờ trực quan 08:00–20:00 • Chạm vào sự kiện để mở bảng ghi chú mượt bên phải, chạm vào ô rảnh để khóa bận nhanh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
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
                      ? "bg-primary text-white shadow-sm"
                      : "text-ink-muted hover:text-ink"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => {
              setWeekOffset(0);
              setDayOffset(0);
            }}
            className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary transition-colors"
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
            <span className="px-2.5 text-xs font-semibold text-ink whitespace-nowrap">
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

          <Link
            href="/professional/availability"
            className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-primary text-white inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Lịch rảnh / Cố định</span>
          </Link>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-primary inline-block" /> Đã đặt lịch hẹn
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-primary/15 border border-primary/50 inline-block" /> Rảnh — Miễn phí (0đ)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-surface-raised border border-strong inline-block" /> Rảnh — Có phí
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded-md bg-surface-muted border border-border inline-block" /> Lịch bận (chạm để mở lại)
        </span>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {/* AGENDA VIEW */}
      {viewMode === "agenda" ? (
        <div key="agenda" className="space-y-2.5 tab-panel-enter">
          {appointments.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-8">
              Chưa có lịch hẹn nào trong danh sách.
            </p>
          ) : (
            appointments.map((apt) => {
              const isOffline = apt.format === "offline";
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
                        isOffline
                          ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                          : "bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-300"
                      }`}
                    >
                      {isOffline ? <MapPin className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                      <span>{isOffline ? "Offline • Trực tiếp" : "Online • Trực tuyến"}</span>
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted">
                    {apt.scheduled_time || apt.scheduled_at} •{" "}
                    {apt.session_type === "CHAT_FREE" ? "Miễn phí (0đ • Nhắn tin)" : "Có phí • Tham vấn 1-1"}
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[10px] font-semibold bg-primary/15 text-primary self-start sm:self-center">
                  {apt.status}
                </span>
              </button>
              );
            })
          )}
        </div>
      ) : (
        /* SMOOTH TIME-AXIS GOOGLE CALENDAR GRID (Week or Day) */
        <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
          <div className={viewMode === "week" ? "min-w-[780px]" : "min-w-[320px]"}>
            {/* Sticky Day Header Row */}
            <div
              className={`grid border-b border-border bg-surface-muted/70 sticky top-0 z-10 ${
                viewMode === "week" ? "grid-cols-[64px_repeat(7,minmax(0,1fr))]" : "grid-cols-[64px_1fr]"
              }`}
            >
              <div className="p-2.5 text-[10px] font-bold text-ink-muted text-center border-r border-border">
                GIỜ
              </div>
              {activeDays.map((day) => {
                const isToday = sameLocalDay(day, today);
                const dayIdx = day.getDay() === 0 ? 6 : day.getDay() - 1;
                return (
                  <div
                    key={day.toISOString()}
                    className={`p-2.5 text-center border-r last:border-r-0 border-border ${
                      isToday ? "bg-primary/10" : ""
                    }`}
                  >
                    <p className="text-[10px] font-bold text-ink-muted uppercase">
                      {DAY_LABELS[dayIdx]}
                    </p>
                    <span
                      className={`mt-1 inline-flex items-center justify-center w-7 h-7 rounded-full text-xs font-extrabold ${
                        isToday ? "bg-primary text-white shadow-sm" : "text-ink"
                      }`}
                    >
                      {day.getDate()}
                    </span>
                  </div>
                );
              })}
            </div>

            {/* Hourly Rows (08:00 -> 20:00) */}
            <div className="max-h-[540px] overflow-y-auto divide-y divide-border/60">
              {HOURS.map((hour) => {
                const isCurrentHour = hour === nowHour;
                return (
                  <div
                    key={hour}
                    className={`grid min-h-[62px] relative ${
                      viewMode === "week" ? "grid-cols-[64px_repeat(7,minmax(0,1fr))]" : "grid-cols-[64px_1fr]"
                    } ${isCurrentHour ? "bg-primary/5" : ""}`}
                  >
                    <div className="px-2 py-2 text-[11px] font-semibold text-ink-muted text-right border-r border-border/70 select-none">
                      {String(hour).padStart(2, "0")}:00
                    </div>

                    {activeDays.map((day) => {
                      const cellApts = appointments.filter((a) => {
                        if (!a.scheduled_at) return false;
                        const dt = new Date(a.scheduled_at);
                        if (!sameLocalDay(dt, day)) return false;
                        const h = dt.getHours();
                        // Bucket appointments outside 08-20 into nearest boundary row so nothing is ever hidden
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
                          className="p-1 border-r last:border-r-0 border-border/50 space-y-1 transition-colors hover:bg-surface-muted/40"
                        >
                          {cellApts.map((apt) => {
                            const hasNote = Boolean(
                              apt.summary_shareable || apt.private_notes || apt.follow_up_plan
                            );
                            return (
                              <button
                                key={apt.id}
                                type="button"
                                onClick={() => openEventDetail(apt)}
                                className="w-full text-left px-2 py-1.5 rounded-xl bg-primary text-white shadow-sm hover:-translate-y-0.5 hover:shadow-md transition-all duration-200 motion-reduce:transition-none space-y-0.5"
                              >
                                <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                                  <span className="truncate">
                                    {formatTimeHHMM(apt.scheduled_at)} •{" "}
                                    {apt.format === "offline" ? "Offline" : "Online"} •{" "}
                                    {apt.session_type === "CHAT_FREE" ? "0đ" : "Phí"}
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
                            const isFree = slot.session_type === "CHAT_FREE";
                            return (
                              <button
                                key={slot.id}
                                type="button"
                                disabled={busySlotId === slot.id}
                                onClick={() => handleToggleSlot(slot)}
                                className={`w-full text-left px-2 py-1 rounded-lg border text-[10px] font-semibold flex items-center justify-between gap-1 transition-all duration-150 motion-reduce:transition-none ${
                                  isBlocked
                                    ? "bg-surface-muted text-ink-muted border-border line-through hover:border-primary"
                                    : isFree
                                    ? "bg-primary/15 text-primary border-primary/40 hover:bg-primary/25 hover:-translate-y-0.5"
                                    : "bg-surface-raised text-ink border-strong hover:border-primary hover:-translate-y-0.5"
                                }`}
                              >
                                <span>{formatTimeHHMM(slot.starts_at)}</span>
                                <span className="truncate">
                                  {isBlocked ? "Bận" : isFree ? "Miễn phí 0đ" : "Có phí"}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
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
                    selectedApt.format === "offline"
                      ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                      : "bg-sky-500/15 border-sky-500/40 text-sky-800 dark:text-sky-300"
                  }`}
                >
                  {selectedApt.format === "offline" ? (
                    <MapPin className="w-3 h-3" />
                  ) : (
                    <Video className="w-3 h-3" />
                  )}
                  <span>
                    {selectedApt.format === "offline" ? "Trực tiếp (Offline)" : "Trực tuyến (Online)"}
                  </span>
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary border border-primary/30">
                  {selectedApt.session_type === "CHAT_FREE" ? "Miễn phí (0đ)" : "Có phí"}
                </span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface text-ink border border-border">
                  {selectedApt.status}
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
            <Link
              href="/professional/messages"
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
          </div>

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
                className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60 hover:opacity-90 transition-opacity"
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
