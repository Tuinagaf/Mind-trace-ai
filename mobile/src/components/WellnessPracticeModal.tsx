import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import YoutubePlayer from "react-native-youtube-iframe";
import * as Haptics from "expo-haptics";
import {
  CheckCircle2,
  Circle,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  SkipForward,
  Sparkles,
  Timer,
  X,
} from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { useResponsive } from "@/utils/responsive";

export const WELLNESS_CATEGORY_LABELS_VI: Record<string, string> = {
  breathing: "Hít thở thư giãn",
  grounding: "Định tâm & Ổn định",
  sleep_hygiene: "Vệ sinh giấc ngủ",
  gentle_movement: "Vận động dịu nhẹ",
  reflection: "Suy ngẫm & Viết",
  focus_study: "Tập trung & Học tập",
  self_compassion: "Tự trắc ẩn",
  social: "Kết nối nhẹ nhàng",
  rest: "Nghỉ ngơi phục hồi",
};

export function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

interface WellnessPracticeModalProps {
  exercise: any | null;
  inTodayPlan: boolean;
  busy: boolean;
  onClose: () => void;
  onFeedback: (outcome: "completed" | "swapped" | "skipped") => void;
}

export function WellnessPracticeModal({
  exercise,
  inTodayPlan,
  busy,
  onClose,
  onFeedback,
}: WellnessPracticeModalProps) {
  const { colors } = useTheme();
  const r = useResponsive();
  const totalSeconds = Math.max(1, Number(exercise?.duration_minutes || 5)) * 60;
  const [remainingSec, setRemainingSec] = useState(totalSeconds);
  const [running, setRunning] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [checkedSteps, setCheckedSteps] = useState<Record<number, boolean>>({});
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    setRemainingSec(Math.max(1, Number(exercise?.duration_minutes || 5)) * 60);
    setRunning(false);
    setExpanded(false);
    setCheckedSteps({});
    return () => {
      if (intervalRef.current) clearInterval(intervalRef.current);
    };
  }, [exercise?.id, exercise?.duration_minutes]);

  useEffect(() => {
    if (!running) {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      return;
    }
    intervalRef.current = setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          setRunning(false);
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [running]);

  if (!exercise) return null;

  const ytId = extractYoutubeId(exercise.youtube_url || exercise.video_url);
  const steps: string[] = Array.isArray(exercise.guide_steps) ? exercise.guide_steps : [];
  const checkedCount = Object.values(checkedSteps).filter(Boolean).length;
  const isDone = Boolean(exercise.completed || exercise.status === "completed");
  const timerPct =
    totalSeconds > 0 ? Math.min(100, Math.round(((totalSeconds - remainingSec) / totalSeconds) * 100)) : 0;
  const mins = Math.floor(remainingSec / 60);
  const secs = remainingSec % 60;
  const catLabel = WELLNESS_CATEGORY_LABELS_VI[exercise.category] || exercise.category || "Chăm sóc tâm trí";

  const toggleStep = (idx: number) => {
    void Haptics.selectionAsync();
    setCheckedSteps((prev) => ({ ...prev, [idx]: !prev[idx] }));
  };

  return (
    <Modal visible={Boolean(exercise)} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.card,
              padding: r.isCompact ? 16 : 20,
              gap: r.isShort ? 10 : 14,
              height: expanded ? "94%" : "58%",
              maxHeight: expanded ? "95%" : "60%",
            },
          ]}
        >
          {/* Tap-to-Expand Handle Bar (1st tap opens half-screen, 2nd tap expands full-screen) */}
          <Pressable
            onPress={() => {
              void Haptics.selectionAsync();
              setExpanded((prev) => !prev);
            }}
            style={{
              alignItems: "center",
              paddingTop: 2,
              paddingBottom: 6,
              gap: 4,
            }}
          >
            <View
              style={{
                width: 44,
                height: 4.5,
                borderRadius: 999,
                backgroundColor: colors.border,
              }}
            />
            <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
              {expanded ? "Chạm để thu gọn nửa màn hình" : "Chạm để mở rộng toàn màn hình"}
            </Text>
          </Pressable>

          {/* Header */}
          <View style={styles.headerRow}>
            <Pressable
              onPress={() => {
                void Haptics.selectionAsync();
                setExpanded((prev) => !prev);
              }}
              style={{ flex: 1, minWidth: 0, gap: 4 }}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <View style={[styles.pill, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ fontSize: r.fs(11), fontWeight: "800", color: colors.primary }}>
                    {catLabel}
                  </Text>
                </View>
                <View style={[styles.pill, { backgroundColor: colors.surfaceAlt }]}>
                  <Text style={{ fontSize: r.fs(11), fontWeight: "700", color: colors.inkMuted }}>
                    {exercise.duration_minutes || 5} phút
                  </Text>
                </View>
                {isDone ? (
                  <View style={[styles.pill, { backgroundColor: "#DCFCE7" }]}>
                    <Text style={{ fontSize: r.fs(11), fontWeight: "800", color: "#15803D" }}>
                      ✓ Đã hoàn thành
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={[styles.title, { color: colors.ink, fontSize: r.fs(17.5) }]} numberOfLines={2}>
                {exercise.title}
              </Text>
            </Pressable>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
              <Pressable
                onPress={() => {
                  void Haptics.selectionAsync();
                  setExpanded((prev) => !prev);
                }}
                hitSlop={10}
                style={[styles.closeBtn, { backgroundColor: colors.primarySoft }]}
              >
                {expanded ? (
                  <Minimize2 size={16} color={colors.primary} />
                ) : (
                  <Maximize2 size={16} color={colors.primary} />
                )}
              </Pressable>
              <Pressable
                onPress={onClose}
                hitSlop={10}
                style={[styles.closeBtn, { backgroundColor: colors.surfaceAlt }]}
              >
                <X size={19} color={colors.inkMuted} />
              </Pressable>
            </View>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
            showsVerticalScrollIndicator={false}
          >
            {/* Video Player if YouTube URL exists */}
            {ytId ? (
              <View style={styles.videoBox}>
                <YoutubePlayer height={r.videoHeight} play={false} videoId={ytId} />
              </View>
            ) : null}

            {/* Responsive 2-Row Guided Countdown Timer — never clips on 375pt iPhone 8 */}
            <View
              style={[
                styles.timerCard,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                  <View style={[styles.timerIcon, { backgroundColor: colors.primarySoft }]}>
                    <Timer size={16} color={colors.primary} />
                  </View>
                  <Text
                    style={{ fontSize: r.fs(12.5), fontWeight: "800", color: colors.ink, flexShrink: 1 }}
                    numberOfLines={1}
                  >
                    Đồng hồ thực hành dẫn nhịp
                  </Text>
                </View>
                <Text
                  style={{
                    fontSize: r.fs(22),
                    fontWeight: "900",
                    color: colors.primary,
                    fontVariant: ["tabular-nums"],
                    flexShrink: 0,
                  }}
                >
                  {String(mins).padStart(2, "0")}:{String(secs).padStart(2, "0")}
                </Text>
              </View>

              <View style={[styles.timerTrack, { backgroundColor: colors.border }]}>
                <View
                  style={[
                    styles.timerFill,
                    { backgroundColor: colors.primary, width: `${timerPct}%` },
                  ]}
                />
              </View>

              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <BouncyPressable
                  onPress={() => {
                    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                    if (remainingSec === 0) {
                      setRemainingSec(totalSeconds);
                      setRunning(true);
                    } else {
                      setRunning((prev) => !prev);
                    }
                  }}
                  style={[styles.timerActionBtn, { backgroundColor: colors.primary, flex: 1 }]}
                >
                  {running ? (
                    <Pause size={15} color="#FFFFFF" />
                  ) : (
                    <Play size={15} color="#FFFFFF" fill="#FFFFFF" />
                  )}
                  <Text style={{ color: "#FFFFFF", fontSize: r.fs(13), fontWeight: "800" }} numberOfLines={1}>
                    {running ? "Tạm dừng" : remainingSec === 0 ? "Tập lại" : "Bắt đầu hẹn giờ"}
                  </Text>
                </BouncyPressable>
                <BouncyPressable
                  onPress={() => {
                    void Haptics.selectionAsync();
                    setRunning(false);
                    setRemainingSec(totalSeconds);
                  }}
                  style={[styles.resetBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <RotateCcw size={15} color={colors.inkMuted} />
                  <Text style={{ fontSize: r.fs(12), fontWeight: "700", color: colors.inkMuted }}>
                    Đặt lại
                  </Text>
                </BouncyPressable>
              </View>

              {remainingSec === 0 && (
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                  ✨ Hết giờ rồi! Bạn hãy bấm “Hoàn thành bài tập” bên dưới nhé.
                </Text>
              )}
            </View>

            {/* Description */}
            <Text style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 21 }}>
              {exercise.short_description ||
                exercise.description_vi ||
                exercise.instructions ||
                exercise.description}
            </Text>

            {/* Interactive Step-by-Step Checklist */}
            {steps.length > 0 && (
              <View style={{ gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <Text style={{ fontSize: 13.5, fontWeight: "800", color: colors.ink, flex: 1 }}>
                    Hướng dẫn từng bước (chạm để đánh dấu)
                  </Text>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary, flexShrink: 0 }}>
                    {checkedCount}/{steps.length}
                  </Text>
                </View>
                {steps.map((st, idx) => {
                  const done = Boolean(checkedSteps[idx]);
                  return (
                    <Pressable
                      key={`wstep-${idx}`}
                      onPress={() => toggleStep(idx)}
                      style={[
                        styles.stepRow,
                        {
                          backgroundColor: done ? colors.primarySoft : colors.surfaceAlt,
                          borderColor: done ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      {done ? (
                        <CheckCircle2 size={18} color={colors.primary} style={{ marginTop: 1 }} />
                      ) : (
                        <Circle size={18} color={colors.inkMuted} style={{ marginTop: 1 }} />
                      )}
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 13.5,
                          lineHeight: 20,
                          color: done ? colors.primary : colors.ink,
                          fontWeight: done ? "700" : "500",
                          textDecorationLine: done ? "line-through" : "none",
                        }}
                      >
                        {idx + 1}. {st}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            {/* Target audiences */}
            {Array.isArray(exercise.target_audiences) && exercise.target_audiences.length > 0 && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {exercise.target_audiences.slice(0, 4).map((aud: string, i: number) => (
                  <View
                    key={`aud-${i}`}
                    style={[styles.pill, { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border }]}
                  >
                    <Text style={{ fontSize: 11, fontWeight: "600", color: colors.inkMuted }}>
                      {aud}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </ScrollView>

          {/* Footer Action Buttons */}
          <View style={{ gap: 8 }}>
            <BouncyPressable
              disabled={busy || isDone}
              onPress={() => onFeedback("completed")}
              style={[
                styles.primaryBtn,
                { backgroundColor: isDone ? colors.surfaceAlt : colors.primary },
              ]}
            >
              {busy ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <CheckCircle2 size={18} color={isDone ? colors.primary : "#FFFFFF"} />
                  <Text
                    style={{
                      color: isDone ? colors.primary : "#FFFFFF",
                      fontWeight: "800",
                      fontSize: 14.5,
                    }}
                  >
                    {isDone ? "Bạn đã hoàn thành bài tập này hôm nay" : "Hoàn thành bài tập"}
                  </Text>
                </>
              )}
            </BouncyPressable>

            {inTodayPlan && !isDone && (
              <View style={{ flexDirection: "row", gap: 8 }}>
                <BouncyPressable
                  disabled={busy}
                  onPress={() => onFeedback("swapped")}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <RefreshCw size={15} color={colors.primary} />
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.ink }}>
                    Đổi bài khác
                  </Text>
                </BouncyPressable>
                <BouncyPressable
                  disabled={busy}
                  onPress={() => onFeedback("skipped")}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <SkipForward size={15} color={colors.inkMuted} />
                  <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.inkMuted }}>
                    Bỏ qua hôm nay
                  </Text>
                </BouncyPressable>
              </View>
            )}
          </View>
        </View>
      </View>
    </Modal>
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
    maxHeight: "90%",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
  },
  title: {
    fontSize: 18,
    fontWeight: "900",
    lineHeight: 24,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  videoBox: {
    borderRadius: 16,
    overflow: "hidden",
    backgroundColor: "#000000",
  },
  timerCard: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 10,
  },
  timerIcon: {
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  timerActionBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 12,
  },
  resetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
  },
  timerTrack: {
    height: 6,
    borderRadius: 999,
    overflow: "hidden",
  },
  timerFill: {
    height: "100%",
    borderRadius: 999,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
});
