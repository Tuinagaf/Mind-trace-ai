"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  CalendarClock,
  Plus,
  Trash2,
  Lock,
  Unlock,
  Sun,
  Sunset,
  Moon,
  Video,
  MapPin,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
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

const WEEKDAY_BTNS = [
  { value: 0, label: "Thứ 2" },
  { value: 1, label: "Thứ 3" },
  { value: 2, label: "Thứ 4" },
  { value: 3, label: "Thứ 5" },
  { value: 4, label: "Thứ 6" },
  { value: 5, label: "Thứ 7" },
  { value: 6, label: "Chủ nhật" },
];

const DAY_SHORT_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

type SlotSessionType = "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID";

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function ExpertAvailabilitySection() {
  const [slots, setSlots] = useState<ExpertSlotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Compact creator tab: default "recurring" so existing tests find "Áp dụng lịch cố định" immediately
  const [creatorTab, setCreatorTab] = useState<"recurring" | "single">("recurring");

  // Recurring weekly form (Google Calendar repeat options)
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(11);
  const [repeatMode, setRepeatMode] = useState<RecurringRepeatMode>("until_changed");
  const [weeks, setWeeks] = useState(4);
  const [startDate, setStartDate] = useState(() => toLocalDateKey(new Date()));
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 28);
    return toLocalDateKey(d);
  });
  const [recurringMode, setRecurringMode] = useState<"open" | "blocked">("open");
  const [sessionType, setSessionType] = useState<SlotSessionType>("OFFLINE_PAID");
  const [slotDuration, setSlotDuration] = useState<number>(30);
  const [creatingRecurring, setCreatingRecurring] = useState(false);

  // Single slot form
  const [singleDate, setSingleDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return toLocalDateKey(d);
  });
  const [singleTime, setSingleTime] = useState("14:00");
  const [creatingSingle, setCreatingSingle] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Clean 14-day Date Picker Strip + 4 type filters
  const calendarDays = useMemo(() => {
    const out: Array<{ key: string; dow: string; dayNum: number; month: number }> = [];
    const today = new Date();
    for (let i = 0; i < 14; i += 1) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      out.push({
        key: toLocalDateKey(d),
        dow: DAY_SHORT_VI[d.getDay()],
        dayNum: d.getDate(),
        month: d.getMonth() + 1,
      });
    }
    return out;
  }, []);

  const [selectedDayKey, setSelectedDayKey] = useState(() => toLocalDateKey(new Date()));
  const [listTypeFilter, setListTypeFilter] = useState<
    "all" | "online_free" | "online_paid" | "offline"
  >("all");

  const loadSlots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listMyExpertSlots();
      setSlots(rows);
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không thể tải danh sách khung giờ."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  const slotsByDay = useMemo(() => {
    const map: Record<string, ExpertSlotItem[]> = {};
    for (const s of slots) {
      const key = toLocalDateKey(new Date(s.starts_at));
      if (!map[key]) map[key] = [];
      map[key].push(s);
    }
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
    );
    return map;
  }, [slots]);

  // If today has 0 slots, auto-select the first upcoming day that has slots on initial load
  useEffect(() => {
    if (slots.length === 0) return;
    if ((slotsByDay[selectedDayKey] || []).length > 0) return;
    const firstWithSlots = calendarDays.find((d) => (slotsByDay[d.key] || []).length > 0);
    if (firstWithSlots) {
      setSelectedDayKey(firstWithSlots.key);
    }
  }, [slots.length, slotsByDay, calendarDays, selectedDayKey]);

  const daySlots = useMemo(() => slotsByDay[selectedDayKey] || [], [slotsByDay, selectedDayKey]);

  const dayCounts = useMemo(() => {
    let onlineFree = 0;
    let onlinePaid = 0;
    let offline = 0;
    for (const s of daySlots) {
      const st = (s.session_type || "").toUpperCase();
      if (st === "CHAT_FREE") onlineFree += 1;
      else if (st === "CALL_PAID") onlinePaid += 1;
      else offline += 1;
    }
    return { onlineFree, onlinePaid, offline };
  }, [daySlots]);

  const filteredDaySlots = useMemo(() => {
    if (listTypeFilter === "online_free") {
      return daySlots.filter((s) => s.session_type === "CHAT_FREE");
    }
    if (listTypeFilter === "online_paid") {
      return daySlots.filter((s) => s.session_type === "CALL_PAID");
    }
    if (listTypeFilter === "offline") {
      return daySlots.filter(
        (s) => s.session_type !== "CHAT_FREE" && s.session_type !== "CALL_PAID"
      );
    }
    return daySlots;
  }, [daySlots, listTypeFilter]);

  const periodGroups = useMemo(() => {
    const morning: ExpertSlotItem[] = [];
    const afternoon: ExpertSlotItem[] = [];
    const evening: ExpertSlotItem[] = [];
    for (const s of filteredDaySlots) {
      const h = new Date(s.starts_at).getHours();
      if (h < 12) morning.push(s);
      else if (h < 17) afternoon.push(s);
      else evening.push(s);
    }
    return [
      { id: "morning", label: "Buổi sáng (trước 12:00)", icon: Sun, items: morning },
      { id: "afternoon", label: "Buổi chiều (12:00 – 17:00)", icon: Sunset, items: afternoon },
      { id: "evening", label: "Buổi tối (từ 17:00)", icon: Moon, items: evening },
    ].filter((g) => g.items.length > 0);
  }, [filteredDaySlots]);

  const toggleWeekday = (day: number) => {
    setWeekdays((prev) =>
      prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()
    );
  };

  const handleCreateRecurring = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingRecurring) return;
    if (weekdays.length === 0) {
      setError("Vui lòng chọn ít nhất một thứ trong tuần.");
      return;
    }
    if (repeatMode === "date_range" && endDate < startDate) {
      setError("Ngày kết thúc phải lớn hơn hoặc bằng ngày bắt đầu.");
      return;
    }
    setCreatingRecurring(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createRecurringExpertSlots({
        weekdays,
        start_hour: startHour,
        end_hour: endHour,
        repeat_mode: repeatMode,
        weeks: repeatMode === "count_weeks" ? weeks : undefined,
        start_date: repeatMode === "date_range" ? startDate : undefined,
        end_date: repeatMode === "date_range" ? endDate : undefined,
        status: recurringMode,
        session_type: sessionType,
        duration_minutes: slotDuration,
      });
      setNotice(`Đã tạo ${created.length} khung giờ cố định.`);
      await loadSlots();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tạo lịch cố định.");
    } finally {
      setCreatingRecurring(false);
    }
  };

  const handleCreateSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creatingSingle) return;
    setCreatingSingle(true);
    setError(null);
    setNotice(null);
    try {
      const iso = new Date(`${singleDate}T${singleTime}:00`).toISOString();
      await createSingleExpertSlots([iso], {
        session_type: sessionType,
        duration_minutes: slotDuration,
      });
      setNotice("Đã thêm khung giờ lẻ mới.");
      setSelectedDayKey(singleDate);
      await loadSlots();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể thêm khung giờ lẻ.");
    } finally {
      setCreatingSingle(false);
    }
  };

  const handleToggleSlot = async (slot: ExpertSlotItem) => {
    if (busyId || slot.status === "booked") return;
    setBusyId(slot.id);
    setError(null);
    try {
      const next = slot.status === "blocked" ? "open" : "blocked";
      const updated = await updateExpertSlotStatus(slot.id, next);
      setSlots((prev) => prev.map((s) => (s.id === slot.id ? updated : s)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể cập nhật trạng thái slot.");
    } finally {
      setBusyId(null);
    }
  };

  const handleCycleSlotType = async (slot: ExpertSlotItem, nextType: SlotSessionType) => {
    if (busyId || slot.status === "booked") return;
    setBusyId(slot.id);
    setError(null);
    try {
      const updated = await updateExpertSlotType(slot.id, nextType);
      setSlots((prev) => prev.map((s) => (s.id === slot.id ? updated : s)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể đổi loại khung giờ.");
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteSlot = async (slotId: string) => {
    if (busyId) return;
    setBusyId(slotId);
    setError(null);
    try {
      await deleteExpertSlot(slotId);
      setSlots((prev) => prev.filter((s) => s.id !== slotId));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể xóa khung giờ.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="expert-availability-section">
      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {/* COMPACT TABBED CREATOR */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-primary" />
            <span>Tạo khung giờ làm việc mới</span>
          </h2>
          <div className="grid grid-cols-1 sm:inline-flex rounded-xl bg-surface-muted p-1 border border-border w-full sm:w-auto gap-1 sm:gap-0">
            <button
              type="button"
              onClick={() => setCreatorTab("recurring")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                creatorTab === "recurring"
                  ? "bg-primary text-white"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Lịch cố định hàng tuần
            </button>
            <button
              type="button"
              onClick={() => setCreatorTab("single")}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors ${
                creatorTab === "single"
                  ? "bg-primary text-white"
                  : "text-ink-muted hover:text-ink"
              }`}
            >
              Thêm khung giờ lẻ
            </button>
          </div>
        </div>

        {/* Shared Session Type Selector */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {(
            [
              {
                k: "CHAT_FREE",
                label: "Online • Hỗ trợ nhắn tin (0đ)",
                icon: Video,
                activeCls: "border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200",
              },
              {
                k: "CALL_PAID",
                label: "Online • Gọi điện tham vấn (Có phí)",
                icon: Video,
                activeCls: "border-sky-500 bg-sky-500/15 text-sky-800 dark:text-sky-200",
              },
              {
                k: "OFFLINE_PAID",
                label: "Offline • Tham vấn trực tiếp (Có phí)",
                icon: MapPin,
                activeCls: "border-amber-500 bg-amber-500/15 text-amber-800 dark:text-amber-200",
              },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.k}
                type="button"
                onClick={() => setSessionType(opt.k)}
                className={`min-h-[42px] px-3 rounded-xl text-xs font-bold border inline-flex items-center gap-2 transition-colors ${
                  sessionType === opt.k
                    ? opt.activeCls
                    : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        {creatorTab === "recurring" ? (
          <form onSubmit={handleCreateRecurring} className="space-y-4">
            <div className="flex flex-wrap gap-1.5">
              {WEEKDAY_BTNS.map((d) => {
                const selected = weekdays.includes(d.value);
                const selectedColor =
                  sessionType === "CHAT_FREE"
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-sm"
                    : sessionType === "CALL_PAID"
                      ? "bg-sky-600 text-white border-sky-600 shadow-sm"
                      : "bg-amber-600 text-white border-amber-600 shadow-sm";
                return (
                  <button
                    key={d.value}
                    type="button"
                    onClick={() => toggleWeekday(d.value)}
                    className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-all ${
                      selected
                        ? selectedColor
                        : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                    }`}
                  >
                    {d.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-ink-muted">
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
                      sub: "Chọn số tuần (1–12 tuần)",
                    },
                    {
                      k: "date_range",
                      label: "Lặp lại theo khoảng ngày",
                      sub: "Chọn rõ từ ngày đến ngày",
                    },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => setRepeatMode(opt.k)}
                    className={`px-3 py-2 rounded-xl border text-left transition-all ${
                      repeatMode === opt.k
                        ? "border-primary bg-primary/15 text-primary ring-2 ring-primary/20"
                        : "border-border bg-surface-muted text-ink-muted hover:text-ink"
                    }`}
                  >
                    <p className="text-xs font-bold">{opt.label}</p>
                    <p className="text-[10px] opacity-80">{opt.sub}</p>
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3 items-end">
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">Từ giờ</label>
                <input
                  type="number"
                  min={0}
                  max={23}
                  value={startHour}
                  onChange={(e) => setStartHour(Number(e.target.value))}
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">Đến giờ</label>
                <input
                  type="number"
                  min={1}
                  max={24}
                  value={endHour}
                  onChange={(e) => setEndHour(Number(e.target.value))}
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">Thời lượng</label>
                <select
                  value={slotDuration}
                  onChange={(e) => setSlotDuration(Number(e.target.value))}
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                >
                  <option value={30}>30 phút</option>
                  <option value={45}>45 phút</option>
                  <option value={60}>60 phút</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">Trạng thái</label>
                <select
                  value={recurringMode}
                  onChange={(e) => setRecurringMode(e.target.value === "blocked" ? "blocked" : "open")}
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                >
                  <option value="open">Mở đặt lịch (Rảnh)</option>
                  <option value="blocked">Khóa giờ (Bận)</option>
                </select>
              </div>
            </div>

            {repeatMode === "count_weeks" && (
              <div className="max-w-xs">
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  Số tuần lặp lại (1–12 tuần)
                </label>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={weeks}
                  onChange={(e) => setWeeks(Math.min(12, Math.max(1, Number(e.target.value) || 1)))}
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                />
              </div>
            )}

            {repeatMode === "date_range" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-xs font-semibold text-ink-muted block mb-1">Từ ngày</label>
                  <input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-ink-muted block mb-1">Đến ngày</label>
                  <input
                    type="date"
                    value={endDate}
                    min={startDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                  />
                </div>
              </div>
            )}

            <button
              type="submit"
              disabled={creatingRecurring}
              className="min-h-[42px] px-5 rounded-xl bg-primary text-white text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-60 hover:opacity-90"
            >
              <CalendarClock className="w-4 h-4" />
              <span>{creatingRecurring ? "Đang tạo lịch..." : "Áp dụng lịch cố định"}</span>
            </button>
          </form>
        ) : (
          <form onSubmit={handleCreateSingle} className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">Ngày</label>
              <input
                type="date"
                value={singleDate}
                onChange={(e) => setSingleDate(e.target.value)}
                className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">Giờ bắt đầu</label>
              <input
                type="time"
                value={singleTime}
                onChange={(e) => setSingleTime(e.target.value)}
                className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">Thời lượng</label>
              <select
                value={slotDuration}
                onChange={(e) => setSlotDuration(Number(e.target.value))}
                className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
              >
                <option value={30}>30 phút</option>
                <option value={45}>45 phút</option>
                <option value={60}>60 phút</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={creatingSingle}
              className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-60 hover:opacity-90"
            >
              <Plus className="w-4 h-4" />
              <span>{creatingSingle ? "Đang thêm..." : "Thêm khung giờ"}</span>
            </button>
          </form>
        )}
      </Card>

      {/* CLEAN 14-DAY DATE STRIP + MORNING/AFTERNOON/EVENING SLOT MANAGER */}
      <Card className="p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <div>
            <h2 className="text-base font-bold text-ink">
              Quản lý khung giờ theo ngày ({slots.length} tổng cộng)
            </h2>
            <p className="text-xs text-ink-muted">
              Chọn một ngày bên dưới để xem gọn theo buổi Sáng / Chiều / Tối — không bị rối danh sách dài.
            </p>
          </div>
        </div>

        {/* 14-day Date Picker Strip */}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {calendarDays.map((day) => {
            const active = selectedDayKey === day.key;
            const count = (slotsByDay[day.key] || []).length;
            return (
              <button
                key={day.key}
                type="button"
                onClick={() => setSelectedDayKey(day.key)}
                className={`shrink-0 min-w-[62px] py-2.5 px-2 rounded-2xl border text-center transition-all ${
                  active
                    ? "bg-primary text-white border-primary shadow-sm"
                    : "bg-surface-muted text-ink border-border hover:border-primary/60"
                }`}
              >
                <p className={`text-[10px] font-bold ${active ? "text-white/85" : "text-ink-muted"}`}>
                  {day.dow}
                </p>
                <p className="text-base font-extrabold leading-tight my-0.5">{day.dayNum}</p>
                <span
                  className={`inline-block px-1.5 py-0.5 rounded-full text-[9px] font-bold ${
                    active
                      ? "bg-white/20 text-white"
                      : count > 0
                        ? "bg-primary/15 text-primary"
                        : "text-ink-muted"
                  }`}
                >
                  {count > 0 ? `${count} slot` : "Trống"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Filter Pills for Selected Day */}
        {daySlots.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { k: "all", label: `Tất cả (${daySlots.length})` },
                { k: "online_free", label: `Online • 0đ (${dayCounts.onlineFree})` },
                { k: "online_paid", label: `Online • Có phí (${dayCounts.onlinePaid})` },
                { k: "offline", label: `Offline • Trực tiếp (${dayCounts.offline})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.k}
                type="button"
                onClick={() => setListTypeFilter(tab.k)}
                className={`px-3 py-1.5 rounded-full text-xs font-bold border transition-colors ${
                  listTypeFilter === tab.k
                    ? "bg-primary text-white border-primary"
                    : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        )}

        {loading ? (
          <LoadingSkeleton lines={4} />
        ) : daySlots.length === 0 ? (
          <EmptyState
            title={`Ngày ${selectedDayKey.split("-").reverse().join("/")} chưa có khung giờ`}
            description="Chọn ngày khác ở thanh trên hoặc tạo nhanh khung giờ mới."
          />
        ) : periodGroups.length === 0 ? (
          <p className="text-xs text-ink-muted text-center py-6">
            Không có khung giờ nào thuộc nhóm lọc này trong ngày.
          </p>
        ) : (
          <div className="space-y-4">
            {periodGroups.map((group) => {
              const Icon = group.icon;
              return (
                <div key={group.id} className="space-y-2">
                  <p className="text-xs font-bold text-ink-muted flex items-center gap-1.5">
                    <Icon className="w-3.5 h-3.5 text-primary" />
                    <span>{group.label}</span>
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
                    {group.items.map((slot) => {
                      const isBooked = slot.status === "booked";
                      const isBlocked = slot.status === "blocked";
                      const st = (slot.session_type || "OFFLINE_PAID").toUpperCase();
                      const badgeCls =
                        st === "CHAT_FREE"
                          ? "bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border-emerald-500/35"
                          : st === "CALL_PAID"
                            ? "bg-sky-500/15 text-sky-800 dark:text-sky-200 border-sky-500/35"
                            : "bg-amber-500/15 text-amber-800 dark:text-amber-200 border-amber-500/35";
                      const badgeText =
                        st === "CHAT_FREE"
                          ? "Online • 0đ"
                          : st === "CALL_PAID"
                            ? "Online • Có phí"
                            : "Offline • Trực tiếp";

                      return (
                        <div
                          key={slot.id}
                          className={`p-3 rounded-xl border flex flex-col gap-2 ${
                            isBooked
                              ? "bg-primary/10 border-primary/40"
                              : isBlocked
                                ? "bg-surface-muted border-border opacity-75"
                                : "bg-surface border-border"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-sm font-extrabold text-ink">
                              {new Date(slot.starts_at).toLocaleTimeString("vi-VN", {
                                hour: "2-digit",
                                minute: "2-digit",
                              })}{" "}
                              <span className="text-[11px] font-semibold text-ink-muted">
                                ({slot.duration_minutes}p)
                              </span>
                            </span>
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${badgeCls}`}>
                              {isBooked ? "Đã đặt" : isBlocked ? "Khóa bận" : badgeText}
                            </span>
                          </div>

                          {!isBooked && (
                            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1 border-t border-border/60">
                              <select
                                aria-label="Đổi loại khung giờ"
                                disabled={busyId === slot.id}
                                value={st === "CHAT_FREE" || st === "CALL_PAID" ? st : "OFFLINE_PAID"}
                                onChange={(e) =>
                                  void handleCycleSlotType(slot, e.target.value as SlotSessionType)
                                }
                                className="min-h-[30px] rounded-lg border border-border bg-surface-muted px-2 text-[11px] font-semibold text-ink"
                              >
                                <option value="CHAT_FREE">Online • 0đ</option>
                                <option value="CALL_PAID">Online • Có phí</option>
                                <option value="OFFLINE_PAID">Offline • Trực tiếp</option>
                              </select>

                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  disabled={busyId === slot.id}
                                  onClick={() => void handleToggleSlot(slot)}
                                  className="px-2 py-1 rounded-lg text-[11px] font-semibold border border-border bg-surface-muted text-ink hover:border-primary inline-flex items-center gap-1"
                                >
                                  {isBlocked ? (
                                    <>
                                      <Unlock className="w-3 h-3" /> Mở
                                    </>
                                  ) : (
                                    <>
                                      <Lock className="w-3 h-3" /> Bận
                                    </>
                                  )}
                                </button>
                                <button
                                  type="button"
                                  disabled={busyId === slot.id}
                                  onClick={() => void handleDeleteSlot(slot.id)}
                                  aria-label="Xóa khung giờ"
                                  className="p-1.5 rounded-lg border border-border bg-surface-muted text-ink-muted hover:text-rose-600"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
