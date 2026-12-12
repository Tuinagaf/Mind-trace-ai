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
import { useMutation } from "@tanstack/react-query";
import { Compass, Sparkles } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

export default function NumerologyScreen() {
  const { colors } = useTheme();
  const [birthDate, setBirthDate] = useState("1999-05-15");
  const [fullName, setFullName] = useState("");
  const [result, setResult] = useState<any>(null);

  const calcMut = useMutation({
    mutationFn: async () => {
      const res = await api.post<any>("/numerology/calculate", {
        birth_date: birthDate.trim(),
        full_name: fullName.trim() || undefined,
      });
      return res;
    },
    onSuccess: (data) => setResult(data),
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Kiểm tra lại định dạng ngày sinh YYYY-MM-DD."),
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Thần số học Tự Khám Phá"
        subtitle="Con số chủ đạo & câu hỏi phản chiếu"
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <FadeSlideView delay={0}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Compass size={20} color={colors.primary} />
              <Text style={[styles.title, { color: colors.text }]}>Nhập ngày sinh của bạn</Text>
            </View>

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Ngày sinh (YYYY-MM-DD)
            </Text>
            <TextInput
              value={birthDate}
              onChangeText={setBirthDate}
              placeholder="1999-05-15"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />

            <Text style={[styles.label, { color: colors.textSecondary }]}>
              Họ và tên (không bắt buộc)
            </Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Nguyễn Minh An"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />

            <BouncyPressable
              disabled={!birthDate.trim() || calcMut.isPending}
              onPress={() => calcMut.mutate()}
              style={[styles.btn, { backgroundColor: colors.primary }]}
            >
              {calcMut.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Sparkles size={17} color="#FFFFFF" />
                  <Text style={styles.btnText}>Khám phá Con số Chủ đạo</Text>
                </>
              )}
            </BouncyPressable>
          </View>
        </FadeSlideView>

        {result ? (
          <FadeSlideView delay={50}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.primary },
              ]}
            >
              <View style={[styles.numBadge, { backgroundColor: colors.primarySoft }]}>
                <Text style={{ fontSize: 36, fontWeight: "900", color: colors.primary }}>
                  {result.life_path_number}
                </Text>
              </View>
              <Text style={[styles.resTitle, { color: colors.text }]}>
                Con số Chủ đạo {result.life_path_number}
              </Text>
              <Text style={[styles.resBody, { color: colors.textSecondary }]}>
                {result.life_path_meaning_vi}
              </Text>

              {Array.isArray(result.strengths_vi) && result.strengths_vi.length > 0 ? (
                <View style={{ width: "100%", marginTop: 10 }}>
                  <Text style={[styles.subHead, { color: colors.primary }]}>Điểm mạnh nổi bật</Text>
                  <View style={styles.tagRow}>
                    {result.strengths_vi.map((s: string) => (
                      <View
                        key={s}
                        style={[styles.tag, { backgroundColor: colors.primarySoft }]}
                      >
                        <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12.5 }}>
                          {s}
                        </Text>
                      </View>
                    ))}
                  </View>
                </View>
              ) : null}

              {Array.isArray(result.reflection_questions_vi) ? (
                <View
                  style={[styles.qBox, { backgroundColor: colors.surfaceAlt, marginTop: 12 }]}
                >
                  <Text style={[styles.subHead, { color: colors.text }]}>
                    Câu hỏi tự phản chiếu
                  </Text>
                  {result.reflection_questions_vi.map((q: string, i: number) => (
                    <Text key={i} style={{ color: colors.textSecondary, fontSize: 13.5, marginTop: 4 }}>
                      • {q}
                    </Text>
                  ))}
                </View>
              ) : null}

              <Text style={{ color: colors.textMuted, fontSize: 11.5, textAlign: "center", marginTop: 10 }}>
                {result.disclaimer}
              </Text>
            </View>
          </FadeSlideView>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { padding: 18, borderRadius: 22, borderWidth: 1, gap: 8 },
  title: { fontSize: 16.5, fontWeight: "800" },
  label: { fontSize: 12.5, fontWeight: "700", marginTop: 4 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    marginTop: 8,
  },
  btnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14.5 },
  numBadge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignSelf: "center",
    alignItems: "center",
    justifyContent: "center",
  },
  resTitle: { fontSize: 19, fontWeight: "800", textAlign: "center" },
  resBody: { fontSize: 14, lineHeight: 21, textAlign: "center" },
  subHead: { fontSize: 13, fontWeight: "800", marginBottom: 6 },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  qBox: { width: "100%", padding: 13, borderRadius: 14 },
});
