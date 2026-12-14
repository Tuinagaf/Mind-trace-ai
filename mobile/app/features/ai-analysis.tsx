import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Brain, CalendarPlus, CheckCircle2, Sparkles, UserCheck } from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";

export default function AiAnalysisScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [statement, setStatement] = useState("");
  const [session, setSession] = useState<any>(null);
  const [customReply, setCustomReply] = useState("");
  const [finalResult, setFinalResult] = useState<any>(null);
  const scrollRef = useRef<any>(null);

  const historyQ = useQuery({
    queryKey: ["deep-questions-history"],
    queryFn: async () => {
      const res = await api.get<any>("/chat/deep-questions/history");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const startMut = useMutation({
    mutationFn: async () =>
      api.post<any>("/chat/deep-questions/start", {
        statement: statement.trim(),
      }),
    onSuccess: (data) => {
      setSession(data);
      setFinalResult(null);
      setStatement("");
    },
    onError: (e: any) => Alert.alert("Không thể bắt đầu", e?.message || "Vui lòng kiểm tra quyền chia sẻ AI trong Cá nhân."),
  });

  const answerMut = useMutation({
    mutationFn: async (body: {
      option_code?: string;
      custom_text?: string;
      finish_early?: boolean;
    }) => {
      const sid = session?.session_id || session?.id;
      return api.post<any>(`/chat/deep-questions/${sid}/answer`, body);
    },
    onSuccess: (data) => {
      setCustomReply("");
      if (data?.completed || data?.result) {
        setFinalResult(data?.result || data);
        setSession(null);
        qc.invalidateQueries({ queryKey: ["deep-questions-history"] });
        qc.invalidateQueries({ queryKey: ["mobile", "dashboard", "stress-summary"] });
      } else {
        setSession(data);
      }
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Vui lòng thử lại."),
  });

  const scheduleMut = useMutation({
    mutationFn: async () => {
      const sched = finalResult?.recommended_schedule || {};
      const schedActs: any[] = Array.isArray(sched?.activities)
        ? sched.activities
        : Array.isArray(finalResult?.recommended_activities)
        ? finalResult.recommended_activities
        : [];
      const recIds: string[] = schedActs
        .map((a: any) => (typeof a === "string" ? a : a?.id || a?.activity_id))
        .filter(Boolean);
      const focusAreas: string[] =
        Array.isArray(sched?.focus_areas) && sched.focus_areas.length > 0
          ? sched.focus_areas
          : ["calm_mind", "daily_rhythm"];
      return api.post("/wellness/schedule-from-analysis", {
        focus_areas: focusAreas,
        activity_ids: recIds,
        preferred_pace: sched?.preferred_pace || "gentle",
        daily_time_minutes: Number(sched?.daily_time_minutes) || 15,
        analysis_summary: (
          finalResult?.summary ||
          finalResult?.summary_vi ||
          sched?.schedule_note_vi ||
          finalResult?.supportive_response ||
          "Lộ trình điều chỉnh từ Phân tích cảm xúc sâu AI"
        ).slice(0, 480),
      });
    },
    onSuccess: async (data: any) => {
      await qc.invalidateQueries({ queryKey: ["mobile", "wellness"] });
      await qc.refetchQueries({ queryKey: ["mobile", "wellness", "plan"] });
      showToast({
        title: "Đã tạo Lộ trình Chăm sóc từ AI!",
        body:
          data?.message_vi ||
          `Đã xếp ${data?.scheduled_count || "các"} bài tập phù hợp vào Lộ trình hôm nay.`,
        variant: "success",
      });
      router.push("/(user)/explore?segment=wellness" as any);
    },
    onError: (e: any) => Alert.alert("Chưa lên lịch được", e?.message || "Vui lòng thử lại."),
  });

  const currentQ = session?.question || session?.next_question || session?.current_question;
  const questionText =
    currentQ?.question_vi || currentQ?.question || currentQ?.text || currentQ?.prompt || "";
  const empathyText = currentQ?.empathy_vi || session?.empathic_reflection || "";
  const dimLabel = currentQ?.dimension_label_vi || "";
  const options: any[] = Array.isArray(currentQ?.options) ? currentQ.options : [];
  const roundNum = session?.round || session?.step || 1;
  const maxRounds = session?.max_rounds || 8;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <ScreenHeader
        title="Phân tích Cảm xúc Sâu AI"
        subtitle="Hỏi sâu thích ứng • Tự lên Lộ trình Chăm sóc"
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
      >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        {finalResult ? (
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.primary },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CheckCircle2 size={20} color={colors.primary} />
                <Text style={[styles.title, { color: colors.primary }]}>
                  Kết quả Phân tích Sâu
                </Text>
              </View>

              <Text style={[styles.body, { color: colors.ink, marginTop: 8 }]}>
                {finalResult.summary_vi ||
                  finalResult.empathic_summary ||
                  finalResult.summary ||
                  "AI đã tổng hợp trạng thái cảm xúc của bạn."}
              </Text>

              {(finalResult.level_label_vi || finalResult.severity_level || finalResult.risk_level) && (
                <View style={[styles.pill, { backgroundColor: colors.warmSoft }]}>
                  <Text style={{ color: colors.warm, fontWeight: "800", fontSize: 12.5 }}>
                    Mức độ ghi nhận:{" "}
                    {finalResult.level_label_vi ||
                      finalResult.severity_level ||
                      finalResult.risk_level}
                  </Text>
                </View>
              )}

              {/* 5-dimension scores if present */}
              {Array.isArray(finalResult.dimensions) && finalResult.dimensions.length > 0 && (
                <View style={{ gap: 8, marginTop: 12 }}>
                  {finalResult.dimensions.map((dim: any, idx: number) => {
                    const isUnmeasured =
                      dim.level === "unmeasured" ||
                      (dim.score_pct === null && dim.score === undefined);
                    const pct = isUnmeasured
                      ? 0
                      : Math.min(100, Math.max(8, Number(dim.score_pct ?? dim.score ?? 0)));
                    return (
                      <View key={`dim-${dim.key || dim.code || idx}`} style={{ gap: 4 }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                          <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.ink, flex: 1 }}>
                            {dim.label_vi || dim.label || dim.name}
                          </Text>
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "800",
                              color: isUnmeasured ? colors.inkMuted : colors.primary,
                              flexShrink: 0,
                            }}
                          >
                            {isUnmeasured ? "Chưa đo" : `${pct}%`}
                          </Text>
                        </View>
                        {!isUnmeasured && (
                          <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
                            <View
                              style={[
                                styles.barFill,
                                { width: `${pct}%`, backgroundColor: colors.primary },
                              ]}
                            />
                          </View>
                        )}
                      </View>
                    );
                  })}
                </View>
              )}

              {/* AI Recommended Wellness Schedule Preview */}
              {Array.isArray(finalResult?.recommended_schedule?.activities) &&
                finalResult.recommended_schedule.activities.length > 0 && (
                  <View
                    style={{
                      marginTop: 14,
                      padding: 13,
                      borderRadius: 16,
                      backgroundColor: colors.primarySoft,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Sparkles size={15} color={colors.primary} />
                      <Text style={{ fontSize: 13, fontWeight: "800", color: colors.primary, flex: 1 }}>
                        Lộ trình AI thiết kế riêng ({finalResult.recommended_schedule.activities.length} bài tập)
                      </Text>
                    </View>
                    {finalResult.recommended_schedule.activities.map((act: any, i: number) => (
                      <View
                        key={`rec-act-${act.id || i}`}
                        style={{
                          flexDirection: "row",
                          justifyContent: "space-between",
                          alignItems: "center",
                          backgroundColor: colors.card,
                          paddingHorizontal: 11,
                          paddingVertical: 9,
                          borderRadius: 12,
                        }}
                      >
                        <Text
                          style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.ink }}
                          numberOfLines={2}
                        >
                          {i + 1}. {act.title}
                        </Text>
                        <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary, marginLeft: 8 }}>
                          {act.duration_minutes || 5}p
                        </Text>
                      </View>
                    ))}
                  </View>
                )}

              <View style={{ gap: 10, marginTop: 16 }}>
                <BouncyPressable
                  onPress={() => scheduleMut.mutate()}
                  disabled={scheduleMut.isPending}
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                >
                  <CalendarPlus size={18} color="#FFFFFF" />
                  <Text style={styles.primaryBtnText}>
                    {scheduleMut.isPending
                      ? "Đang xếp lịch..."
                      : "Đưa vào Lộ trình Chăm sóc ngay"}
                  </Text>
                </BouncyPressable>

                <BouncyPressable
                  onPress={() => router.push("/(user)/experts")}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <UserCheck size={17} color={colors.ink} />
                  <Text style={{ color: colors.ink, fontWeight: "700" }}>
                    Đặt lịch với Chuyên gia phù hợp
                  </Text>
                </BouncyPressable>

                <BouncyPressable onPress={() => setFinalResult(null)}>
                  <Text
                    style={{
                      color: colors.inkMuted,
                      textAlign: "center",
                      fontWeight: "700",
                      marginTop: 4,
                    }}
                  >
                    Bắt đầu phiên hỏi sâu mới
                  </Text>
                </BouncyPressable>
              </View>
            </View>
          </FadeSlideView>
        ) : session && currentQ ? (
          <FadeSlideView key={`round-${roundNum}`} delay={0}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  <Sparkles size={15} color={colors.primary} />
                  <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 12.5 }}>
                    Vòng {roundNum} / {maxRounds}
                  </Text>
                </View>
                {dimLabel ? (
                  <View style={[styles.dimPill, { backgroundColor: colors.primarySoft, flexShrink: 1 }]}>
                    <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }} numberOfLines={1}>
                      {dimLabel}
                    </Text>
                  </View>
                ) : null}
              </View>

              {/* Progress bar */}
              <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt, marginTop: 10 }]}>
                <View
                  style={[
                    styles.barFill,
                    {
                      width: `${Math.min(100, (roundNum / maxRounds) * 100)}%`,
                      backgroundColor: colors.primary,
                    },
                  ]}
                />
              </View>

              {empathyText ? (
                <View style={[styles.empathyBox, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ color: colors.ink, fontSize: 13.5, lineHeight: 20, fontStyle: "italic" }}>
                    “{empathyText}”
                  </Text>
                </View>
              ) : null}

              <Text style={[styles.qTitle, { color: colors.ink }]}>
                {questionText || "Bạn đang cảm thấy thế nào về điều này?"}
              </Text>

              <View style={{ gap: 8, marginTop: 12 }}>
                {options.map((opt: any, idx: number) => {
                  const optCode = String(opt?.option_code || opt?.code || opt?.value || `opt_${idx}`);
                  const optLabel = String(opt?.label_vi || opt?.label || opt?.text || optCode);
                  return (
                    <BouncyPressable
                      key={`${roundNum}-${optCode}-${idx}`}
                      disabled={answerMut.isPending}
                      onPress={() => answerMut.mutate({ option_code: optCode })}
                      style={[
                        styles.optBtn,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <Text style={{ color: colors.ink, fontWeight: "700", fontSize: 14, lineHeight: 20 }}>
                        {optLabel}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </View>

              <TextInput
                value={customReply}
                onChangeText={setCustomReply}
                onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 180)}
                placeholder="Hoặc chia sẻ trực tiếp bằng lời của bạn..."
                placeholderTextColor={colors.inkMuted}
                multiline
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                    color: colors.ink,
                  },
                ]}
              />

              <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                <BouncyPressable
                  disabled={!customReply.trim() || answerMut.isPending}
                  onPress={() => answerMut.mutate({ custom_text: customReply.trim() })}
                  style={[
                    styles.primaryBtn,
                    {
                      flex: 1,
                      backgroundColor: customReply.trim() ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {answerMut.isPending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.primaryBtnText}>Gửi câu trả lời</Text>
                  )}
                </BouncyPressable>

                <BouncyPressable
                  disabled={answerMut.isPending}
                  onPress={() => answerMut.mutate({ finish_early: true })}
                  style={[
                    styles.secondaryBtn,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ color: colors.textSecondary, fontWeight: "700", fontSize: 13 }}>
                    Tổng kết
                  </Text>
                </BouncyPressable>
              </View>
            </View>
          </FadeSlideView>
        ) : (
          <>
            <FadeSlideView delay={0}>
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Brain size={20} color={colors.primary} />
                  <Text style={[styles.title, { color: colors.ink }]}>
                    Điều gì đang làm bạn bận tâm nhất lúc này?
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.inkMuted, marginTop: 6 }]}>
                  Chia sẻ vài câu ngắn, AI sẽ đặt các câu hỏi bám sát đúng chủ đề của bạn để đo chỉ số cảm xúc 5 chiều và thiết kế lộ trình chăm sóc phù hợp.
                </Text>

                <View style={styles.presetRow}>
                  {[
                    "Áp lực công việc & deadline dồn dập",
                    "Khó ngủ, suy nghĩ nhiều vào ban đêm",
                    "Mệt mỏi vì chuyện gia đình / mối quan hệ",
                  ].map((p, idx) => (
                    <BouncyPressable
                      key={`preset-${idx}`}
                      onPress={() => setStatement(p)}
                      style={[styles.presetChip, { backgroundColor: colors.primarySoft }]}
                    >
                      <Text style={{ color: colors.primary, fontSize: 12.5, fontWeight: "700" }}>
                        {p}
                      </Text>
                    </BouncyPressable>
                  ))}
                </View>

                <TextInput
                  value={statement}
                  onChangeText={setStatement}
                  onFocus={() => setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 180)}
                  placeholder="Kể cho Mind Trace nghe điều đang diễn ra với bạn..."
                  placeholderTextColor={colors.inkMuted}
                  multiline
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                      color: colors.ink,
                      minHeight: 100,
                    },
                  ]}
                />

                <BouncyPressable
                  disabled={!statement.trim() || startMut.isPending}
                  onPress={() => startMut.mutate()}
                  style={[
                    styles.primaryBtn,
                    {
                      marginTop: 12,
                      backgroundColor: statement.trim() ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {startMut.isPending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <>
                      <Sparkles size={17} color="#FFFFFF" />
                      <Text style={styles.primaryBtnText}>Bắt đầu phân tích sâu</Text>
                    </>
                  )}
                </BouncyPressable>
              </View>
            </FadeSlideView>

            {(historyQ.data || []).length > 0 && (
              <FadeSlideView delay={70}>
                <Text style={[styles.secHead, { color: colors.ink }]}>
                  Lịch sử phân tích gần đây
                </Text>
                <View style={{ gap: 10 }}>
                  {(historyQ.data || []).slice(0, 6).map((h: any, idx: number) => (
                    <View
                      key={h.id || h.session_id || `hist-${idx}`}
                      style={[
                        styles.histCard,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 14.5 }}>
                        {h.initial_statement || h.topic || h.title || "Phiên phân tích cảm xúc"}
                      </Text>
                      {h.summary_vi || h.summary ? (
                        <Text
                          style={{ color: colors.inkMuted, fontSize: 13, marginTop: 4, lineHeight: 19 }}
                          numberOfLines={3}
                        >
                          {h.summary_vi || h.summary}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              </FadeSlideView>
            )}
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 140 },
  card: { padding: 18, borderRadius: 22, borderWidth: 1 },
  title: { fontSize: 16.5, fontWeight: "800", flex: 1 },
  body: { fontSize: 14, lineHeight: 21 },
  dimPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  empathyBox: { padding: 12, borderRadius: 14, marginTop: 12 },
  qTitle: { fontSize: 17.5, fontWeight: "800", marginTop: 12, lineHeight: 25 },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 10,
  },
  barTrack: { height: 7, borderRadius: 999, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 999 },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  presetChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 12 },
  optBtn: { padding: 13, borderRadius: 15, borderWidth: 1 },
  input: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    minHeight: 74,
    marginTop: 12,
    textAlignVertical: "top",
    fontSize: 14.5,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 16,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "800", flexShrink: 1, textAlign: "center" },
  secondaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    borderRadius: 16,
    borderWidth: 1,
  },
  secHead: { fontSize: 15.5, fontWeight: "800", marginBottom: 8 },
  histCard: { padding: 14, borderRadius: 16, borderWidth: 1 },
});
