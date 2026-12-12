import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardList,
  History,
  Sparkles,
} from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

const PHQ4_QUESTIONS = [
  { id: "phq2_1", text: "Ít hứng thú hoặc ít niềm vui khi làm việc gì đó?" },
  { id: "phq2_2", text: "Cảm thấy buồn bã, chán nản hoặc tuyệt vọng?" },
  { id: "gad2_1", text: "Cảm thấy lo lắng, bồn chồn hoặc căng thẳng quá mức?" },
  { id: "gad2_2", text: "Không thể ngừng lo lắng hoặc kiểm soát sự lo lắng?" },
];

const DASS21_STRESS_ITEMS = [
  "Tôi thấy khó mà thoải mái được",
  "Tôi có xu hướng phản ứng thái quá với mọi tình huống",
  "Tôi thấy mình đang suy nghĩ quá nhiều",
  "Tôi thấy bản thân dễ bị kích động",
  "Tôi thấy khó thư giãn được",
  "Tôi không chấp nhận được việc có cái gì đó xen vào cản trở việc tôi đang làm",
  "Tôi thấy mình khá dễ phật ý, tự ái",
];

const DASS21_FULL_ITEMS = [
  "Tôi thấy khó mà thoải mái được",
  "Tôi bị khô miệng",
  "Tôi không thấy có chút cảm xúc tích cực nào",
  "Tôi bị rối loạn nhịp thở (thở gấp, khó thở dù không gắng sức)",
  "Tôi thấy khó bắt tay vào công việc",
  "Tôi có xu hướng phản ứng thái quá với mọi tình huống",
  "Tôi bị ra mồ hôi (như tay đổ mồ hôi...)",
  "Tôi thấy mình đang suy nghĩ quá nhiều",
  "Tôi lo lắng về những tình huống có thể khiến tôi hoảng sợ hoặc biến tôi thành trò cười",
  "Tôi thấy mình chẳng có gì để mong đợi cả",
  "Tôi thấy bản thân dễ bị kích động",
  "Tôi thấy khó thư giãn được",
  "Tôi cảm thấy chán nản, thất vọng",
  "Tôi không chấp nhận được việc có cái gì đó cản trở việc tôi đang làm",
  "Tôi thấy mình gần như hoảng loạn",
  "Tôi không thấy hăng hái với bất kỳ việc gì nữa",
  "Tôi cảm thấy mình chẳng đáng làm người",
  "Tôi thấy mình khá dễ phật ý, tự ái",
  "Tôi nghe thấy rõ tiếng nhịp tim dù chẳng làm việc gì cả",
  "Tôi hay sợ vô cớ",
  "Tôi thấy cuộc sống vô nghĩa",
];

const LIKERT_0_3 = [
  { value: 0, label: "Không hề (0)" },
  { value: 1, label: "Đôi khi / Một vài ngày (1)" },
  { value: 2, label: "Thường xuyên / Hơn nửa số ngày (2)" },
  { value: 3, label: "Gần như mọi lúc / Hầu như mỗi ngày (3)" },
];

type ActiveTest =
  | null
  | { kind: "phq4" }
  | { kind: "dass-stress" }
  | { kind: "dass21" }
  | { kind: "questionnaire"; id: string; title: string; questions: any[] };

