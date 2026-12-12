"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CalendarClock, Plus, Trash2, Lock, Unlock, ArrowLeftRight } from "lucide-react";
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

export function ExpertAvailabilitySection() {
  const [slots, setSlots] = useState<ExpertSlotItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Recurring weekly form
  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [startHour, setStartHour] = useState(9);
  const [endHour, setEndHour] = useState(11);
  const [weeks, setWeeks] = useState(2);
  const [recurringMode, setRecurringMode] = useState<"open" | "blocked">("open");
  const [sessionType, setSessionType] = useState<"CHAT_FREE" | "OFFLINE_PAID" | "CALL_PAID">("OFFLINE_PAID");
  const [slotDuration, setSlotDuration] = useState<number>(30);
  const [creatingRecurring, setCreatingRecurring] = useState(false);

  // Single slot form
  const [singleDate, setSingleDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d.toISOString().slice(0, 10);
  });
  const [singleTime, setSingleTime] = useState("14:00");
  const [creatingSingle, setCreatingSingle] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [listTypeFilter, setListTypeFilter] = useState<"all" | "free" | "paid">("all");

  const loadSlots = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listMyExpertSlots();
      setSlots(rows);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể tải danh sách khung giờ."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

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
    setCreatingRecurring(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createRecurringExpertSlots({
        weekdays,
        start_hour: startHour,
        end_hour: endHour,
        weeks,
        status: recurringMode,
        session_type: sessionType,
        duration_minutes: slotDuration,
      });
      setNotice(
        `Đã tạo ${created.length} khung giờ cố định (${
          recurringMode === "open"
            ? sessionType === "CHAT_FREE"
              ? "Hỗ trợ nhắn tin Miễn phí 0đ"
              : "Tham vấn có phí"
            : "Lịch bận"
        }).`
      );
      await loadSlots();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không thể tạo lịch cố định."
      );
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
      setNotice(
        sessionType === "CHAT_FREE"
          ? "Đã thêm khung giờ Hỗ trợ nhắn tin miễn phí (0đ)."
          : "Đã thêm khung giờ Tham vấn có phí mới."
      );
      await loadSlots();
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Không thể thêm khung giờ lẻ."
      );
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
      setError(
        err instanceof ApiError ? err.message : "Không thể cập nhật trạng thái slot."
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSwitchSlotType = async (slot: ExpertSlotItem) => {
    if (busyId || slot.status === "booked") return;
    setBusyId(slot.id);
    setError(null);
    try {
      const nextType = slot.session_type === "CHAT_FREE" ? "OFFLINE_PAID" : "CHAT_FREE";
      const updated = await updateExpertSlotType(slot.id, nextType);
      setSlots((prev) => prev.map((s) => (s.id === slot.id ? updated : s)));
      setNotice(
        nextType === "CHAT_FREE"
          ? "Đã chuyển khung giờ sang Hỗ trợ nhắn tin Miễn phí (0đ)."
          : "Đã chuyển khung giờ sang Tham vấn có phí."
      );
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
      setError(
        err instanceof ApiError ? err.message : "Không thể xóa khung giờ."
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="expert-availability-section">
      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recurring Weekly Schedule */}
        <Card className="p-6 space-y-4">
          <div className="space-y-1 border-b border-border pb-3">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <CalendarClock className="w-4 h-4 text-primary" />
              <span>Thiết lập lịch cố định hàng tuần</span>
            </h2>
            <p className="text-xs text-ink-muted">
              Tự động sinh các khung giờ 30 phút (Rảnh hoặc Bận) lặp lại cho 1–4 tuần tới.
            </p>
          </div>

          <form onSubmit={handleCreateRecurring} className="space-y-4">
            <div>
              <p className="text-xs font-semibold text-ink mb-2">Chọn các thứ:</p>
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAY_BTNS.map((d) => {
                  const selected = weekdays.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      onClick={() => toggleWeekday(d.value)}
                      className={`min-h-[36px] px-3 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                        selected
                          ? "bg-primary text-white border-primary"
                          : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                      }`}
                    >
                      {d.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  Từ giờ
                </label>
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
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  Đến giờ
                </label>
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
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  Số tuần
                </label>
                <select
                  value={weeks}
                  onChange={(e) => setWeeks(Number(e.target.value))}
                  className="w-full min-h-[40px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                >
                  <option value={1}>1 tuần</option>
                  <option value={2}>2 tuần</option>
                  <option value={3}>3 tuần</option>
                  <option value={4}>4 tuần</option>
                </select>
              </div>
            </div>

            {/* PR 1: 2-type Session Toggle (Hỗ trợ nhắn tin 0đ vs Tham vấn có phí) */}
            <div className="space-y-2 rounded-2xl border border-border bg-surface-muted/50 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-ink">Loại hình khung giờ:</p>
                <select
                  value={slotDuration}
                  onChange={(e) => setSlotDuration(Number(e.target.value))}
                  className="min-h-[34px] rounded-lg border border-border bg-surface px-2.5 text-xs font-semibold text-ink"
                >
                  <option value={15}>15 phút / slot</option>
                  <option value={30}>30 phút / slot (mặc định)</option>
                  <option value={45}>45 phút / slot</option>
                  <option value={60}>60 phút / slot</option>
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                {(
                  [
                    { k: "CHAT_FREE", label: "Hỗ trợ nhắn tin (0đ)" },
                    { k: "OFFLINE_PAID", label: "Tham vấn trực tiếp (Có phí)" },
                    { k: "CALL_PAID", label: "Gọi điện tham vấn (Có phí)" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.k}
                    type="button"
                    onClick={() => setSessionType(opt.k)}
                    className={`min-h-[38px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                      sessionType === opt.k
                        ? "bg-primary text-white border-primary"
                        : "bg-surface text-ink-muted border-border hover:border-primary"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setRecurringMode("open")}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border ${
                  recurringMode === "open"
                    ? "bg-primary/15 text-primary border-primary/50"
                    : "bg-surface-muted text-ink-muted border-border"
                }`}
              >
                Mở lịch rảnh (cho khách đặt)
              </button>
              <button
                type="button"
                onClick={() => setRecurringMode("blocked")}
                className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold border ${
                  recurringMode === "blocked"
                    ? "bg-accent/15 text-accent border-accent/50"
                    : "bg-surface-muted text-ink-muted border-border"
                }`}
              >
                Đánh dấu lịch bận cố định
              </button>
            </div>

            <button
              type="submit"
              disabled={creatingRecurring}
              className="min-h-[42px] w-full rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-60"
            >
              {creatingRecurring ? "Đang tạo khung giờ..." : "Áp dụng lịch cố định"}
            </button>
          </form>
        </Card>

        {/* Single Slot Picker */}
        <Card className="p-6 space-y-4">
          <div className="space-y-1 border-b border-border pb-3">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <Plus className="w-4 h-4 text-primary" />
              <span>Thêm khung giờ rảnh lẻ (30 phút)</span>
            </h2>
            <p className="text-xs text-ink-muted">
              Mở thêm một khung giờ cụ thể ngoài lịch cố định hàng tuần.
            </p>
          </div>

          <form onSubmit={handleCreateSingle} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  Ngày
                </label>
                <input
                  type="date"
                  value={singleDate}
                  onChange={(e) => setSingleDate(e.target.value)}
                  className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                />
              </div>
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  Giờ bắt đầu (mốc :00 hoặc :30)
                </label>
                <select
                  value={singleTime}
                  onChange={(e) => setSingleTime(e.target.value)}
                  className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
                >
                  {Array.from({ length: 28 }, (_, idx) => {
                    const h = 7 + Math.floor(idx / 2);
                    const m = idx % 2 === 0 ? "00" : "30";
                    const val = `${String(h).padStart(2, "0")}:${m}`;
                    return (
                      <option key={val} value={val}>
                        {val}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={creatingSingle}
              className="min-h-[42px] w-full rounded-xl bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white text-xs font-semibold disabled:opacity-60 transition-colors motion-reduce:transition-none"
            >
              {creatingSingle ? "Đang thêm..." : "Thêm khung giờ rảnh"}
            </button>
          </form>
        </Card>
      </div>

      {/* Current Slots List with Clear Free vs Paid Separation */}
      {(() => {
        const freeSlots = slots.filter((s) => s.session_type === "CHAT_FREE");
        const paidSlots = slots.filter((s) => s.session_type !== "CHAT_FREE");
        const filteredSlots =
          listTypeFilter === "free"
            ? freeSlots
            : listTypeFilter === "paid"
            ? paidSlots
            : slots;
        return (
          <Card className="p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
              <div>
                <h3 className="text-sm font-bold text-ink">
                  Danh sách khung giờ đã mở ({slots.length})
                </h3>
                <p className="text-xs text-ink-muted mt-0.5">
                  Miễn phí (0đ): <strong className="text-primary">{freeSlots.length}</strong> • Có phí:{" "}
                  <strong className="text-ink">{paidSlots.length}</strong> — Bấm nút{" "}
                  <strong>0đ ↔ Có phí</strong> để đổi loại khung giờ chưa đặt.
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { k: "all", label: `Tất cả (${slots.length})` },
                    { k: "free", label: `Miễn phí 0đ (${freeSlots.length})` },
                    { k: "paid", label: `Có phí (${paidSlots.length})` },
                  ] as const
                ).map((f) => (
                  <button
                    key={f.k}
                    type="button"
                    onClick={() => setListTypeFilter(f.k)}
                    className={`min-h-[34px] px-3 rounded-xl text-xs font-bold border transition-colors ${
                      listTypeFilter === f.k
                        ? "bg-primary text-white border-primary"
                        : "bg-surface-muted text-ink-muted border-border hover:border-primary"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {loading ? (
              <LoadingSkeleton lines={4} />
            ) : filteredSlots.length === 0 ? (
              <EmptyState
                title="Chưa có khung giờ nào trong mục này"
                description="Hãy tạo lịch cố định hàng tuần hoặc thêm khung giờ rảnh lẻ ở trên."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                {filteredSlots.map((slot) => {
                  const dt = new Date(slot.starts_at);
                  const label = Number.isNaN(dt.getTime())
                    ? slot.starts_at
                    : dt.toLocaleString("vi-VN", {
                        weekday: "short",
                        day: "2-digit",
                        month: "2-digit",
                        hour: "2-digit",
                        minute: "2-digit",
                      });
                  const isBooked = slot.status === "booked";
                  const isBlocked = slot.status === "blocked";
                  const isFree = slot.session_type === "CHAT_FREE";
                  const typeLabel = isFree
                    ? "Miễn phí • Nhắn tin (0đ)"
                    : slot.session_type === "CALL_PAID"
                    ? `Có phí • Gọi điện${slot.price_vnd ? ` (${slot.price_vnd.toLocaleString("vi-VN")}đ)` : ""}`
                    : `Có phí • Trực tiếp${slot.price_vnd ? ` (${slot.price_vnd.toLocaleString("vi-VN")}đ)` : ""}`;
                  return (
                    <div
                      key={slot.id}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 ${
                        isFree
                          ? "bg-primary/5 border-primary/30"
                          : "bg-surface-muted border-border"
                      }`}
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-xs font-bold text-ink truncate">
                          {label} ({slot.duration_minutes}p)
                        </p>
                        <div className="flex flex-wrap items-center gap-1">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              isFree
                                ? "bg-primary text-white"
                                : "bg-surface text-ink border border-border"
                            }`}
                          >
                            {typeLabel}
                          </span>
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              isBooked
                                ? "bg-primary/20 text-primary"
                                : isBlocked
                                ? "bg-surface text-ink-muted border border-border"
                                : "bg-primary/15 text-primary"
                            }`}
                          >
                            {isBooked ? "Đã đặt" : isBlocked ? "Lịch bận" : "Đang rảnh"}
                          </span>
                        </div>
                      </div>

                      {!isBooked && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={busyId === slot.id}
                            onClick={() => void handleSwitchSlotType(slot)}
                            title={isFree ? "Đổi sang Lịch có phí" : "Đổi sang Miễn phí (0đ)"}
                            className="min-h-[34px] px-2 flex items-center justify-center gap-1 rounded-lg bg-surface border border-border text-[10px] font-bold text-ink hover:text-primary hover:border-primary"
                          >
                            <ArrowLeftRight className="w-3 h-3" />
                            <span>{isFree ? "Có phí" : "0đ"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={busyId === slot.id}
                            onClick={() => handleToggleSlot(slot)}
                            title={isBlocked ? "Mở lại lịch rảnh" : "Đánh dấu bận"}
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-surface border border-border text-ink-muted hover:text-primary hover:border-primary"
                          >
                            {isBlocked ? (
                              <Unlock className="w-3.5 h-3.5" />
                            ) : (
                              <Lock className="w-3.5 h-3.5" />
                            )}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === slot.id}
                            onClick={() => handleDeleteSlot(slot.id)}
                            title="Xóa khung giờ"
                            className="min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg bg-surface border border-border text-ink-muted hover:text-accent hover:border-accent"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </Card>
        );
      })()}
    </div>
  );
}
