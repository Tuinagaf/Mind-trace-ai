import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarOff, Clock, Lock, Plus, Trash2, Unlock } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

const WEEKDAYS = [
  { id: 0, label: "T2" },
  { id: 1, label: "T3" },
  { id: 2, label: "T4" },
  { id: 3, label: "T5" },
  { id: 4, label: "T6" },
  { id: 5, label: "T7" },
  { id: 6, label: "CN" },
];

export default function ProAvailabilityScreen() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [weekdays, setWeekdays] = useState<number[]>([0, 1, 2, 3, 4]);
  const [startHour, setStartHour] = useState("9");
  const [endHour, setEndHour] = useState("17");
  const [weeks, setWeeks] = useState("2");
  const [slotMode, setSlotMode] = useState<"open" | "blocked">("open");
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
      if (Array.isArray(res?.days_off)) {
        setDaysOffText(res.days_off.join(", "));
      }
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
        weeks: Math.min(4, Math.max(1, Number(weeks) || 2)),
        status: slotMode,
        tz_offset_hours: 7,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pro-slots"] });
      showToast({
        title: "Đã tạo lịch định kỳ 30 phút!",
        body: slotMode === "open" ? "Khách hàng có thể đặt lịch ngay." : "Đã đánh dấu khung giờ bận.",
        tone: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Kiểm tra lại giờ bắt đầu/kết thúc."),
  });

  const toggleSlotMut = useMutation({
    mutationFn: async ({ id, nextStatus }: { id: string; nextStatus: string }) =>
      api.patch(`/professionals/me/slots/${id}`, { status: nextStatus }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pro-slots"] }),
  });

  const delSlotMut = useMutation({
    mutationFn: async (id: string) => api.delete(`/professionals/me/slots/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pro-slots"] }),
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
      qc.invalidateQueries({ queryKey: ["pro-days-off"] });
      showToast({ title: "Đã lưu lịch ngày nghỉ!", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Nhập ngày dạng YYYY-MM-DD."),
  });

  const toggleDay = (d: number) => {
    setWeekdays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]));
  };

  const slots: any[] = slotsQ.data || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={slotsQ.isRefetching}
            onRefresh={() => {
              slotsQ.refetch();
              daysOffQ.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={[styles.heading, { color: colors.text }]}>Lịch rảnh & Lịch cố định</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Tạo nhanh khung giờ 30 phút theo tuần hoặc đánh dấu bận / ngày nghỉ
        </Text>

        {/* Recurring Generator */}
        <FadeSlideView delay={0}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Clock size={18} color={colors.primary} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Tạo lịch lặp lại tự động
              </Text>
            </View>

            <View style={styles.daysRow}>
              {WEEKDAYS.map((w) => {
                const picked = weekdays.includes(w.id);
                return (
                  <BouncyPressable
                    key={w.id}
                    onPress={() => toggleDay(w.id)}
                    style={[
                      styles.dayChip,
                      {
                        backgroundColor: picked ? colors.primary : colors.surfaceAlt,
                        borderColor: picked ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontWeight: "800",
                        fontSize: 12.5,
                        color: picked ? "#FFFFFF" : colors.textSecondary,
                      }}
                    >
                      {w.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            <View style={styles.hourRow}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lbl, { color: colors.textMuted }]}>Từ giờ</Text>
                <TextInput
                  value={startHour}
                  onChangeText={setStartHour}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lbl, { color: colors.textMuted }]}>Đến giờ</Text>
                <TextInput
                  value={endHour}
                  onChangeText={setEndHour}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[styles.lbl, { color: colors.textMuted }]}>Số tuần</Text>
                <TextInput
                  value={weeks}
                  onChangeText={setWeeks}
                  keyboardType="number-pad"
                  style={[
                    styles.input,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                  ]}
                />
              </View>
            </View>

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
                      backgroundColor: slotMode === m.k ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: slotMode === m.k ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontWeight: "700",
                      fontSize: 12.5,
                      color: slotMode === m.k ? colors.primary : colors.textSecondary,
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
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            >
              {genRecurringMut.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Plus size={17} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>Áp dụng lịch định kỳ</Text>
                </>
              )}
            </BouncyPressable>
          </View>
        </FadeSlideView>

        {/* Days Off */}
        <FadeSlideView delay={60}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <CalendarOff size={18} color={colors.accent} />
              <Text style={[styles.cardTitle, { color: colors.text }]}>Ngày nghỉ cố định</Text>
            </View>
            <TextInput
              value={daysOffText}
              onChangeText={setDaysOffText}
              placeholder="VD: 2026-12-25, 2026-12-26"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />
            <TextInput
              value={daysOffReason}
              onChangeText={setDaysOffReason}
              placeholder="Lý do nghỉ (không bắt buộc)"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />
            <BouncyPressable
              onPress={() => saveDaysOffMut.mutate()}
              style={[styles.secondaryBtn, { backgroundColor: colors.accentSoft }]}
            >
              <Text style={{ color: colors.accent, fontWeight: "800" }}>Lưu ngày nghỉ</Text>
            </BouncyPressable>
          </View>
        </FadeSlideView>

        {/* Existing Slots */}
        <Text style={[styles.secHead, { color: colors.text }]}>
          Các khung giờ hiện có ({slots.length})
        </Text>
        {slotsQ.isLoading ? (
          <ActivityIndicator color={colors.primary} />
        ) : slots.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>
            Chưa có khung giờ nào. Tạo lịch định kỳ ở trên nhé!
          </Text>
        ) : (
          slots.slice(0, 30).map((s: any) => {
            const isOpen = s.status === "open";
            const isBooked = s.status === "booked";
            return (
              <View
                key={s.id}
                style={[
                  styles.slotRow,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "700", color: colors.text, fontSize: 13.5 }}>
                    {new Date(s.starts_at).toLocaleString("vi-VN", {
                      weekday: "short",
                      day: "2-digit",
                      month: "2-digit",
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </Text>
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: isBooked
                        ? colors.accent
                        : isOpen
                        ? colors.primary
                        : colors.textMuted,
                    }}
                  >
                    {isBooked ? "Đã có khách đặt" : isOpen ? "Đang mở (Rảnh)" : "Đã khóa (Bận)"}
                  </Text>
                </View>

                {!isBooked ? (
                  <View style={{ flexDirection: "row", gap: 8 }}>
                    <BouncyPressable
                      onPress={() =>
                        toggleSlotMut.mutate({
                          id: s.id,
                          nextStatus: isOpen ? "blocked" : "open",
                        })
                      }
                      style={[styles.miniBtn, { backgroundColor: colors.surfaceAlt }]}
                    >
                      {isOpen ? (
                        <Lock size={15} color={colors.textSecondary} />
                      ) : (
                        <Unlock size={15} color={colors.primary} />
                      )}
                    </BouncyPressable>
                    <BouncyPressable
                      onPress={() => delSlotMut.mutate(s.id)}
                      style={[styles.miniBtn, { backgroundColor: colors.dangerSoft }]}
                    >
                      <Trash2 size={15} color={colors.danger} />
                    </BouncyPressable>
                  </View>
                ) : null}
              </View>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 120, gap: 12 },
  heading: { fontSize: 22, fontWeight: "800" },
  sub: { fontSize: 13, marginTop: -6 },
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 10 },
  cardTitle: { fontSize: 15.5, fontWeight: "800" },
  daysRow: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
  dayChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  hourRow: { flexDirection: "row", gap: 8 },
  lbl: { fontSize: 11.5, fontWeight: "700", marginBottom: 4 },
  input: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
  },
  modePill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 15,
  },
  primaryBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14.5 },
  secondaryBtn: { paddingVertical: 12, borderRadius: 14, alignItems: "center" },
  secHead: { fontSize: 15.5, fontWeight: "800", marginTop: 4 },
  slotRow: {
    flexDirection: "row",
    alignItems: "center",
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    gap: 10,
  },
  miniBtn: {
    width: 34,
    height: 34,
    borderRadius: 11,
    alignItems: "center",
    justifyContent: "center",
  },
});
