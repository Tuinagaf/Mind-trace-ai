import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

export default function AiAnalysisScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [statement, setStatement] = useState("");
  const [session, setSession] = useState<any>(null);
  const [customReply, setCustomReply] = useState("");
  const [finalResult, setFinalResult] = useState<any>(null);

  const historyQ = useQuery({
    queryKey: ["deep-questions-history"],
    queryFn: async () => {
      const res = await api.get<any>("/chat/deep-questions/history");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const startMut = useMutation({
    mutationFn: async () => {
      const res = await api.post<any>("/chat/deep-questions/start", {
        statement: statement.trim(),
      });
      return res;
    },
    onSuccess: (data) => {
      setSession(data);
      setFinalResult(null);
      setStatement("");
    },
    onError: (e: any) => Alert.alert("Không thể bắt đầu", e?.message || "Vui lòng thử lại."),
  });

  const answerMut = useMutation({
    mutationFn: async (body: {
      option_code?: string;
      custom_text?: string;
      finish_early?: boolean;
    }) => {
      const sid = session?.session_id || session?.id;
      const res = await api.post<any>(`/chat/deep-questions/${sid}/answer`, body);
      return res;
    },
    onSuccess: (data) => {
      setCustomReply("");
      if (data?.completed || data?.status === "completed" || data?.result || data?.summary) {
        setFinalResult(data?.result || data);
        setSession(null);
        qc.invalidateQueries({ queryKey: ["deep-questions-history"] });
        qc.invalidateQueries({ queryKey: ["stress-summary"] });
      } else {
        setSession(data);
      }
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Vui lòng thử lại."),
  });

  const scheduleMut = useMutation({
    mutationFn: async () => {
      const sid = finalResult?.session_id || finalResult?.id;
      return api.post("/wellness/schedule-from-analysis", {
        session_id: sid,
        topic: finalResult?.topic || finalResult?.primary_topic || undefined,
      });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["wellness-today"] });
      showToast({
        title: "Đã lên Lộ trình Chăm sóc!",
        body: "Các bài tập phù hợp đã được thêm vào Hôm nay.",
        tone: "success",
      });
      router.push("/(user)/explore");
    },
    onError: (e: any) => Alert.alert("Chưa lên lịch được", e?.message || "Vui lòng thử lại."),
  });

  const currentQ = session?.next_question || session?.current_question || session?.question;

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Phân tích Cảm xúc Sâu AI"
        subtitle="Hỏi sâu linh hoạt • Tự lên Lộ trình Chăm sóc"
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {finalResult ? (
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.primary },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CheckCircle2 size={20} color={colors.primary} />
                <Text style={[styles.title, { color: colors.primary }]}>
                  Kết quả Phân tích Sâu
                </Text>
              </View>

              <Text style={[styles.body, { color: colors.text, marginTop: 8 }]}>
                {finalResult.summary_vi ||
                  finalResult.summary ||
                  finalResult.empathic_summary ||
                  "AI đã tổng hợp trạng thái cảm xúc của bạn."}
              </Text>

              {finalResult.risk_level || finalResult.severity_level ? (
                <View style={[styles.pill, { backgroundColor: colors.accentSoft }]}>
                  <Text style={{ color: colors.accent, fontWeight: "700", fontSize: 12.5 }}>
                    Mức độ căng thẳng: {finalResult.severity_level || finalResult.risk_level}
                  </Text>
                </View>
              ) : null}

              <View style={{ gap: 10, marginTop: 14 }}>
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
                  <UserCheck size={17} color={colors.text} />
                  <Text style={{ color: colors.text, fontWeight: "700" }}>
                    Đặt lịch với Chuyên gia phù hợp
                  </Text>
                </BouncyPressable>

                <BouncyPressable onPress={() => setFinalResult(null)}>
                  <Text
                    style={{
                      color: colors.textMuted,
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
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Sparkles size={15} color={colors.primary} />
                <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12.5 }}>
                  Câu hỏi chuyên sâu • Bước {session.step || session.turn_count || 1}
                </Text>
              </View>

              {session.empathic_reflection ? (
                <Text
                  style={{
                    color: colors.textSecondary,
                    fontSize: 13.5,
                    fontStyle: "italic",
                    marginTop: 8,
                    lineHeight: 20,
                  }}
                >
                  “{session.empathic_reflection}”
                </Text>
              ) : null}

              <Text style={[styles.qTitle, { color: colors.text }]}>
                {currentQ.question || currentQ.text || currentQ.prompt}
              </Text>

              <View style={{ gap: 8, marginTop: 12 }}>
                {(currentQ.options || []).map((opt: any) => (
                  <BouncyPressable
                    key={opt.code || opt.value || opt.label}
                    disabled={answerMut.isPending}
                    onPress={() =>
                      answerMut.mutate({ option_code: opt.code || opt.value || opt.label })
                    }
                    style={[
                      styles.optBtn,
                      { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                    ]}
                  >
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 14 }}>
                      {opt.label || opt.text}
                    </Text>
                  </BouncyPressable>
                ))}
              </View>

              <TextInput
                value={customReply}
                onChangeText={setCustomReply}
                placeholder="Hoặc chia sẻ trực tiếp bằng lời của bạn..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                    color: colors.text,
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
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Brain size={20} color={colors.primary} />
                  <Text style={[styles.title, { color: colors.text }]}>
                    Điều gì đang làm bạn bận tâm nhất lúc này?
                  </Text>
                </View>
                <Text style={[styles.body, { color: colors.textSecondary, marginTop: 6 }]}>
                  Chia sẻ một vài câu ngắn, AI sẽ đặt câu hỏi bám sát đúng vấn đề của bạn để đo mức độ căng thẳng và thiết kế lộ trình bài tập phù hợp.
                </Text>

                <View style={styles.presetRow}>
                  {[
                    "Áp lực công việc & deadline dồn dập",
                    "Khó ngủ, suy nghĩ nhiều vào ban đêm",
                    "Mệt mỏi vì chuyện gia đình / mối quan hệ",
                  ].map((p) => (
                    <BouncyPressable
                      key={p}
                      onPress={() => setStatement(p)}
                      style={[styles.presetChip, { backgroundColor: colors.primarySoft }]}
                    >
                      <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                        {p}
                      </Text>
                    </BouncyPressable>
                  ))}
                </View>

                <TextInput
                  value={statement}
                  onChangeText={setStatement}
                  placeholder="Kể cho Mind Trace nghe điều đang diễn ra với bạn..."
                  placeholderTextColor={colors.textMuted}
                  multiline
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceAlt,
                      borderColor: colors.border,
                      color: colors.text,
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

            {/* Recent history */}
            {(historyQ.data || []).length > 0 ? (
              <FadeSlideView delay={80}>
                <Text style={[styles.secHead, { color: colors.text }]}>
                  Lịch sử phân tích gần đây
                </Text>
                <View style={{ gap: 10 }}>
                  {(historyQ.data || []).slice(0, 6).map((h: any) => (
                    <View
                      key={h.id}
                      style={[
                        styles.histCard,
                        { backgroundColor: colors.surface, borderColor: colors.border },
                      ]}
                    >
                      <Text style={{ fontWeight: "700", color: colors.text, fontSize: 14 }}>
                        {h.initial_statement || h.topic || "Phiên phân tích cảm xúc"}
                      </Text>
                      {h.summary_vi || h.summary ? (
                        <Text
                          style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}
                          numberOfLines={3}
                        >
                          {h.summary_vi || h.summary}
                        </Text>
                      ) : null}
                    </View>
                  ))}
                </View>
              </FadeSlideView>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { padding: 18, borderRadius: 22, borderWidth: 1 },
  title: { fontSize: 16.5, fontWeight: "800", flex: 1 },
  body: { fontSize: 14, lineHeight: 21 },
  qTitle: { fontSize: 17.5, fontWeight: "800", marginTop: 10, lineHeight: 25 },
  pill: {
    alignSelf: "flex-start",
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    marginTop: 10,
  },
  presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  presetChip: { paddingHorizontal: 11, paddingVertical: 7, borderRadius: 12 },
  optBtn: { padding: 13, borderRadius: 14, borderWidth: 1 },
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
    paddingVertical: 14,
    borderRadius: 16,
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "800" },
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
