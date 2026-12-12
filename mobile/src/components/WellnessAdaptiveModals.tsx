import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as Haptics from "expo-haptics";
import {
  Calendar,
  CheckCircle2,
  Flame,
  Plus,
  Sliders,
  Sparkles,
  Target,
  X,
} from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { WELLNESS_CATEGORY_LABELS_VI } from "@/components/WellnessPracticeModal";
import { useResponsive } from "@/utils/responsive";

export interface CelebrationData {
  outcome: "completed" | "skipped";
  encouragement_vi: string;
  completed_today_count: number;
  next_recommendations: any[];
}

const CHECKIN_PRESETS = [
  { label: "Hơi quá tải", mood: 2, energy: 2, mins: 5 },
  { label: "Mệt nhẹ", mood: 3, energy: 2, mins: 10 },
  { label: "Ổn định", mood: 4, energy: 3, mins: 15 },
  { label: "Tràn năng lượng", mood: 5, energy: 5, mins: 20 },
];

const FOCUS_AREA_OPTIONS = [
  { key: "calm_mind", label: "Làm dịu tâm trí" },
  { key: "sleep_rest", label: "Ngủ ngon & Phục hồi" },
  { key: "daily_rhythm", label: "Nhịp sinh hoạt đều" },
  { key: "emotional_clarity", label: "Hiểu rõ cảm xúc" },
  { key: "social_connection", label: "Kết nối nhẹ nhàng" },
];

const PACE_OPTIONS = [
  { key: "ultra_gentle", label: "Rất dịu nhẹ", desc: "1–2 bước nhỏ, không áp lực" },
  { key: "gentle", label: "Nhẹ nhàng", desc: "Cân bằng và đều đặn mỗi ngày" },
  { key: "moderate", label: "Chủ động", desc: "Đa dạng bài tập sâu hơn" },
] as const;

