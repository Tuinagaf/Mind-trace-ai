import React, { useState } from "react";
import { Image, StyleSheet, Text, TextInput, View } from "react-native";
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
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Sun,
  Sunrise,
  TrendingDown,
  TrendingUp,
  Video,
  Wand2,
} from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";

interface MobileRoadmapSectionProps {
  roadmap: any;
  busy?: boolean;
  onOpenExercise: (item: any) => void;
  onCompleteItem: (itemId: string) => void;
  onSwapItem?: (itemId: string) => void;
  onAddSuggestedExercise?: (itemId: string, preferredSlot?: string) => void;
  onCustomizeByPrompt?: (prompt: string) => Promise<void>;
}

const MOBILE_QUICK_PROMPTS = [
  "Đổi tối sang bài dễ ngủ",
  "Trưa bận họp, giảm còn bài 3p",
  "Thêm bài thở sáng giảm lo âu",
];

function sourceTagVi(item: any): string {
  if (item?.kind === "lifestyle" || item?.source === "lifestyle") return "Đời thường";
  if (item?.source === "user_added") return "Bạn thêm";
  if (item?.source === "ai_prompt") return "AI tùy chỉnh";
  return "AI chọn";
}

export function MobileRoadmapSection({
  roadmap,
  busy = false,
  onOpenExercise,
  onCompleteItem,
  onSwapItem,
  onAddSuggestedExercise,
  onCustomizeByPrompt,
}: MobileRoadmapSectionProps) {
  const { colors } = useTheme();
  const router = useRouter();
  const [horizon, setHorizon] = useState<"day" | "week" | "month">("day");
  const [promptText, setPromptText] = useState("");
  const [customizing, setCustomizing] = useState(false);

  if (!roadmap) return null;
  const overall = roadmap.overall || {};
  const readiness = roadmap.readiness || {};
  const weeklyCal = roadmap.weekly_calibration || null;
  const lastPrompt = roadmap.last_prompt_customization || null;
  const dayData = roadmap.day || { slots: [], completed_count: 0, total_count: 0 };
  const outsideSuggestions: any[] = Array.isArray(roadmap.suggested_outside_roadmap)
    ? roadmap.suggested_outside_roadmap
    : [];
  const weekDays: any[] = roadmap.week?.days || [];
  const monthWeeks: any[] = roadmap.month?.weeks || [];

  const dayPct =
    dayData.total_count > 0
      ? Math.round((dayData.completed_count / dayData.total_count) * 100)
      : 0;

  const submitPrompt = async (preset?: string) => {
    const clean = (preset ?? promptText).trim();
    if (!clean || !onCustomizeByPrompt || customizing) return;
    setCustomizing(true);
    try {
      await onCustomizeByPrompt(clean);
      setPromptText("");
    } finally {
      setCustomizing(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
        {/* Score & Horizon Header */}
        <View style={{ gap: 8 }}>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "space-between",
              flexWrap: "wrap",
              gap: 6,
            }}
          >
            <View style={[styles.pill, { backgroundColor: colors.primarySoft }]}>
              <Sparkles size={12} color={colors.primary} />
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                Lộ trình AI Sáng · Trưa · Tối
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

        {/* 2 Mốc AI Tự Điều Chỉnh Hàng Tuần */}
        {weeklyCal ? (
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.border,
              backgroundColor: colors.surfaceAlt,
              padding: 11,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6 }}>
              <Text style={{ fontSize: 11.5, fontWeight: "900", color: colors.ink }}>
                2 mốc AI tự sửa lộ trình mỗi {weeklyCal.interval_days} ngày
              </Text>
              <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                Mốc tạo lịch: {weeklyCal.baseline_score}/100 ({weeklyCal.delta >= 0 ? `+${weeklyCal.delta}` : weeklyCal.delta})
              </Text>
            </View>

            <View style={{ flexDirection: "row", gap: 7 }}>
              <View
                style={{
                  flex: 1,
                  padding: 9,
                  borderRadius: 12,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.warm + "55",
                  gap: 3,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <TrendingDown size={13} color={colors.warm} />
                  <Text style={{ fontSize: 11, fontWeight: "900", color: colors.ink }}>
                    ≤ {weeklyCal.drop_target_score} điểm
                  </Text>
                </View>
                <Text style={{ fontSize: 10.5, color: colors.inkMuted, lineHeight: 14.5 }}>
                  Tự hạ tải phục hồi nhẹ (2–5p)
                </Text>
              </View>

              <View
                style={{
                  flex: 1,
                  padding: 9,
                  borderRadius: 12,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.primary + "55",
                  gap: 3,
                }}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <TrendingUp size={13} color={colors.primary} />
                  <Text style={{ fontSize: 11, fontWeight: "900", color: colors.ink }}>
                    ≥ {weeklyCal.rise_target_score} điểm
                  </Text>
                </View>
                <Text style={{ fontSize: 10.5, color: colors.inkMuted, lineHeight: 14.5 }}>
                  Tự nâng nhịp phát triển bền vững
                </Text>
              </View>
            </View>

            {weeklyCal.last_adjustment?.summary_vi ? (
              <Text style={{ fontSize: 11, color: colors.primary, fontWeight: "700", lineHeight: 16 }}>
                ✓ {weeklyCal.last_adjustment.summary_vi}
              </Text>
            ) : null}
          </View>
        ) : null}

        {/* Sửa lộ trình bằng Prompt AI */}
        {onCustomizeByPrompt ? (
          <View
            style={{
              borderRadius: 16,
              borderWidth: 1,
              borderColor: colors.primary + "44",
              backgroundColor: colors.primarySoft,
              padding: 11,
              gap: 8,
            }}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Wand2 size={14} color={colors.primary} />
              <Text style={{ fontSize: 12, fontWeight: "900", color: colors.ink }}>
                Sửa lộ trình bằng câu lệnh AI
              </Text>
            </View>
            <View style={{ flexDirection: "row", gap: 6, alignItems: "center" }}>
              <TextInput
                value={promptText}
                onChangeText={setPromptText}
                editable={!busy && !customizing}
                placeholder="VD: Đổi buổi tối sang bài dễ ngủ..."
                placeholderTextColor={colors.inkMuted}
                style={{
                  flex: 1,
                  minHeight: 38,
                  paddingHorizontal: 11,
                  paddingVertical: 7,
                  borderRadius: 12,
                  backgroundColor: colors.card,
                  borderWidth: 1,
                  borderColor: colors.border,
                  color: colors.ink,
                  fontSize: 12,
                }}
              />
              <BouncyPressable
                disabled={busy || customizing || !promptText.trim()}
                onPress={() => void submitPrompt()}
                style={{
                  height: 38,
                  paddingHorizontal: 12,
                  borderRadius: 12,
                  backgroundColor: colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: !promptText.trim() || customizing ? 0.55 : 1,
                }}
              >
                <Send size={14} color="#FFFFFF" />
              </BouncyPressable>
            </View>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
              {MOBILE_QUICK_PROMPTS.map((q) => (
                <BouncyPressable
                  key={q}
                  disabled={busy || customizing}
                  onPress={() => void submitPrompt(q)}
                  style={{
                    paddingHorizontal: 9,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.border,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.ink }}>
                    ✦ {q}
                  </Text>
                </BouncyPressable>
              ))}
            </View>
            {lastPrompt?.explanation_vi ? (
              <Text style={{ fontSize: 11, color: colors.primary, fontWeight: "700", lineHeight: 16 }}>
                ✓ {lastPrompt.explanation_vi}
              </Text>
            ) : null}
          </View>
        ) : null}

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

        {/* DAY VIEW: Sáng / Trưa / Tối kèm ảnh minh họa */}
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

                  <View style={{ gap: 10 }}>
                    {(slot.items || []).map((item: any) => {
                      const isDone = item.status === "completed";
                      const isLifestyle = item.kind === "lifestyle";
                      return (
                        <View
                          key={`${slot.key}-${item.id}`}
                          style={{
                            borderRadius: 16,
                            backgroundColor: colors.card,
                            borderWidth: 1,
                            borderColor: isDone ? colors.primary + "55" : colors.border,
                            overflow: "hidden",
                          }}
                        >
                          {/* Ảnh minh họa cho mỗi bài học / hoạt động */}
                          <View style={{ height: 110, width: "100%", backgroundColor: colors.primarySoft }}>
                            {item.image_url ? (
                              <Image
                                source={{ uri: item.image_url }}
                                style={{ width: "100%", height: "100%" }}
                                resizeMode="cover"
                              />
                            ) : (
                              <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
                                <SlotIcon size={28} color={colors.primary} />
                              </View>
                            )}
                            <View
                              style={{
                                position: "absolute",
                                top: 8,
                                left: 8,
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 4,
                                paddingHorizontal: 8,
                                paddingVertical: 3.5,
                                borderRadius: 999,
                                backgroundColor: isLifestyle ? "rgba(217,119,6,0.9)" : "rgba(15,118,110,0.9)",
                              }}
                            >
                              {isLifestyle ? (
                                <Coffee size={10.5} color="#FFFFFF" />
                              ) : (
                                <Video size={10.5} color="#FFFFFF" />
                              )}
                              <Text style={{ fontSize: 10, fontWeight: "800", color: "#FFFFFF" }}>
                                {sourceTagVi(item)}
                              </Text>
                            </View>
                            <View
                              style={{
                                position: "absolute",
                                bottom: 8,
                                right: 8,
                                flexDirection: "row",
                                alignItems: "center",
                                gap: 3,
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: 999,
                                backgroundColor: "rgba(0,0,0,0.65)",
                              }}
                            >
                              <Clock size={10.5} color="#FFFFFF" />
                              <Text style={{ fontSize: 10, fontWeight: "800", color: "#FFFFFF" }}>
                                {item.duration_minutes} phút
                              </Text>
                            </View>
                          </View>

                          <View style={{ padding: 11, gap: 6 }}>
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
                                <CheckCircle2 size={13} color={isDone ? colors.primary : "#FFFFFF"} />
                                <Text
                                  style={{
                                    fontSize: 11.5,
                                    fontWeight: "800",
                                    color: isDone ? colors.primary : "#FFFFFF",
                                  }}
                                >
                                  {isDone ? "Đã xong" : "Hoàn thành"}
                                </Text>
                              </BouncyPressable>
                              {!isLifestyle && !isDone && onSwapItem ? (
                                <BouncyPressable
                                  disabled={busy}
                                  onPress={() => onSwapItem(item.id)}
                                  style={{
                                    paddingHorizontal: 10,
                                    paddingVertical: 8,
                                    borderRadius: 11,
                                    borderWidth: 1,
                                    borderColor: colors.border,
                                    backgroundColor: colors.surfaceAlt,
                                    alignItems: "center",
                                    justifyContent: "center",
                                  }}
                                >
                                  <RefreshCw size={13} color={colors.inkMuted} />
                                </BouncyPressable>
                              ) : null}
                            </View>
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
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: d.is_today ? colors.primary : colors.border,
                  backgroundColor: d.is_today ? colors.primarySoft : colors.surfaceAlt,
                  gap: 4,
                }}
              >
                <View style={{ gap: 3 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                    <Text style={{ fontSize: 13, fontWeight: "900", color: colors.ink }}>
                      {d.day_label_vi}
                    </Text>
                    {d.is_today ? (
                      <View
                        style={{
                          paddingHorizontal: 7,
                          paddingVertical: 2,
                          borderRadius: 999,
                          backgroundColor: colors.primary + "22",
                        }}
                      >
                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                          Hôm nay
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "700",
                      color: colors.primary,
                      lineHeight: 16,
                    }}
                  >
                    {d.focus_vi}
                  </Text>
                </View>
                <Text style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 16 }} numberOfLines={2}>
                  <Text style={{ fontWeight: "800", color: colors.ink }}>Sáng: </Text>
                  {d.morning_hint}
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 16 }} numberOfLines={2}>
                  <Text style={{ fontWeight: "800", color: colors.ink }}>Trưa: </Text>
                  {d.midday_hint}
                </Text>
                <Text style={{ fontSize: 11.5, color: colors.textSecondary, lineHeight: 16 }} numberOfLines={2}>
                  <Text style={{ fontWeight: "800", color: colors.ink }}>Tối: </Text>
                  {d.evening_hint}
                </Text>
              </View>
            ))}
          </View>
        )}

        {/* MONTH VIEW */}
        {horizon === "month" && (
          <View style={{ gap: 8 }}>
            <Text style={{ fontSize: 12, fontWeight: "900", color: colors.primary }}>
              Nhịp sinh học {roadmap.month?.month_label_vi || "tháng này"}
            </Text>
            {monthWeeks.map((wk: any) => (
              <View
                key={wk.week_number}
                style={{
                  padding: 12,
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: wk.is_current ? colors.primary : colors.border,
                  backgroundColor: wk.is_current ? colors.primarySoft : colors.surfaceAlt,
                  gap: 4,
                }}
              >
                <Text style={{ fontSize: 13, fontWeight: "900", color: colors.ink }}>
                  {wk.title_vi}
                </Text>
                <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}>
                  {wk.goal_vi}
                </Text>
                <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                  Nhịp đề xuất: {wk.rhythm_vi}
                </Text>
              </View>
            ))}
          </View>
        )}
      </View>

      {/* Bài tập gợi ý thêm (ngoài lộ trình AI) */}
      {outsideSuggestions.length > 0 && (
        <View style={[styles.wrap, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ gap: 3 }}>
            <Text style={{ fontSize: 13.5, fontWeight: "900", color: colors.ink }}>
              ✦ Bài tập gợi ý thêm (ngoài lộ trình AI)
            </Text>
            <Text style={{ fontSize: 11.5, color: colors.inkMuted, lineHeight: 16 }}>
              Bấm thêm để hệ thống tự xếp bài vào đúng nhóm Sáng, Trưa – Chiều hoặc Tối phù hợp nhất.
            </Text>
          </View>

          <View style={{ gap: 10 }}>
            {outsideSuggestions.slice(0, 4).map((rec: any) => (
              <View
                key={`outside-${rec.id}`}
                style={{
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceAlt,
                  overflow: "hidden",
                }}
              >
                {rec.image_url ? (
                  <View style={{ height: 96, width: "100%" }}>
                    <Image
                      source={{ uri: rec.image_url }}
                      style={{ width: "100%", height: "100%" }}
                      resizeMode="cover"
                    />
                    {rec.recommended_slot_label_vi ? (
                      <View
                        style={{
                          position: "absolute",
                          top: 8,
                          left: 8,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                          backgroundColor: "rgba(0,0,0,0.68)",
                        }}
                      >
                        <Text style={{ fontSize: 10, fontWeight: "800", color: "#FFFFFF" }}>
                          Xếp vào: {rec.recommended_slot_label_vi}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                ) : null}
                <View style={{ padding: 11, gap: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: colors.ink }} numberOfLines={2}>
                    {rec.title}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: colors.inkMuted }} numberOfLines={2}>
                    {rec.short_description || rec.description_vi}
                  </Text>
                  <View style={{ flexDirection: "row", gap: 7, marginTop: 2 }}>
                    <BouncyPressable
                      disabled={busy}
                      onPress={() => onOpenExercise(rec)}
                      style={{
                        flex: 1,
                        paddingVertical: 8,
                        borderRadius: 10,
                        borderWidth: 1,
                        borderColor: colors.border,
                        backgroundColor: colors.card,
                        alignItems: "center",
                      }}
                    >
                      <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.ink }}>
                        Xem &amp; Tập
                      </Text>
                    </BouncyPressable>
                    {onAddSuggestedExercise ? (
                      <BouncyPressable
                        disabled={busy}
                        onPress={() => onAddSuggestedExercise(rec.id, rec.recommended_slot)}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 4,
                          paddingVertical: 8,
                          borderRadius: 10,
                          backgroundColor: colors.primary,
                        }}
                      >
                        <Plus size={12} color="#FFFFFF" />
                        <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#FFFFFF" }}>
                          Thêm lộ trình
                        </Text>
                      </BouncyPressable>
                    ) : null}
                  </View>
                </View>
              </View>
            ))}
          </View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 14,
    gap: 12,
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
    borderRadius: 11,
  },
  slotBox: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 12,
    gap: 10,
  },
});
