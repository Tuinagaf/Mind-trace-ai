"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileText,
  MessageSquare,
  UserCheck,
  X,
  Save,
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

const DAY_LABELS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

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
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedApt, setSelectedApt] = useState<CalendarAppointmentItem | null>(
    null
  );
  const [summaryDraft, setSummaryDraft] = useState("");
  const [privateDraft, setPrivateDraft] = useState("");
  const [followupDraft, setFollowupDraft] = useState("");
  const [savingNotes, setSavingNotes] = useState(false);
  const [busySlotId, setBusySlotId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const weekDays = useMemo(() => {
    const monday = getStartOfWeekMonday(new Date());
    monday.setDate(monday.getDate() + weekOffset * 7);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      return d;
    });
  }, [weekOffset]);

  const today = useMemo(() => new Date(), []);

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

  const rangeLabel = `${weekDays[0].toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
  })} – ${weekDays[6].toLocaleDateString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })}`;

  return (
    <Card className="p-5 sm:p-6 space-y-4" data-testid="expert-google-calendar">
      {/* Calendar Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-0.5">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Calendar className="w-4 h-4 text-primary" />
            <span>Lịch làm việc & Tham vấn (Tuần)</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Bấm vào từng lịch hẹn để xem & sửa ghi chú cá nhân; bấm vào khung giờ rảnh để khóa bận nhanh.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setWeekOffset(0)}
            className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-surface-muted text-ink border border-border hover:border-primary"
          >
            Hôm nay
          </button>
          <div className="inline-flex items-center rounded-xl border border-border bg-surface-muted">
            <button
              type="button"
              aria-label="Tuần trước"
              onClick={() => setWeekOffset((w) => w - 1)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center text-ink-muted hover:text-ink"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-2.5 text-xs font-semibold text-ink">
              {rangeLabel}
            </span>
            <button
              type="button"
              aria-label="Tuần sau"
              onClick={() => setWeekOffset((w) => w + 1)}
              className="min-h-[36px] min-w-[36px] flex items-center justify-center text-ink-muted hover:text-ink"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
          <Link
            href="/professional/availability"
            className="min-h-[36px] px-3 rounded-xl text-xs font-semibold bg-primary text-white inline-flex items-center gap-1.5 hover:opacity-90"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Thiết lập lịch rảnh/cố định</span>
          </Link>
        </div>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-4 text-[11px] text-ink-muted">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-primary inline-block" /> Đã đặt lịch hẹn
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-primary/15 border border-primary/40 inline-block" /> Khung giờ rảnh (bấm để khóa bận)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-3 h-3 rounded bg-surface-muted border border-border inline-block" /> Lịch bận (bấm để mở lại)
        </span>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {/* 7-Day Google Calendar Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-7 gap-2.5">
        {weekDays.map((day, idx) => {
          const isToday = sameLocalDay(day, today);
          const dayApts = appointments
            .filter((a) => {
              if (!a.scheduled_at) return false;
              return sameLocalDay(new Date(a.scheduled_at), day);
            })
            .sort((a, b) =>
              (a.scheduled_at || "").localeCompare(b.scheduled_at || "")
            );

          const daySlots = slots
            .filter((s) => s.status !== "booked" && sameLocalDay(new Date(s.starts_at), day))
            .sort((a, b) => a.starts_at.localeCompare(b.starts_at));

          return (
            <div
              key={day.toISOString()}
              className={`rounded-xl border p-2.5 min-h-[210px] flex flex-col gap-2 ${
                isToday
                  ? "bg-primary/5 border-primary/50"
                  : "bg-surface border-border"
              }`}
            >
              <div className="flex items-center justify-between border-b border-border pb-1.5">
                <span className="text-[11px] font-bold text-ink-muted">
                  {DAY_LABELS[idx]}
                </span>
                <span
                  className={`text-xs font-bold px-2 py-0.5 rounded-full ${
                    isToday
                      ? "bg-primary text-white"
                      : "text-ink bg-surface-muted"
                  }`}
                >
                  {day.getDate()}/{day.getMonth() + 1}
                </span>
              </div>

              <div className="space-y-1.5 flex-1">
                {dayApts.map((apt) => {
                  const hasNote = Boolean(
                    apt.summary_shareable || apt.private_notes || apt.follow_up_plan
                  );
                  return (
                    <button
                      key={apt.id}
                      type="button"
                      onClick={() => openEventDetail(apt)}
                      className="w-full text-left p-2 rounded-lg bg-primary text-white hover:opacity-95 transition-opacity motion-reduce:transition-none space-y-0.5"
                    >
                      <div className="flex items-center justify-between gap-1 text-[10px] font-bold">
                        <span>{formatTimeHHMM(apt.scheduled_at)}</span>
                        {hasNote && <FileText className="w-3 h-3 shrink-0" />}
                      </div>
                      <p className="text-[11px] font-semibold truncate">
                        {apt.client_name || "Khách hàng"}
                      </p>
                    </button>
                  );
                })}

                {daySlots.map((slot) => {
                  const isBlocked = slot.status === "blocked";
                  return (
                    <button
                      key={slot.id}
                      type="button"
                      disabled={busySlotId === slot.id}
                      onClick={() => handleToggleSlot(slot)}
                      className={`w-full text-left px-2 py-1.5 rounded-lg border text-[11px] font-medium flex items-center justify-between transition-colors motion-reduce:transition-none ${
                        isBlocked
                          ? "bg-surface-muted text-ink-muted border-border line-through"
                          : "bg-primary/10 text-primary border-primary/30 hover:bg-primary/20"
                      }`}
                    >
                      <span>{formatTimeHHMM(slot.starts_at)}</span>
                      <span className="text-[10px]">
                        {isBlocked ? "Bận" : "Rảnh"}
                      </span>
                    </button>
                  );
                })}

                {dayApts.length === 0 && daySlots.length === 0 && (
                  <p className="text-[10px] text-ink-muted text-center py-6">
                    Chưa có lịch
                  </p>
                )}
              </div>
            </div>
          );
        })}
      </div>

      {/* Selected Event Popover / Detail Panel with Inline Per-Person Notes */}
      {selectedApt && (
        <div
          className="rounded-2xl border border-primary/40 bg-surface-muted p-5 space-y-4"
          data-testid="calendar-event-detail"
        >
          <div className="flex items-start justify-between gap-3 border-b border-border pb-3">
            <div className="space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-sm font-bold text-ink">
                  {selectedApt.client_name || "Khách hàng"} —{" "}
                  {formatTimeHHMM(selectedApt.scheduled_at)}
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary border border-primary/30">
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
              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              href="/professional/messages"
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface text-primary border border-primary/40 hover:bg-primary hover:text-white inline-flex items-center gap-1.5"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span>Nhắn tin với khách hàng</span>
            </Link>
            <Link
              href={`/professional/clients?userId=${encodeURIComponent(selectedApt.user_id)}`}
              className="min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold bg-surface text-ink border border-border hover:border-primary inline-flex items-center gap-1.5"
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
                className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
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
