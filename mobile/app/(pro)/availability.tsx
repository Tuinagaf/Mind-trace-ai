import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  CalendarOff,
  CalendarPlus,
  Clock,
  Lock,
  Plus,
  Trash2,
  Unlock,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useResponsive } from "@/utils/responsive";

const WEEKDAYS = [
  { id: 0, label: "T2" },
  { id: 1, label: "T3" },
  { id: 2, label: "T4" },
  { id: 3, label: "T5" },
  { id: 4, label: "T6" },
  { id: 5, label: "T7" },
  { id: 6, label: "CN" },
];

const DAY_NAMES_VI = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];

function toLocalDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function ProAvailabilityScreen() {
  const { colors } = useTheme();
  const { fs, isCompact } = useResponsive();
  const qc = useQueryClient();
  const { showToast } = useToast();

  // 14-day horizontal calendar strip
  const calendarDays = useMemo(() => {
    const out: Array<{ key: string; date: Date; dow: string; dayNum: number; month: number }> = [];
    const today = new Date();
    for (let i = 0; i < 14; i++) {
      const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
      out.push({
        key: toLocalDateKey(d),
        date: d,
        dow: DAY_NAMES_VI[d.getDay()],
        dayNum: d.getDate(),
        month: d.getMonth() + 1,
      });
    }
    return out;
  }, []);

  const [selectedDayKey, setSelectedDayKey] = useState(calendarDays[0].key);
  const [slotTypeFilter, setSlotTypeFilter] = useState<"all" | "online_free" | "online_paid" | "offline">("all");
  const [recurringOpen, setRecurringOpen] = useState(false);
  const [daysOffOpen, setDaysOffOpen] = useState(false);

  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [startHour, setStartHour] = useState("9");
  const [endHour, setEndHour] = useState("17");
  const [repeatMode, setRepeatMode] = useState<"until_changed" | "count_weeks" | "date_range">("until_changed");
  const [weeks, setWeeks] = useState("4");
  const [startDate, setStartDate] = useState(() => toLocalDateKey(new Date()));
  const [endDate, setEndDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 28);
    return toLocalDateKey(d);
  });
  const [slotMode, setSlotMode] = useState<"open" | "blocked">("open");
  const [sessionType, setSessionType] = useState<"CHAT_FREE" | "OFFLINE_PAID" | "CALL_PAID">("OFFLINE_PAID");
  const [slotDuration, setSlotDuration] = useState<number>(30);
  const [daysOffText, setDaysOffText] = useState("");
  const [daysOffReason, setDaysOffReason] = useState("");

  const slotsQ = useQuery({
    queryKey: ["pro-slots"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/slots");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const daysOffQ = useQuery({
    queryKey: ["pro-days-off"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/days-off");
      if (Array.isArray(res?.days_off)) setDaysOffText(res.days_off.join(", "));
      if (res?.reason) setDaysOffReason(res.reason);
      return res;
    },
  });

  const genRecurringMut = useMutation({
    mutationFn: async () =>
      api.post("/professionals/me/slots/recurring", {
        weekdays,
        start_hour: Number(startHour) || 9,
        end_hour: Number(endHour) || 17,
        repeat_mode: repeatMode,
        weeks: repeatMode === "count_weeks" ? Math.min(12, Math.max(1, Number(weeks) || 4)) : undefined,
        start_date: repeatMode === "date_range" ? startDate.trim() : undefined,
        end_date: repeatMode === "date_range" ? endDate.trim() : undefined,
        status: slotMode,
        session_type: sessionType,
        duration_minutes: slotDuration,
        tz_offset_hours: 7,
      }),
    onSuccess: () => {
      setRecurringOpen(false);
      qc.invalidateQueries({ queryKey: ["pro-slots"] });
      showToast({
        title:
          sessionType === "CHAT_FREE"
            ? "Đã tạo lịch Hỗ trợ nhắn tin (0đ)!"
            : "Đã tạo lịch Tham vấn có phí!",
        body: slotMode === "open" ? "Khách hàng có thể đặt lịch ngay." : "Đã khóa khung giờ bận.",
        variant: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Kiểm tra lại giờ bắt đầu/kết thúc."),
  });

  const toggleSlotMut = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      api.patch(`/professionals/me/slots/${id}`, { status: nextStatus }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pro-slots"] }),
  });

  const switchSlotTypeMut = useMutation({
    mutationFn: async ({
      id,
      sessionType: nextType,
    }: {
      id: string;
      sessionType: "CHAT_FREE" | "CALL_PAID" | "OFFLINE_PAID";
    }) => api.patch(`/professionals/me/slots/${id}`, { session_type: nextType }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["pro-slots"] });
      showToast({
        title:
          vars.sessionType === "CHAT_FREE"
            ? "Đã đổi sang Online • Miễn phí (0đ)"
            : vars.sessionType === "CALL_PAID"
              ? "Đã đổi sang Online • Gọi điện có phí"
              : "Đã đổi sang Offline • Trực tiếp có phí",
        variant: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể đổi loại khung giờ."),
  });

  const delSlotMut = useMutation({
    mutationFn: async (id: string) => api.delete(`/professionals/me/slots/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pro-slots"] });
      showToast({ title: "Đã xóa khung giờ", variant: "info" });
    },
  });

  const saveDaysOffMut = useMutation({
    mutationFn: async () => {
      const list = daysOffText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return api.put("/professionals/me/days-off", {
        days_off: list,
        reason: daysOffReason.trim() || undefined,
      });
    },
    onSuccess: () => {
      setDaysOffOpen(false);
      qc.invalidateQueries({ queryKey: ["pro-days-off"] });
      showToast({ title: "Đã lưu lịch ngày nghỉ!", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Nhập ngày dạng YYYY-MM-DD."),
  });

  const toggleDay = (d: number) => {
    setWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const allSlots: any[] = slotsQ.data || [];
  const slotsByDay = useMemo(() => {
    const map: Record<string, any[]> = {};
    allSlots.forEach((s) => {
      const k = toLocalDateKey(new Date(s.starts_at));
      if (!map[k]) map[k] = [];
      map[k].push(s);
    });
    Object.values(map).forEach((arr) =>
      arr.sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime())
    );
    return map;
  }, [allSlots]);

  const daySlots = slotsByDay[selectedDayKey] || [];
  const dayOnlineFreeCount = daySlots.filter((s) => s.session_type === "CHAT_FREE").length;
  const dayOnlinePaidCount = daySlots.filter((s) => s.session_type === "CALL_PAID").length;
  const dayOfflineCount = daySlots.filter(
    (s) => s.session_type !== "CHAT_FREE" && s.session_type !== "CALL_PAID"
  ).length;
  const filteredDaySlots = useMemo(() => {
    if (slotTypeFilter === "online_free") {
      return daySlots.filter((s) => s.session_type === "CHAT_FREE");
    }
    if (slotTypeFilter === "online_paid") {
      return daySlots.filter((s) => s.session_type === "CALL_PAID");
    }
    if (slotTypeFilter === "offline") {
      return daySlots.filter(
        (s) => s.session_type !== "CHAT_FREE" && s.session_type !== "CALL_PAID"
      );
    }
    return daySlots;
  }, [daySlots, slotTypeFilter]);
  const dayPeriodGroups = useMemo(() => {
    const morning: any[] = [];
    const afternoon: any[] = [];
    const evening: any[] = [];
    for (const s of filteredDaySlots) {
      const h = new Date(s.starts_at).getHours();
      if (h < 12) morning.push(s);
      else if (h < 17) afternoon.push(s);
      else evening.push(s);
    }
    return [
      { key: "morning", label: "Buổi sáng (trước 12:00)", items: morning },
      { key: "afternoon", label: "Buổi chiều (12:00 – 17:00)", items: afternoon },
      { key: "evening", label: "Buổi tối (từ 17:00)", items: evening },
    ].filter((g) => g.items.length > 0);
  }, [filteredDaySlots]);
  const openCount = allSlots.filter((s) => s.status === "open").length;
  const openFreeCount = allSlots.filter(
    (s) => s.status === "open" && s.session_type === "CHAT_FREE"
  ).length;
  const openPaidCount = allSlots.filter(
    (s) => s.status === "open" && s.session_type !== "CHAT_FREE"
  ).length;
  const bookedCount = allSlots.filter((s) => s.status === "booked").length;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={slotsQ.isRefetching}
            onRefresh={() => {
              void slotsQ.refetch();
              void daysOffQ.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <View style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.heading, { color: colors.ink, fontSize: fs(24) }]}>
              Lịch làm việc
            </Text>
            <Text style={{ fontSize: fs(12.5), color: colors.inkMuted, marginTop: 2 }}>
              {openCount} đang mở ({openFreeCount} miễn phí 0đ • {openPaidCount} có phí) • {bookedCount} đã đặt
            </Text>
          </View>
        </View>

        {/* Quick Action Buttons */}
        <View style={{ flexDirection: "row", gap: 10 }}>
          <BouncyPressable
            onPress={() => setRecurringOpen(true)}
            style={[styles.topActionBtn, { flex: 1, backgroundColor: colors.primary }]}
          >
            <CalendarPlus size={16} color="#FFFFFF" />
            <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
              Tạo lịch lặp lại
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setDaysOffOpen(true)}
            style={[styles.topActionBtn, { flex: 1, backgroundColor: colors.warmSoft }]}
          >
            <CalendarOff size={16} color={colors.warm} />
            <Text style={{ color: colors.warm, fontWeight: "800", fontSize: 13 }}>
              Ngày nghỉ cố định
            </Text>
          </BouncyPressable>
        </View>

        {/* Google Calendar-style 14-day Date Strip */}
        <FadeSlideView>
          <View style={[styles.calendarBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.calTitle, { color: colors.ink }]}>Chọn ngày (14 ngày tới)</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {calendarDays.map((day) => {
                const active = selectedDayKey === day.key;
                const dList = slotsByDay[day.key] || [];
                const hasOpen = dList.some((x) => x.status === "open");
                const hasBooked = dList.some((x) => x.status === "booked");
                return (
                  <BouncyPressable
                    key={day.key}
                    onPress={() => setSelectedDayKey(day.key)}
                    style={[
                      styles.dayCard,
                      {
                        backgroundColor: active ? colors.primary : colors.card,
                        borderWidth: 1.5,
                        borderColor: active ? colors.primary : colors.border,
                        borderRadius: 14,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "800",
                        color: active ? "rgba(255,255,255,0.9)" : colors.inkMuted,
                      }}
                    >
                      {day.dow}
                    </Text>
                    <Text
                      style={{
                        fontSize: 15.5,
                        fontWeight: "900",
                        color: active ? "#FFFFFF" : colors.ink,
                        marginVertical: 2,
                      }}
                    >
                      {String(day.dayNum).padStart(2, "0")}/{String(day.month).padStart(2, "0")}
                    </Text>
                    <View style={{ flexDirection: "row", gap: 3, height: 6 }}>
                      {hasOpen && (
                        <View
                          style={[
                            styles.dot,
                            { backgroundColor: active ? "#FFFFFF" : colors.primary },
                          ]}
                        />
                      )}
                      {hasBooked && (
                        <View style={[styles.dot, { backgroundColor: colors.sun }]} />
                      )}
                    </View>
                  </BouncyPressable>
                );
              })}
            </ScrollView>
          </View>
        </FadeSlideView>

        {/* Legend */}
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
            <Text style={{ fontSize: fs(11), color: colors.inkMuted, fontWeight: "700" }}>
              Online • 0đ
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.cool }]} />
            <Text style={{ fontSize: fs(11), color: colors.inkMuted, fontWeight: "700" }}>
              Online • Có phí
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.warm }]} />
            <Text style={{ fontSize: fs(11), color: colors.inkMuted, fontWeight: "700" }}>
              Offline • Trực tiếp
            </Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.sun }]} />
            <Text style={{ fontSize: fs(11), color: colors.inkMuted, fontWeight: "700" }}>
              Đã có khách
            </Text>
          </View>
        </View>

        {/* Selected Day Slots Grid */}
        <FadeSlideView delay={50}>
          <View style={[styles.slotsBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.calTitle, { color: colors.ink, marginBottom: 0, fontSize: fs(15) }]}>
                Khung giờ ngày {selectedDayKey.split("-").reverse().join("/")}
              </Text>
              <Text style={{ fontSize: fs(12), fontWeight: "700", color: colors.primary }}>
                {daySlots.length} slot
              </Text>
            </View>

            {/* Filter pills: All / Online 0đ / Online Paid / Offline */}
            {daySlots.length > 0 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {(
                  [
                    { k: "all", label: `Tất cả (${daySlots.length})` },
                    { k: "online_free", label: `Online 0đ (${dayOnlineFreeCount})` },
                    { k: "online_paid", label: `Online Phí (${dayOnlinePaidCount})` },
                    { k: "offline", label: `Offline (${dayOfflineCount})` },
                  ] as const
                ).map((tab) => {
                  const active = slotTypeFilter === tab.k;
                  const bg =
                    tab.k === "offline"
                      ? colors.warmSoft
                      : tab.k === "online_paid"
                        ? colors.coolSoft
                        : colors.primarySoft;
                  const fg =
                    tab.k === "offline"
                      ? colors.warm
                      : tab.k === "online_paid"
                        ? colors.cool
                        : colors.primary;
                  return (
                    <BouncyPressable
                      key={tab.k}
                      onPress={() => setSlotTypeFilter(tab.k)}
                      style={{
                        paddingHorizontal: isCompact ? 8 : 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        borderWidth: 1,
                        backgroundColor: active ? bg : colors.surfaceAlt,
                        borderColor: active ? fg : colors.border,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: fs(11),
                          fontWeight: "800",
                          color: active ? fg : colors.inkMuted,
                        }}
                      >
                        {tab.label}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </View>
            )}

            {slotsQ.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
            ) : daySlots.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 24, gap: 8 }}>
                <Clock size={26} color={colors.inkMuted} />
                <Text style={{ color: colors.inkMuted, fontSize: 13, textAlign: "center" }}>
                  Ngày này chưa có khung giờ làm việc. Nhấn “Tạo lịch lặp lại” để thêm nhanh!
                </Text>
              </View>
            ) : dayPeriodGroups.length === 0 ? (
              <View style={{ alignItems: "center", paddingVertical: 18 }}>
                <Text style={{ color: colors.inkMuted, fontSize: 12.5, textAlign: "center" }}>
                  Không có khung giờ nào thuộc nhóm lọc này trong ngày.
                </Text>
              </View>
            ) : (
              <View style={{ gap: 12 }}>
                {dayPeriodGroups.map((grp) => (
                  <View
                    key={grp.key}
                    style={{
                      gap: 8,
                      paddingTop: 10,
                      borderTopWidth: 1,
                      borderTopColor: colors.border,
                    }}
                  >
                    <Text style={{ fontSize: fs(11.5), fontWeight: "800", color: colors.inkMuted }}>
                      {grp.label}
                    </Text>
                    <View style={styles.slotGrid}>
                      {grp.items.map((s: any) => {
                        const isOpen = s.status === "open";
                        const isBooked = s.status === "booked";
                        const st = String(s.session_type || "OFFLINE_PAID").toUpperCase();
                        const isFree = st === "CHAT_FREE";
                        const isCallPaid = st === "CALL_PAID";
                        const priceVnd = Number(s.price_vnd || 0);
                        const tStr = new Date(s.starts_at).toLocaleTimeString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        });
                        const openBg = isFree
                          ? colors.primarySoft
                          : isCallPaid
                            ? colors.coolSoft
                            : colors.warmSoft;
                        const openBorder = isFree
                          ? colors.primary
                          : isCallPaid
                            ? colors.cool
                            : colors.warm;
                        const openText = openBorder;
                        return (
                          <BouncyPressable
                            key={s.id}
                            disabled={isBooked}
                            onPress={() =>
                              !isBooked &&
                              toggleSlotMut.mutate({
                                id: s.id,
                                nextStatus: isOpen ? "blocked" : "open",
                              })
                            }
                            onLongPress={() =>
                              !isBooked &&
                              Alert.alert(
                                `Khung giờ ${tStr}`,
                                isFree
                                  ? "Đang cấu hình: Online • Miễn phí (0đ)"
                                  : isCallPaid
                                    ? "Đang cấu hình: Online • Gọi điện có phí"
                                    : "Đang cấu hình: Offline • Trực tiếp có phí",
                                [
                                  ...(!isFree
                                    ? [
                                        {
                                          text: "Đổi sang Online • 0đ",
                                          onPress: () =>
                                            switchSlotTypeMut.mutate({
                                              id: s.id,
                                              sessionType: "CHAT_FREE",
                                            }),
                                        },
                                      ]
                                    : []),
                                  ...(!isCallPaid
                                    ? [
                                        {
                                          text: "Đổi sang Online • Có phí",
                                          onPress: () =>
                                            switchSlotTypeMut.mutate({
                                              id: s.id,
                                              sessionType: "CALL_PAID",
                                            }),
                                        },
                                      ]
                                    : []),
                                  ...(isFree || isCallPaid
                                    ? [
                                        {
                                          text: "Đổi sang Offline • Trực tiếp",
                                          onPress: () =>
                                            switchSlotTypeMut.mutate({
                                              id: s.id,
                                              sessionType: "OFFLINE_PAID",
                                            }),
                                        },
                                      ]
                                    : []),
                                  {
                                    text: "Xóa khung giờ",
                                    style: "destructive",
                                    onPress: () => delSlotMut.mutate(s.id),
                                  },
                                  { text: "Hủy", style: "cancel" },
                                ]
                              )
                            }
                            style={[
                              styles.slotPill,
                              {
                                backgroundColor: isBooked
                                  ? colors.sunSoft
                                  : isOpen
                                    ? openBg
                                    : colors.surfaceAlt,
                                borderColor: isBooked
                                  ? colors.sun
                                  : isOpen
                                    ? openBorder
                                    : colors.border,
                              },
                            ]}
                          >
                            <Text
                              style={{
                                fontSize: fs(13.5),
                                fontWeight: "900",
                                color: isBooked
                                  ? colors.sun
                                  : isOpen
                                    ? openText
                                    : colors.inkMuted,
                              }}
                            >
                              {tStr}
                            </Text>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                              {isBooked ? (
                                <Text style={{ fontSize: 9.5, fontWeight: "800", color: colors.sun }}>
                                  {isFree ? "Đặt • 0đ" : isCallPaid ? "Đặt • Onl" : "Đặt • Off"}
                                </Text>
                              ) : isOpen ? (
                                <>
                                  <Unlock size={10} color={openText} />
                                  <Text
                                    numberOfLines={1}
                                    style={{ fontSize: 9.5, fontWeight: "800", color: openText }}
                                  >
                                    {isFree
                                      ? "Online 0đ"
                                      : isCallPaid
                                        ? priceVnd > 0
                                          ? `Onl • ${Math.round(priceVnd / 1000)}k`
                                          : "Online Phí"
                                        : priceVnd > 0
                                          ? `Off • ${Math.round(priceVnd / 1000)}k`
                                          : "Offline"}
                                  </Text>
                                </>
                              ) : (
                                <>
                                  <Lock size={10} color={colors.inkMuted} />
                                  <Text style={{ fontSize: 9.5, fontWeight: "700", color: colors.inkMuted }}>
                                    Bận
                                  </Text>
                                </>
                              )}
                            </View>
                          </BouncyPressable>
                        );
                      })}
                    </View>
                  </View>
                ))}
              </View>
            )}

            {daySlots.length > 0 && (
              <Text style={{ fontSize: 11.5, color: colors.inkMuted, textAlign: "center", lineHeight: 17 }}>
                Mẹo: Chạm 1 lần để đổi Rảnh ↔ Bận • Nhấn giữ để đổi Online 0đ / Online Phí / Offline hoặc xóa slot
              </Text>
            )}
          </View>
        </FadeSlideView>
      </ScrollView>

      {/* Recurring Schedule Modal */}
      <Modal visible={recurringOpen} transparent animationType="slide" onRequestClose={() => setRecurringOpen(false)}>
        <View style={styles.modalBackdrop}>
          <ScrollView
            style={{ maxHeight: "88%" }}
            contentContainerStyle={[styles.modalCard, { backgroundColor: colors.card }]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Tạo lịch lặp lại</Text>
              <Pressable onPress={() => setRecurringOpen(false)}>
                <X size={21} color={colors.inkMuted} />
              </Pressable>
            </View>

            <Text style={[styles.lbl, { color: colors.inkMuted }]}>Loại hình khung giờ & Thời lượng</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {(
                [
                  { k: "CHAT_FREE", l: "Online • Hỗ trợ 0đ", color: colors.primary },
                  { k: "CALL_PAID", l: "Online • Gọi có phí", color: colors.cool },
                  { k: "OFFLINE_PAID", l: "Offline • Trực tiếp", color: colors.warm },
                ] as const
              ).map((opt) => {
                const picked = sessionType === opt.k;
                return (
                  <BouncyPressable
                    key={opt.k}
                    onPress={() => setSessionType(opt.k)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 8,
                      borderRadius: 11,
                      borderWidth: 1.5,
                      borderColor: picked ? opt.color : colors.border,
                      backgroundColor: picked ? opt.color : colors.surfaceAlt,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "800",
                        color: picked ? "#FFFFFF" : colors.inkMuted,
                      }}
                    >
                      {opt.l}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {[15, 30, 45, 60].map((m) => (
                <BouncyPressable
                  key={`dur-${m}`}
                  onPress={() => setSlotDuration(m)}
                  style={{
                    flex: 1,
                    paddingVertical: 7,
                    borderRadius: 10,
                    alignItems: "center",
                    backgroundColor: slotDuration === m ? colors.primarySoft : colors.surfaceAlt,
                    borderWidth: 1,
                    borderColor: slotDuration === m ? colors.primary : colors.border,
                  }}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: slotDuration === m ? colors.primary : colors.inkMuted,
                    }}
                  >
                    {m}p
                  </Text>
                </BouncyPressable>
              ))}
            </View>

            <Text style={[styles.lbl, { color: colors.inkMuted }]}>Chọn các ngày trong tuần</Text>
            <View style={styles.daysRow}>
              {WEEKDAYS.map((w) => {
                const picked = weekdays.includes(w.id);
                const activeTone =
                  sessionType === "CHAT_FREE"
                    ? colors.primary
                    : sessionType === "CALL_PAID"
                      ? colors.cool
                      : colors.warm;
                return (
                  <BouncyPressable
                    key={w.id}
                    onPress={() => toggleDay(w.id)}
                    style={[
                      styles.weekdayBtn,
                      {
                        borderWidth: 1.5,
                        borderColor: picked ? activeTone : colors.border,
                        backgroundColor: picked ? activeTone : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: "800",
                        fontSize: 12.5,
                        color: picked ? "#FFFFFF" : colors.inkMuted,
                      }}
                    >
                      {w.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            <Text style={[styles.lbl, { color: colors.inkMuted }]}>Kiểu lặp lại (Google Calendar)</Text>
            <View style={{ gap: 6 }}>
              {(
                [
                  { k: "until_changed", l: "Lặp lại đến khi thay đổi (12 tuần liên tục)" },
                  { k: "count_weeks", l: "Lặp lại theo số tuần (1–12 tuần)" },
                  { k: "date_range", l: "Lặp lại từ ngày đến ngày" },
                ] as const
              ).map((opt) => {
                const active = repeatMode === opt.k;
                return (
                  <BouncyPressable
                    key={opt.k}
                    onPress={() => setRepeatMode(opt.k)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 9,
                      borderRadius: 12,
                      borderWidth: 1.5,
                      borderColor: active ? colors.primary : colors.border,
                      backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                    }}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: active ? colors.primary : colors.inkMuted,
                      }}
                    >
                      {opt.l}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lbl, { color: colors.inkMuted }]}>Từ giờ</Text>
                <TextInput
                  value={startHour}
                  onChangeText={setStartHour}
                  keyboardType="number-pad"
                  style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lbl, { color: colors.inkMuted }]}>Đến giờ</Text>
                <TextInput
                  value={endHour}
                  onChangeText={setEndHour}
                  keyboardType="number-pad"
                  style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                />
              </View>
            </View>

            {repeatMode === "count_weeks" && (
              <View>
                <Text style={[styles.lbl, { color: colors.inkMuted }]}>Số tuần lặp lại (1–12)</Text>
                <TextInput
                  value={weeks}
                  onChangeText={setWeeks}
                  keyboardType="number-pad"
                  style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                />
              </View>
            )}

            {repeatMode === "date_range" && (
              <View style={{ flexDirection: "row", gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Từ ngày (YYYY-MM-DD)</Text>
                  <TextInput
                    value={startDate}
                    onChangeText={setStartDate}
                    placeholder="2026-12-15"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Đến ngày (YYYY-MM-DD)</Text>
                  <TextInput
                    value={endDate}
                    onChangeText={setEndDate}
                    placeholder="2027-01-15"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>
              </View>
            )}

            <View style={{ flexDirection: "row", gap: 8 }}>
              {(
                [
                  { k: "open", label: "Mở đặt lịch (Rảnh)" },
                  { k: "blocked", label: "Khóa giờ (Bận)" },
                ] as const
              ).map((m) => (
                <BouncyPressable
                  key={m.k}
                  onPress={() => setSlotMode(m.k)}
                  style={[
                    styles.modePill,
                    {
                      flex: 1,
                      backgroundColor: slotMode === m.k ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: slotMode === m.k ? colors.primary : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 12.5,
                      color: slotMode === m.k ? colors.primary : colors.inkMuted,
                    }}
                  >
                    {m.label}
                  </Text>
                </BouncyPressable>
              ))}
            </View>

            <BouncyPressable
              disabled={weekdays.length === 0 || genRecurringMut.isPending}
              onPress={() => genRecurringMut.mutate()}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              {genRecurringMut.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Plus size={17} color="#FFFFFF" />
                  <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>
                    Áp dụng lịch định kỳ
                  </Text>
                </>
              )}
            </BouncyPressable>
          </ScrollView>
        </View>
      </Modal>

      {/* Days Off Modal */}
      <Modal visible={daysOffOpen} transparent animationType="slide" onRequestClose={() => setDaysOffOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Ngày nghỉ cố định</Text>
              <Pressable onPress={() => setDaysOffOpen(false)}>
                <X size={21} color={colors.inkMuted} />
              </Pressable>
            </View>
            <Text style={[styles.lbl, { color: colors.inkMuted }]}>Danh sách ngày (YYYY-MM-DD, cách nhau dấu phẩy)</Text>
            <TextInput
              value={daysOffText}
              onChangeText={setDaysOffText}
              placeholder="VD: 2026-12-25, 2026-12-26"
              placeholderTextColor={colors.inkMuted}
              style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
            />
            <Text style={[styles.lbl, { color: colors.inkMuted }]}>Lý do nghỉ (không bắt buộc)</Text>
            <TextInput
              value={daysOffReason}
              onChangeText={setDaysOffReason}
              placeholder="VD: Nghỉ lễ, công tác..."
              placeholderTextColor={colors.inkMuted}
              style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
            />
            <BouncyPressable
              disabled={saveDaysOffMut.isPending}
              onPress={() => saveDaysOffMut.mutate()}
              style={[styles.saveBtn, { backgroundColor: colors.warm }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>
                Lưu ngày nghỉ cố định
              </Text>
            </BouncyPressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 118, gap: 13 },
  headerRow: { flexDirection: "row", alignItems: "center" },
  heading: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  topActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 46,
    borderRadius: 16,
  },
  calendarBox: { borderRadius: 22, borderWidth: 1, padding: 14, gap: 10 },
  calTitle: { fontSize: 15, fontWeight: "800", marginBottom: 2 },
  dayCard: {
    width: 54,
    paddingVertical: 10,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 5, height: 5, borderRadius: 2.5 },
  legendRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "flex-start",
    gap: 10,
    paddingHorizontal: 4,
  },
  legendItem: { flexDirection: "row", alignItems: "center", gap: 6 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  slotsBox: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  slotGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  slotPill: {
    width: "30.8%",
    paddingVertical: 11,
    paddingHorizontal: 4,
    borderRadius: 14,
    borderWidth: 1.2,
    alignItems: "center",
    gap: 2,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32, gap: 12 },
  modalTitle: { fontSize: 17.5, fontWeight: "900" },
  lbl: { fontSize: 12, fontWeight: "700", marginBottom: 4 },
  daysRow: { flexDirection: "row", gap: 6 },
  weekdayBtn: {
    flex: 1,
    height: 40,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  input: { borderRadius: 13, paddingHorizontal: 13, paddingVertical: 11, fontSize: 14.5 },
  modePill: {
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: "center",
  },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 50,
    borderRadius: 16,
    marginTop: 4,
  },
});
