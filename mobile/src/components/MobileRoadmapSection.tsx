import React, { useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useRouter } from "expo-router";
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Coffee,
  Compass,
  Moon,
  Play,
  Sparkles,
  Sun,
  Sunrise,
  Video,
} from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";

interface MobileRoadmapSectionProps {
  roadmap: any;
  busy?: boolean;
  onOpenExercise: (item: any) => void;
  onCompleteItem: (itemId: string) => void;
}

export function MobileRoadmapSection({
  roadmap,
  busy = false,
  onOpenExercise,
  onCompleteItem,
}: MobileRoadmapSectionProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const [horizon, setHorizon] = useState<"day" | "week" | "month">("day");

  if (!roadmap) return null;
  const overall = roadmap.overall || {};
  const readiness = roadmap.readiness || {};
  const dayData = roadmap.day || { slots: [], completed_count: 0, total_count: 0 };
  const weekDays: any[] = roadmap.week?.days || [];
  const monthWeeks: any[] = roadmap.month?.weeks || [];

  const dayPct =
    dayData.total_count > 0
      ? Math.round((dayData.completed_count / dayData.total_count) * 100)
      : 0;

  return (
    <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
      {/* Score & Horizon Header */}
      <View style={{ gap: 8 }}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
          <View style={[styles.pill, { backgroundColor: colors.primarySoft }]}>
            <Sparkles size={12} color={colors.primary} />
            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
              Lộ trình Sáng · Trưa · Tối
            </Text>
          </View>
          <View style={[styles.pill, { backgroundColor: colors.surfaceAlt }]}>
            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.ink }}>
              Điểm tổng thể: <Text style={{ color: colors.primary }}>{overall.score ?? "—"}/100</Text>
            </Text>
          </View>
        </View>

        {overall.band_label_vi ? (
          <Text style={{ fontSize: 13.5, fontWeight: "900", color: colors.ink }}>
            {overall.band_label_vi}
          </Text>
        ) : null}
        {overall.guidance_vi ? (
          <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}>
            {overall.guidance_vi}
          </Text>
        ) : null}
      </View>

      {/* Horizon Switcher: Ngày | Tuần | Tháng */}
      <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
        {(
          [
            { k: "day", label: "Hôm nay", icon: Sun },
            { k: "week", label: "Tuần (7N)", icon: CalendarDays },
            { k: "month", label: "Tháng (4T)", icon: Calendar },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = horizon === tab.k;
          return (
            <BouncyPressable
              key={tab.k}
              onPress={() => setHorizon(tab.k)}
              style={[styles.segBtn, active && { backgroundColor: colors.primary }]}
            >
              <Icon size={13} color={active ? "#FFFFFF" : colors.inkMuted} />
              <Text
                numberOfLines={1}
                style={{
                  fontSize: 11.5,
                  fontWeight: "800",
                  color: active ? "#FFFFFF" : colors.inkMuted,
                }}
              >
                {tab.label}
              </Text>
            </BouncyPressable>
          );
        })}
      </View>

      {/* Missing Readiness Steps Banner */}
      {!readiness.is_ready && Array.isArray(readiness.missing_steps) && readiness.missing_steps.length > 0 && (
        <View
          style={{
            borderRadius: 16,
            borderWidth: 1,
            borderColor: colors.warm + "55",
            backgroundColor: colors.warmSoft,
            padding: 12,
            gap: 8,
          }}
        >
          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
            <Compass size={14} color={colors.warm} />
            <Text style={{ fontSize: 12, fontWeight: "900", color: colors.ink, flex: 1 }}>
              Dữ liệu lộ trình: {readiness.score}/{readiness.min_required_score} điểm tối thiểu
            </Text>
          </View>
          <Text style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 16.5 }}>
            {readiness.summary_vi}
          </Text>
          <View style={{ gap: 6 }}>
            {readiness.missing_steps.slice(0, 3).map((step: any) => (
              <BouncyPressable
                key={step.id}
                onPress={() => step.mobile_route && router.push(step.mobile_route as any)}
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  paddingHorizontal: 11,
                  paddingVertical: 9,
                  borderRadius: 12,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                }}
              >
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.ink }} numberOfLines={1}>
                    {step.title}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.primary, fontWeight: "700" }}>
                    {step.cta_label}
                  </Text>
                </View>
                <ArrowRight size={15} color={colors.primary} />
              </BouncyPressable>
            ))}
          </View>
        </View>
      )}

      {/* DAY VIEW: Sáng / Trưa / Tối */}
      {horizon === "day" && (
        <View style={{ gap: 12 }}>
          <View style={{ gap: 5 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.inkMuted }}>
                Tiến độ hôm nay ({dayData.completed_count}/{dayData.total_count})
              </Text>
              <Text style={{ fontSize: 12, fontWeight: "900", color: colors.primary }}>{dayPct}%</Text>
            </View>
            <View style={{ height: 6, borderRadius: 999, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
              <View style={{ height: "100%", width: `${dayPct}%`, backgroundColor: colors.primary, borderRadius: 999 }} />
            </View>
          </View>

          {(dayData.slots || []).map((slot: any) => {
            const SlotIcon = slot.key === "morning" ? Sunrise : slot.key === "evening" ? Moon : Sun;
            return (
              <View
                key={slot.key}
                style={[
                  styles.slotBox,
                  {
                    backgroundColor: slot.is_current ? colors.primarySoft : colors.surfaceAlt,
                    borderColor: slot.is_current ? colors.primary + "66" : colors.border,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                    <View
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 10,
                        backgroundColor: slot.is_current ? colors.primary : colors.card,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <SlotIcon size={15} color={slot.is_current ? "#FFFFFF" : colors.primary} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={{ fontSize: 13.5, fontWeight: "900", color: colors.ink }} numberOfLines={1}>
                        {slot.label_vi} {slot.is_current ? "• Hiện tại" : ""}
                      </Text>
                      <Text style={{ fontSize: 11, color: colors.inkMuted }}>
                        {slot.window_vi} • {slot.theme_vi}
                      </Text>
                    </View>
                  </View>
                  <Text style={{ fontSize: 11.5, fontWeight: "900", color: colors.primary }}>
                    {slot.completed_count}/{slot.total_count}
                  </Text>
                </View>

                <View style={{ gap: 8 }}>
                  {(slot.items || []).map((item: any) => {
                    const isDone = item.status === "completed";
                    const isLifestyle = item.kind === "lifestyle";
                    return (
                      <View
                        key={`${slot.key}-${item.id}`}
                        style={{
                          padding: 11,
                          borderRadius: 14,
                          backgroundColor: colors.card,
                          borderWidth: 1,
                          borderColor: isDone ? colors.primary + "55" : colors.border,
                          gap: 6,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                          <View
                            style={{
                              flexDirection: "row",
                              alignItems: "center",
                              gap: 4,
                              paddingHorizontal: 7,
                              paddingVertical: 3,
                              borderRadius: 999,
                              backgroundColor: isLifestyle ? colors.warmSoft : colors.primarySoft,
                            }}
                          >
                            {isLifestyle ? (
                              <Coffee size={11} color={colors.warm} />
                            ) : (
                              <Video size={11} color={colors.primary} />
                            )}
                            <Text
                              style={{
                                fontSize: 10,
                                fontWeight: "800",
                                color: isLifestyle ? colors.warm : colors.primary,
                              }}
                            >
                              {isLifestyle ? "Đời thường" : "Bài tập"}
                            </Text>
                          </View>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                            <Clock size={11} color={colors.inkMuted} />
                            <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
                              {item.duration_minutes} phút
                            </Text>
                          </View>
                        </View>

                        <Text
                          style={{
                            fontSize: 13,
                            fontWeight: "800",
                            color: isDone ? colors.inkMuted : colors.ink,
                            textDecorationLine: isDone ? "line-through" : "none",
                          }}
                        >
                          {item.title}
                        </Text>
                        <Text
                          style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 16.5 }}
                          numberOfLines={2}
                        >
                          {item.short_description || item.description_vi}
                        </Text>

                        <View style={{ flexDirection: "row", gap: 7, marginTop: 2 }}>
                          {!isLifestyle && (
                            <BouncyPressable
                              onPress={() => onOpenExercise(item)}
                              style={{
                                flex: 1,
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "center",
                                gap: 5,
                                paddingVertical: 8,
                                borderRadius: 11,
                                borderWidth: 1,
                                borderColor: colors.primary + "55",
                                backgroundColor: colors.primarySoft,
                              }}
                            >
                              <Play size={12} color={colors.primary} fill={colors.primary} />
                              <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
                                Mở tập
                              </Text>
                            </BouncyPressable>
                          )}
                          <BouncyPressable
                            disabled={busy || isDone}
                            onPress={() => onCompleteItem(item.id)}
                            style={{
                              flex: 1,
                              flexDirection: "row",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 5,
                              paddingVertical: 8,
                              borderRadius: 11,
                              backgroundColor: isDone ? colors.primarySoft : colors.primary,
                            }}
                          >
                            <CheckCircle2 size={12} color={isDone ? colors.primary : "#FFFFFF"} />
                            <Text
                              style={{
                                fontSize: 11.5,
                                fontWeight: "800",
                                color: isDone ? colors.primary : "#FFFFFF",
                              }}
                            >
                              {isDone ? "Đã xong" : "Đánh dấu xong"}
                            </Text>
                          </BouncyPressable>
                        </View>
                      </View>
                    );
                  })}
                </View>
              </View>
            );
          })}
        </View>
      )}

      {/* WEEK VIEW */}
      {horizon === "week" && (
        <View style={{ gap: 8 }}>
          {weekDays.map((d: any) => (
            <View
              key={d.local_day}
              style={{
                padding: 12,
                borderRadius: 16,
                borderWidth: d.is_today ? 1.5 : 1,
                borderColor: d.is_today ? colors.primary : colors.border,
                backgroundColor: d.is_today ? colors.primarySoft : colors.surfaceAlt,
                gap: 4,
              }}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <Text style={{ fontSize: 13, fontWeight: "900", color: colors.ink }}>
                  {d.day_label_vi} {d.is_today ? "• Hôm nay" : ""}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                  {String(d.local_day).slice(5).replace("-", "/")}
                </Text>
              </View>
              <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>{d.focus_vi}</Text>
              <Text style={{ fontSize: 11.5, color: colors.textSecondary }} numberOfLines={1}>
                • Sáng: {d.morning_hint}
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textSecondary }} numberOfLines={1}>
                • Trưa: {d.midday_hint}
              </Text>
              <Text style={{ fontSize: 11.5, color: colors.textSecondary }} numberOfLines={1}>
                • Tối: {d.evening_hint}
              </Text>
            </View>
          ))}
        </View>
      )}

      {/* MONTH VIEW */}
      {horizon === "month" && (
        <View style={{ gap: 9 }}>
          <Text style={{ fontSize: 12.5, fontWeight: "900", color: colors.primary }}>
            Kế hoạch {roadmap.month?.month_label_vi || "trong tháng"}
          </Text>
          {monthWeeks.map((wk: any) => (
            <View
              key={wk.week_number}
              style={{
                padding: 13,
                borderRadius: 16,
                borderWidth: wk.is_current ? 1.5 : 1,
                borderColor: wk.is_current ? colors.primary : colors.border,
                backgroundColor: wk.is_current ? colors.primarySoft : colors.surfaceAlt,
                gap: 5,
              }}
            >
              <Text style={{ fontSize: 13, fontWeight: "900", color: colors.ink }}>{wk.title_vi}</Text>
              <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17.5 }}>{wk.goal_vi}</Text>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                Nhịp đề xuất: {wk.rhythm_vi}
              </Text>
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 15,
    gap: 12,
    overflow: "hidden",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  segRow: {
    flexDirection: "row",
    padding: 4,
    borderRadius: 14,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: 11,
  },
  slotBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
});