export function DailyAdaptiveCheckinModal({
  visible,
  busy,
  onClose,
  onSubmit,
}: {
  visible: boolean;
  busy: boolean;
  onClose: () => void;
  onSubmit: (payload: {
    mood_score: number;
    mood_label: string;
    energy_level: number;
    available_minutes: number;
    note?: string;
    wants_adjustment: boolean;
  }) => void;
}) {
  const { colors } = useTheme();
  const r = useResponsive();
  const [moodScore, setMoodScore] = useState(3);
  const [moodLabel, setMoodLabel] = useState("Ổn định");
  const [energyLevel, setEnergyLevel] = useState(3);
  const [availableMinutes, setAvailableMinutes] = useState(10);
  const [note, setNote] = useState("");

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: colors.card, padding: r.isCompact ? 16 : 20 }]}>
          <View style={styles.headRow}>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text style={[styles.title, { color: colors.ink, fontSize: r.fs(18) }]}>
                Check-in thích ứng hôm nay
              </Text>
              <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, marginTop: 2 }}>
                Hệ thống sẽ đề xuất điều chỉnh lộ trình khớp với năng lượng hiện tại của bạn.
              </Text>
            </View>
            <Pressable onPress={onClose} style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}>
              <X size={18} color={colors.inkMuted} />
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: r.modalScrollMaxH }} contentContainerStyle={{ gap: 14 }} showsVerticalScrollIndicator={false}>
            {/* 1-tap Presets */}
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>CHỌN NHANH TRẠNG THÁI</Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
                {CHECKIN_PRESETS.map((p) => {
                  const active = moodLabel === p.label && moodScore === p.mood;
                  return (
                    <BouncyPressable
                      key={p.label}
                      onPress={() => {
                        void Haptics.selectionAsync();
                        setMoodScore(p.mood);
                        setMoodLabel(p.label);
                        setEnergyLevel(p.energy);
                        setAvailableMinutes(p.mins);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text style={{ fontSize: 12.5, fontWeight: "800", color: active ? "#FFFFFF" : colors.ink }}>
                        {p.label}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </View>
            </View>

            {/* Mood 1-5 */}
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
                TÂM TRẠNG (1 RẤT NẶNG → 5 RẤT TỐT)
              </Text>
              <View style={styles.scaleRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <BouncyPressable
                    key={`m-${n}`}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setMoodScore(n);
                    }}
                    style={[
                      styles.scaleBtn,
                      {
                        backgroundColor: moodScore === n ? colors.primary : colors.surfaceAlt,
                        borderColor: moodScore === n ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 15, fontWeight: "900", color: moodScore === n ? "#FFFFFF" : colors.ink }}>
                      {n}
                    </Text>
                  </BouncyPressable>
                ))}
              </View>
            </View>

            {/* Energy 1-5 */}
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
                NĂNG LƯỢNG CƠ THỂ (1 KIỆT SỨC → 5 DỒI DÀO)
              </Text>
              <View style={styles.scaleRow}>
                {[1, 2, 3, 4, 5].map((n) => (
                  <BouncyPressable
                    key={`e-${n}`}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setEnergyLevel(n);
                    }}
                    style={[
                      styles.scaleBtn,
                      {
                        backgroundColor: energyLevel === n ? colors.warm : colors.surfaceAlt,
                        borderColor: energyLevel === n ? colors.warm : colors.border,
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 15, fontWeight: "900", color: energyLevel === n ? "#FFFFFF" : colors.ink }}>
                      {n}
                    </Text>
                  </BouncyPressable>
                ))}
              </View>
            </View>

            {/* Available minutes */}
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>THỜI GIAN BẠN CÓ HÔM NAY</Text>
              <View style={styles.scaleRow}>
                {[5, 10, 15, 20, 30].map((m) => (
                  <BouncyPressable
                    key={`min-${m}`}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setAvailableMinutes(m);
                    }}
                    style={[
                      styles.scaleBtn,
                      {
                        backgroundColor: availableMinutes === m ? colors.primarySoft : colors.surfaceAlt,
                        borderColor: availableMinutes === m ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: "800",
                        color: availableMinutes === m ? colors.primary : colors.inkMuted,
                      }}
                    >
                      {m}p
                    </Text>
                  </BouncyPressable>
                ))}
              </View>
            </View>

            {/* Optional Note */}
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>GHI CHÚ NGẮN (KHÔNG BẮT BUỘC)</Text>
              <TextInput
                value={note}
                onChangeText={setNote}
                placeholder="VD: Hôm nay hơi mất ngủ nên muốn bài tập nhẹ..."
                placeholderTextColor={colors.inkMuted}
                multiline
                style={[
                  styles.textArea,
                  { backgroundColor: colors.surfaceAlt, color: colors.ink, borderColor: colors.border },
                ]}
              />
            </View>
          </ScrollView>

          <BouncyPressable
            disabled={busy}
            onPress={() =>
              onSubmit({
                mood_score: moodScore,
                mood_label: moodLabel,
                energy_level: energyLevel,
                available_minutes: availableMinutes,
                note: note.trim() || undefined,
                wants_adjustment: true,
              })
            }
            style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
          >
            {busy ? (
              <ActivityIndicator color="#FFFFFF" />
            ) : (
              <>
                <Sparkles size={17} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontSize: 14.5, fontWeight: "800" }}>
                  Gửi check-in & Đề xuất điều chỉnh
                </Text>
              </>
            )}
          </BouncyPressable>
        </View>
      </View>
    </Modal>
  );
}

