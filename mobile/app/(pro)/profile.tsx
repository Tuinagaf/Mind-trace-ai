import React, { useEffect, useState } from "react";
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Clock, Save, ShieldCheck } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

export default function ProProfileScreen() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [title, setTitle] = useState("");
  const [hourlyRate, setHourlyRate] = useState("");
  const [experienceYears, setExperienceYears] = useState("1");
  const [education, setEducation] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [approach, setApproach] = useState("");
  const [languages, setLanguages] = useState("");
  const [targetClients, setTargetClients] = useState("");
  const [bio, setBio] = useState("");
  const [introduction, setIntroduction] = useState("");

  const profileQ = useQuery({
    queryKey: ["pro-my-profile"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/profile");
      return res;
    },
  });

  useEffect(() => {
    const p = profileQ.data;
    if (!p) return;
    setTitle(p.title || "");
    setHourlyRate(p.hourly_rate || "");
    setExperienceYears(String(p.experience_years ?? 1));
    setEducation(p.education || "");
    setWorkplace(p.workplace || "");
    setApproach(p.approach || "");
    setLanguages(p.languages || "");
    setTargetClients(p.target_clients || "");
    setBio(p.bio || "");
    setIntroduction(p.introduction || "");
  }, [profileQ.data]);

  const updateMut = useMutation({
    mutationFn: async () =>
      api.put("/professionals/me/profile", {
        title: title.trim() || undefined,
        hourly_rate: hourlyRate.trim() || undefined,
        experience_years: Number(experienceYears) || 0,
        education: education.trim() || undefined,
        workplace: workplace.trim() || undefined,
        approach: approach.trim() || undefined,
        languages: languages.trim() || undefined,
        target_clients: targetClients.trim() || undefined,
        bio: bio.trim() || undefined,
        introduction: introduction.trim() || undefined,
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["pro-my-profile"] });
      showToast({
        title: "Đã gửi yêu cầu cập nhật hồ sơ!",
        body: "Thay đổi sẽ hiển thị công khai sau khi Quản trị viên phê duyệt.",
        tone: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể gửi cập nhật hồ sơ."),
  });

  const hasPending = Boolean(profileQ.data?.pending_profile_update);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.heading, { color: colors.text }]}>Hồ sơ Chuyên môn</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Mọi chỉnh sửa hồ sơ công khai sẽ được Quản trị viên kiểm duyệt để đảm bảo uy tín
        </Text>

        {hasPending ? (
          <View
            style={[
              styles.banner,
              { backgroundColor: colors.accentSoft, borderColor: colors.accent },
            ]}
          >
            <Clock size={18} color={colors.accent} />
            <Text style={{ flex: 1, color: colors.text, fontSize: 13, lineHeight: 19 }}>
              Bạn đang có bản chỉnh sửa hồ sơ chờ Quản trị viên phê duyệt.
            </Text>
          </View>
        ) : (
          <View
            style={[
              styles.banner,
              { backgroundColor: colors.primarySoft, borderColor: colors.primary },
            ]}
          >
            <ShieldCheck size={18} color={colors.primary} />
            <Text style={{ flex: 1, color: colors.text, fontSize: 13 }}>
              Hồ sơ chuyên gia đã xác minh và đang hiển thị cho người dùng.
            </Text>
          </View>
        )}

        {profileQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
        ) : (
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              {[
                { label: "Chức danh hiển thị", val: title, set: setTitle, ph: "ThS. Tâm lý lâm sàng..." },
                { label: "Phí tham vấn / giờ", val: hourlyRate, set: setHourlyRate, ph: "500.000 VND / giờ" },
                { label: "Số năm kinh nghiệm", val: experienceYears, set: setExperienceYears, ph: "5" },
                { label: "Học vấn / Bằng cấp", val: education, set: setEducation, ph: "Thạc sĩ Tâm lý học..." },
                { label: "Nơi công tác", val: workplace, set: setWorkplace, ph: "Trung tâm tham vấn..." },
                { label: "Phương pháp trị liệu", val: approach, set: setApproach, ph: "CBT, ACT, Chánh niệm..." },
                { label: "Ngôn ngữ tham vấn", val: languages, set: setLanguages, ph: "Tiếng Việt, Tiếng Anh" },
                { label: "Đối tượng hỗ trợ", val: targetClients, set: setTargetClients, ph: "Người đi làm, sinh viên..." },
              ].map((f) => (
                <View key={f.label}>
                  <Text style={[styles.lbl, { color: colors.textSecondary }]}>{f.label}</Text>
                  <TextInput
                    value={f.val}
                    onChangeText={f.set}
                    placeholder={f.ph}
                    placeholderTextColor={colors.textMuted}
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
                  />
                </View>
              ))}

              <Text style={[styles.lbl, { color: colors.textSecondary }]}>Tóm tắt ngắn (Bio)</Text>
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Mô tả ngắn gọn thế mạnh của bạn..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  styles.area,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />

              <Text style={[styles.lbl, { color: colors.textSecondary }]}>
                Giới thiệu chi tiết (Hỗ trợ xuống dòng & gạch đầu dòng)
              </Text>
              <TextInput
                value={introduction}
                onChangeText={setIntroduction}
                placeholder="Trình bày kinh nghiệm, phong cách đồng hành..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  {
                    minHeight: 110,
                    textAlignVertical: "top",
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              <BouncyPressable
                disabled={updateMut.isPending}
                onPress={() => updateMut.mutate()}
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                {updateMut.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Save size={17} color="#FFFFFF" />
                    <Text style={styles.saveBtnText}>Gửi duyệt cập nhật hồ sơ</Text>
                  </>
                )}
              </BouncyPressable>
            </View>
          </FadeSlideView>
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
  banner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 10 },
  lbl: { fontSize: 12.5, fontWeight: "700", marginBottom: 4 },
  input: {
    borderRadius: 13,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
    fontSize: 14,
  },
  area: { minHeight: 74, textAlignVertical: "top" },
  saveBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 14,
    borderRadius: 16,
    marginTop: 6,
  },
  saveBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});