export default function ScreeningScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [tab, setTab] = useState<"tests" | "history">("tests");
  const [active, setActive] = useState<ActiveTest>(null);
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<any>(null);

  const questionnairesQ = useQuery({
    queryKey: ["questionnaires-list"],
    queryFn: async () => {
      const res = await api.get<any>("/questionnaires");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const historyQ = useQuery({
    queryKey: ["screening-history"],
    queryFn: async () => {
      const res = await api.get<any>("/questionnaires/user/results");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const startBuiltin = (kind: "phq4" | "dass-stress" | "dass21") => {
    setActive({ kind });
    setStep(0);
    setAnswers({});
    setResult(null);
  };

  const startDynamicQ = async (qId: string, title: string) => {
    try {
      const res = await api.get<any>(`/questionnaires/${qId}`);
      const qs = res?.questions || [];
      setActive({ kind: "questionnaire", id: qId, title, questions: qs });
      setStep(0);
      setAnswers({});
      setResult(null);
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không tải được bộ câu hỏi.");
    }
  };

  const submitMut = useMutation({
    mutationFn: async (finalAnswers: Record<string, number>) => {
      if (!active) return null;
      if (active.kind === "phq4") {
        const res = await api.post<any>("/questionnaires/quick/submit", {
          answers: finalAnswers,
        });
        return res;
      }
      if (active.kind === "dass-stress") {
        const res = await api.post<any>("/questionnaires/dass-stress/submit", {
          answers: finalAnswers,
        });
        return res;
      }
      if (active.kind === "dass21") {
        const res = await api.post<any>("/questionnaires/dass21/submit", {
          answers: finalAnswers,
        });
        return res;
      }
      const res = await api.post<any>(`/questionnaires/${active.id}/submit`, {
        answers: finalAnswers,
      });
      return res;
    },
    onSuccess: (data) => {
      setResult(data);
      setActive(null);
      qc.invalidateQueries({ queryKey: ["screening-history"] });
      qc.invalidateQueries({ queryKey: ["stress-summary"] });
      showToast({
        title: "Đã lưu kết quả sàng lọc",
        body: "Lộ trình chăm sóc của bạn sẽ tự động đồng bộ.",
        tone: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi nộp bài", e?.message || "Vui lòng thử lại."),
  });

  // Render active runner
  if (active) {
    const items: { key: string; text: string }[] =
      active.kind === "phq4"
        ? PHQ4_QUESTIONS.map((q) => ({ key: q.id, text: q.text }))
        : active.kind === "dass-stress"
        ? DASS21_STRESS_ITEMS.map((t, i) => ({ key: `s${i + 1}`, text: t }))
        : active.kind === "dass21"
        ? DASS21_FULL_ITEMS.map((t, i) => ({ key: `q${i + 1}`, text: t }))
        : active.questions.map((q: any, i: number) => ({
            key: String(q.id || q.code || `q${i + 1}`),
            text: q.text || q.prompt || `Câu hỏi ${i + 1}`,
          }));

    const cur = items[step];
    const progress = items.length > 0 ? ((step + 1) / items.length) * 100 : 0;

    const pickAnswer = (val: number) => {
      const next = { ...answers, [cur.key]: val };
      setAnswers(next);
      if (step + 1 < items.length) {
        setStep(step + 1);
      } else {
        submitMut.mutate(next);
      }
    };

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <ScreenHeader
          title={
            active.kind === "phq4"
              ? "Sàng lọc nhanh PHQ-4"
              : active.kind === "dass-stress"
              ? "DASS-21 Căng thẳng"
              : active.kind === "dass21"
              ? "DASS-21 Đầy đủ (21 câu)"
              : active.title
          }
          subtitle={`Câu ${step + 1} / ${items.length}`}
        />

        <View style={styles.runnerWrap}>
          <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}>
            <View
              style={[
                styles.progressFill,
                { width: `${progress}%`, backgroundColor: colors.primary },
              ]}
            />
          </View>

          <FadeSlideView key={step} delay={0}>
            <View
              style={[
                styles.qCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.qBadge, { color: colors.primary }]}>
                Trong 1–2 tuần gần đây
              </Text>
              <Text style={[styles.qText, { color: colors.text }]}>{cur?.text}</Text>
            </View>
          </FadeSlideView>

          <View style={{ gap: 10, marginTop: 18 }}>
            {LIKERT_0_3.map((opt) => (
              <BouncyPressable
                key={opt.value}
                disabled={submitMut.isPending}
                onPress={() => pickAnswer(opt.value)}
                style={[
                  styles.optBtn,
                  {
                    backgroundColor: colors.surface,
                    borderColor:
                      answers[cur?.key] === opt.value ? colors.primary : colors.border,
                  },
                ]}
              >
                <Text style={[styles.optText, { color: colors.text }]}>{opt.label}</Text>
              </BouncyPressable>
            ))}
          </View>

          {submitMut.isPending ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
          ) : null}

          <View style={styles.runnerFoot}>
            {step > 0 ? (
              <BouncyPressable onPress={() => setStep(step - 1)}>
                <Text style={{ color: colors.textMuted, fontWeight: "700" }}>
                  ← Quay lại câu trước
                </Text>
              </BouncyPressable>
            ) : (
              <BouncyPressable onPress={() => setActive(null)}>
                <Text style={{ color: colors.textMuted, fontWeight: "700" }}>Hủy bài làm</Text>
              </BouncyPressable>
            )}
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Sàng lọc Tâm lý Chuẩn hóa"
        subtitle="PHQ-4 • DASS-21 • PHQ-9 • GAD-7"
      />

      <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
        {(
          [
            { k: "tests", label: "Bài sàng lọc" },
            { k: "history", label: "Lịch sử kết quả" },
          ] as const
        ).map((s) => (
          <BouncyPressable
            key={s.k}
            onPress={() => setTab(s.k)}
            style={[
              styles.segBtn,
              tab === s.k && { backgroundColor: colors.surface },
            ]}
          >
            <Text
              style={{
                fontWeight: "700",
                fontSize: 13.5,
                color: tab === s.k ? colors.primary : colors.textMuted,
              }}
            >
              {s.label}
            </Text>
          </BouncyPressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {result ? (
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.resultCard,
                { backgroundColor: colors.primarySoft, borderColor: colors.primary },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <CheckCircle2 size={20} color={colors.primary} />
                <Text style={[styles.resultTitle, { color: colors.primary }]}>
                  Kết quả sàng lọc vừa hoàn tất
                </Text>
              </View>
              <Text style={[styles.resultScore, { color: colors.text }]}>
                Mức độ: {result.severity_label_vi || result.severity_band || result.severity || "Đã ghi nhận"}
                {typeof result.total_score === "number" ? ` • ${result.total_score} điểm` : ""}
              </Text>
              {result.recommendation_vi || result.summary_vi ? (
                <Text style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
                  {result.recommendation_vi || result.summary_vi}
                </Text>
              ) : null}
              <View style={{ flexDirection: "row", gap: 10, marginTop: 12 }}>
                <BouncyPressable
                  onPress={() => router.push("/(user)/experts")}
                  style={[styles.ctaBtn, { backgroundColor: colors.primary }]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 13 }}>
                    Kết nối Chuyên gia
                  </Text>
                </BouncyPressable>
                <BouncyPressable
                  onPress={() => setResult(null)}
                  style={[styles.ctaBtn, { backgroundColor: colors.surface }]}
                >
                  <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>
                    Đóng
                  </Text>
                </BouncyPressable>
              </View>
            </View>
          </FadeSlideView>
        ) : null}

        {tab === "tests" ? (
          <>
            <View
              style={[
                styles.noteBox,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <AlertTriangle size={16} color={colors.warning} />
              <Text style={{ flex: 1, fontSize: 12.5, color: colors.textSecondary, lineHeight: 18 }}>
                Thang đo hỗ trợ tự nhận diện mức độ căng thẳng & cảm xúc, không thay thế chẩn đoán y khoa.
              </Text>
            </View>

            {[
              {
                kind: "phq4" as const,
                badge: "PHQ-4 • 1 phút",
                title: "Sàng lọc nhanh Tầng 1",
                desc: "4 câu hỏi nhanh kiểm tra dấu hiệu buồn bã và lo âu trong 2 tuần qua.",
              },
              {
                kind: "dass-stress" as const,
                badge: "DASS-21 Stress • 7 câu",
                title: "Thang đo Căng thẳng (Stress)",
                desc: "Đánh giá căng thẳng thần kinh, dễ kích động và khó thư giãn trong 7 ngày qua.",
              },
              {
                kind: "dass21" as const,
                badge: "DASS-21 Đầy đủ • 21 câu",
                title: "Đánh giá toàn diện 3 phân thang",
                desc: "Đo đồng thời Trầm cảm (7), Lo âu (7) và Căng thẳng (7) chuẩn Lovibond.",
              },
            ].map((item, idx) => (
              <FadeSlideView key={item.kind} delay={idx * 60}>
                <BouncyPressable
                  onPress={() => startBuiltin(item.kind)}
                  style={[
                    styles.testCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
                    <Sparkles size={12} color={colors.primary} />
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.primary }}>
                      {item.badge}
                    </Text>
                  </View>
                  <Text style={[styles.testTitle, { color: colors.text }]}>{item.title}</Text>
                  <Text style={[styles.testDesc, { color: colors.textSecondary }]}>
                    {item.desc}
                  </Text>
                  <View style={styles.startRow}>
                    <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 13.5 }}>
                      Bắt đầu ngay
                    </Text>
                    <ArrowRight size={16} color={colors.primary} />
                  </View>
                </BouncyPressable>
              </FadeSlideView>
            ))}

            {(questionnairesQ.data || []).map((q: any) => (
              <BouncyPressable
                key={q.id}
                onPress={() => startDynamicQ(q.id, q.title || q.code)}
                style={[
                  styles.testCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={[styles.badge, { backgroundColor: colors.accentSoft }]}>
                  <ClipboardList size={12} color={colors.accent} />
                  <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.accent }}>
                    {q.code || "Thang đo"}
                  </Text>
                </View>
                <Text style={[styles.testTitle, { color: colors.text }]}>
                  {q.title || q.code}
                </Text>
                {q.description ? (
                  <Text style={[styles.testDesc, { color: colors.textSecondary }]}>
                    {q.description}
                  </Text>
                ) : null}
              </BouncyPressable>
            ))}
          </>
        ) : (
          <View style={{ gap: 10 }}>
            {historyQ.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : (historyQ.data || []).length === 0 ? (
              <View style={styles.emptyWrap}>
                <History size={28} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, marginTop: 8 }}>
                  Bạn chưa thực hiện bài sàng lọc nào.
                </Text>
              </View>
            ) : (
              (historyQ.data || []).map((h: any) => (
                <View
                  key={h.id}
                  style={[
                    styles.histCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    <Text style={{ fontWeight: "800", color: colors.text, fontSize: 15 }}>
                      {h.questionnaire_code || h.scale_code || "Sàng lọc"}
                    </Text>
                    <Text style={{ fontWeight: "800", color: colors.primary }}>
                      {h.total_score ?? h.score ?? 0} điểm
                    </Text>
                  </View>
                  <Text style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}>
                    Mức độ: {h.severity_band || h.severity || "Bình thường"}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11.5, marginTop: 4 }}>
                    {h.created_at
                      ? new Date(h.created_at).toLocaleString("vi-VN")
                      : ""}
                  </Text>
                </View>
              ))
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  segRow: {
    flexDirection: "row",
    margin: 16,
    marginBottom: 4,
    padding: 4,
    borderRadius: 16,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  scroll: { padding: 16, gap: 12, paddingBottom: 36 },
  noteBox: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
  },
  resultCard: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 6 },
  resultTitle: { fontSize: 15, fontWeight: "800" },
  resultScore: { fontSize: 16, fontWeight: "800" },
  ctaBtn: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 12 },
  testCard: { padding: 16, borderRadius: 20, borderWidth: 1 },
  badge: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 8,
  },
  testTitle: { fontSize: 16.5, fontWeight: "800" },
  testDesc: { fontSize: 13.5, lineHeight: 20, marginTop: 4 },
  startRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 12,
  },
  histCard: { padding: 14, borderRadius: 18, borderWidth: 1 },
  emptyWrap: { alignItems: "center", paddingTop: 48 },
  runnerWrap: { flex: 1, padding: 20 },
  progressTrack: { height: 7, borderRadius: 999, overflow: "hidden", marginBottom: 22 },
  progressFill: { height: "100%", borderRadius: 999 },
  qCard: { padding: 22, borderRadius: 24, borderWidth: 1 },
  qBadge: { fontSize: 12, fontWeight: "700", marginBottom: 8 },
  qText: { fontSize: 19, fontWeight: "800", lineHeight: 27 },
  optBtn: { padding: 16, borderRadius: 18, borderWidth: 1.5 },
  optText: { fontSize: 15, fontWeight: "700" },
  runnerFoot: { marginTop: "auto", alignItems: "center", paddingBottom: 16 },
});