export function WellnessCelebrationModal({
  data,
  addingId,
  onClose,
  onPracticeNow,
  onAddToday,
}: {
  data: CelebrationData | null;
  addingId: string | null;
  onClose: () => void;
  onPracticeNow: (exercise: any) => void;
  onAddToday: (exercise: any) => void;
}) {
  const { colors } = useTheme();
  const r = useResponsive();
  if (!data) return null;

  return (
    <Modal visible={Boolean(data)} animationType="fade" transparent onRequestClose={onClose}>
      <View style={[styles.centerBackdrop, { padding: r.isCompact ? 14 : 20 }]}>
        <View
          style={[
            styles.celebrationCard,
            {
              backgroundColor: colors.card,
              borderColor: colors.border,
              padding: r.isCompact ? 16 : 20,
              maxHeight: r.isShort ? "88%" : "82%",
            },
          ]}
        >
          <View style={[styles.celebIcon, { backgroundColor: colors.primarySoft }]}>
            {data.outcome === "completed" ? (
              <CheckCircle2 size={32} color={colors.primary} />
            ) : (
              <Sparkles size={30} color={colors.primary} />
            )}
          </View>

          <Text style={[styles.celebTitle, { color: colors.ink }]}>
            {data.outcome === "completed"
              ? `Tuyệt vời! (${data.completed_today_count} bài tập hôm nay)`
              : "Lắng nghe nhịp độ của bạn"}
          </Text>
          <Text style={{ fontSize: 13.5, color: colors.textSecondary, textAlign: "center", lineHeight: 20 }}>
            {data.encouragement_vi}
          </Text>

          {data.next_recommendations.length > 0 && (
            <View style={{ width: "100%", gap: 8, marginTop: 6 }}>
              <Text style={{ fontSize: 12, fontWeight: "800", color: colors.inkMuted }}>
                GỢI Ý BƯỚC TIẾP THEO PHÙ HỢP VỚI BẠN
              </Text>
              <ScrollView style={{ maxHeight: r.isShort ? 180 : 220 }} contentContainerStyle={{ gap: 8 }}>
                {data.next_recommendations.slice(0, 3).map((rec: any) => (
                  <View
                    key={rec.id}
                    style={[
                      styles.recCard,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                        flexDirection: r.isCompact ? "column" : "row",
                        alignItems: r.isCompact ? "stretch" : "center",
                      },
                    ]}
                  >
                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                        {WELLNESS_CATEGORY_LABELS_VI[rec.category] || rec.category} • {rec.duration_minutes || 5}p
                      </Text>
                      <Text style={{ fontSize: r.fs(13.5), fontWeight: "800", color: colors.ink }} numberOfLines={2}>
                        {rec.title}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", gap: 6, justifyContent: r.isCompact ? "flex-end" : "center" }}>
                      <BouncyPressable
                        onPress={() => onPracticeNow(rec)}
                        style={[styles.miniBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.ink }}>Tập</Text>
                      </BouncyPressable>
                      <BouncyPressable
                        disabled={addingId === rec.id}
                        onPress={() => onAddToday(rec)}
                        style={[styles.miniBtn, { backgroundColor: colors.primary, borderColor: colors.primary }]}
                      >
                        <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#FFFFFF" }}>
                          {addingId === rec.id ? "..." : "+ Thêm"}
                        </Text>
                      </BouncyPressable>
                    </View>
                  </View>
                ))}
              </ScrollView>
            </View>
          )}

          <BouncyPressable
            onPress={onClose}
            style={[styles.primaryBtn, { backgroundColor: colors.primary, width: "100%", marginTop: 4 }]}
          >
            <Text style={{ color: "#FFFFFF", fontSize: 14.5, fontWeight: "800" }}>Tiếp tục hành trình</Text>
          </BouncyPressable>
        </View>
      </View>
    </Modal>
  );
}

export function WellnessGoalsPanel({
  planData,
  savingBaseline,
  onSaveBaseline,
}: {
  planData: any;
  savingBaseline: boolean;
  onSaveBaseline: (payload: {
    focus_areas: string[];
    daily_time_minutes: number;
    preferred_pace: "ultra_gentle" | "gentle" | "moderate";
    personal_note?: string;
  }) => void;
}) {
  const { colors } = useTheme();
  const profile = planData?.plan?.needs_profile || {};
  const [focusAreas, setFocusAreas] = useState<string[]>(
    Array.isArray(profile.focus_areas) && profile.focus_areas.length > 0
      ? profile.focus_areas
      : ["calm_mind", "daily_rhythm"]
  );
  const [dailyMinutes, setDailyMinutes] = useState<number>(profile.daily_time_minutes || 10);
  const [pace, setPace] = useState<"ultra_gentle" | "gentle" | "moderate">(
    profile.preferred_pace === "ultra_gentle" || profile.preferred_pace === "moderate"
      ? profile.preferred_pace
      : "gentle"
  );

  useEffect(() => {
    if (Array.isArray(profile.focus_areas) && profile.focus_areas.length > 0) {
      setFocusAreas(profile.focus_areas);
    }
    if (profile.daily_time_minutes) setDailyMinutes(profile.daily_time_minutes);
    if (
      profile.preferred_pace === "ultra_gentle" ||
      profile.preferred_pace === "gentle" ||
      profile.preferred_pace === "moderate"
    ) {
      setPace(profile.preferred_pace);
    }
  }, [planData?.plan?.updated_at]);

  const weeklyGoals: any[] = Array.isArray(planData?.plan?.weekly_goals)
    ? planData.plan.weekly_goals
    : [];
  const monthlyGoals: any[] = Array.isArray(planData?.plan?.monthly_goals)
    ? planData.plan.monthly_goals
    : [];
  const weeklyReview = planData?.weekly_review || {};

  const toggleFocus = (key: string) => {
    void Haptics.selectionAsync();
    setFocusAreas((prev) =>
      prev.includes(key) ? (prev.length > 1 ? prev.filter((k) => k !== key) : prev) : [...prev, key]
    );
  };

  return (
    <View style={{ gap: 12 }}>
      {/* Weekly Review Stats */}
      <View style={[styles.panelCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Flame size={18} color={colors.warm} />
          <Text style={{ fontSize: 15, fontWeight: "900", color: colors.ink }}>
            Nhịp độ 7 ngày gần đây
          </Text>
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          <View style={[styles.statBox, { backgroundColor: colors.primarySoft }]}>
            <Text style={{ fontSize: 20, fontWeight: "900", color: colors.primary }}>
              {weeklyReview.completed_activities ?? 0}
            </Text>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.primary }}>
              Bài tập xong
            </Text>
          </View>
          <View style={[styles.statBox, { backgroundColor: colors.warmSoft }]}>
            <Text style={{ fontSize: 20, fontWeight: "900", color: colors.warm }}>
              {weeklyReview.checkins_count ?? 0}
            </Text>
            <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.warm }}>
              Lần check-in
            </Text>
          </View>
        </View>
        {weeklyReview.summary_vi ? (
          <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 19 }}>
            {weeklyReview.summary_vi}
          </Text>
        ) : null}
      </View>

      {/* Weekly & Monthly Goals */}
      {(weeklyGoals.length > 0 || monthlyGoals.length > 0) && (
        <View style={[styles.panelCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
            <Target size={18} color={colors.primary} />
            <Text style={{ fontSize: 15, fontWeight: "900", color: colors.ink }}>
              Mục tiêu tuần & tháng của bạn
            </Text>
          </View>

          {weeklyGoals.length > 0 && (
            <View style={{ gap: 6 }}>
              <Text style={[styles.fieldLabel, { color: colors.primary }]}>MỤC TIÊU TUẦN</Text>
              {weeklyGoals.map((g, i) => (
                <View key={g.id || `wg-${i}`} style={[styles.goalRow, { backgroundColor: colors.surfaceAlt }]}>
                  <CheckCircle2 size={15} color={colors.primary} style={{ marginTop: 2 }} />
                  <Text style={{ flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 19 }}>
                    {g.title}
                  </Text>
                </View>
              ))}
            </View>
          )}

          {monthlyGoals.length > 0 && (
            <View style={{ gap: 6, marginTop: 4 }}>
              <Text style={[styles.fieldLabel, { color: colors.warm }]}>HƯỚNG TỚI TRONG THÁNG</Text>
              {monthlyGoals.map((g, i) => (
                <View key={g.id || `mg-${i}`} style={[styles.goalRow, { backgroundColor: colors.surfaceAlt }]}>
                  <Calendar size={15} color={colors.warm} style={{ marginTop: 2 }} />
                  <Text style={{ flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 19 }}>
                    {g.title}
                  </Text>
                </View>
              ))}
            </View>
          )}
        </View>
      )}

      {/* Baseline Customizer */}
      <View style={[styles.panelCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <Sliders size={18} color={colors.primary} />
          <Text style={{ fontSize: 15, fontWeight: "900", color: colors.ink }}>
            Cá nhân hóa Lộ trình nền
          </Text>
        </View>
        <Text style={{ fontSize: 12.5, color: colors.inkMuted, lineHeight: 18 }}>
          Chọn trọng tâm, thời lượng và nhịp độ bạn thấy thoải mái — AI sẽ tự động tinh chỉnh bài tập mỗi ngày.
        </Text>

        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>TRỌNG TÂM CHĂM SÓC</Text>
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7 }}>
            {FOCUS_AREA_OPTIONS.map((opt) => {
              const active = focusAreas.includes(opt.key);
              return (
                <BouncyPressable
                  key={opt.key}
                  onPress={() => toggleFocus(opt.key)}
                  style={[
                    styles.chip,
                    {
                      backgroundColor: active ? colors.primary : colors.surfaceAlt,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: active ? "#FFFFFF" : colors.ink }}>
                    {active ? "✓ " : ""}{opt.label}
                  </Text>
                </BouncyPressable>
              );
            })}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>THỜI LƯỢNG MỖI NGÀY</Text>
          <View style={styles.scaleRow}>
            {[5, 10, 15, 20, 30].map((m) => (
              <BouncyPressable
                key={`bm-${m}`}
                onPress={() => {
                  void Haptics.selectionAsync();
                  setDailyMinutes(m);
                }}
                style={[
                  styles.scaleBtn,
                  {
                    backgroundColor: dailyMinutes === m ? colors.primarySoft : colors.surfaceAlt,
                    borderColor: dailyMinutes === m ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: dailyMinutes === m ? colors.primary : colors.inkMuted,
                  }}
                >
                  {m}p
                </Text>
              </BouncyPressable>
            ))}
          </View>
        </View>

        <View style={{ gap: 6 }}>
          <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>NHỊP ĐỘ ƯU TIÊN</Text>
          <View style={{ gap: 7 }}>
            {PACE_OPTIONS.map((p) => {
              const active = pace === p.key;
              return (
                <BouncyPressable
                  key={p.key}
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setPace(p.key);
                  }}
                  style={[
                    styles.paceRow,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: active ? colors.primary : colors.ink }}>
                      {p.label}
                    </Text>
                    <Text style={{ fontSize: 12, color: colors.inkMuted }}>{p.desc}</Text>
                  </View>
                  {active && <CheckCircle2 size={18} color={colors.primary} />}
                </BouncyPressable>
              );
            })}
          </View>
        </View>

        <BouncyPressable
          disabled={savingBaseline}
          onPress={() =>
            onSaveBaseline({
              focus_areas: focusAreas,
              daily_time_minutes: dailyMinutes,
              preferred_pace: pace,
            })
          }
          style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 4 }]}
        >
          {savingBaseline ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <Text style={{ color: "#FFFFFF", fontSize: 14, fontWeight: "800" }}>
              Lưu cấu hình & Cập nhật lộ trình
            </Text>
          )}
        </BouncyPressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10,18,16,0.58)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    gap: 14,
    maxHeight: "88%",
  },
  headRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 0.4,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 8,
    borderRadius: 999,
  },
  scaleRow: {
    flexDirection: "row",
    gap: 8,
  },
  scaleBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  textArea: {
    minHeight: 74,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    fontSize: 13.5,
    textAlignVertical: "top",
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(10,18,16,0.58)",
    justifyContent: "center",
    padding: 20,
  },
  celebrationCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 10,
  },
  celebIcon: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
  },
  celebTitle: {
    fontSize: 17.5,
    fontWeight: "900",
    textAlign: "center",
  },
  recCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  miniBtn: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  panelCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 16,
    gap: 12,
  },
  statBox: {
    flex: 1,
    borderRadius: 16,
    padding: 12,
    alignItems: "center",
    gap: 2,
  },
  goalRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 11,
    borderRadius: 13,
  },
  paceRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    borderRadius: 15,
    borderWidth: 1,
  },
});
