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
import {
  Award,
  Briefcase,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Save,
  ShieldCheck,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import {
  BouncyPressable,
  FadeSlideView,
  FormattedArticleText,
} from "@/components/MotionPrimitives";

export default function ProProfileScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [viewMode, setViewMode] = useState<"edit" | "preview">("edit");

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
    queryFn: async () => api.get<any>("/professionals/me/profile"),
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
        variant: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể gửi cập nhật hồ sơ."),
  });

  const hasPending = Boolean(profileQ.data?.pending_profile_update);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Text style={[styles.heading, { color: colors.ink }]}>Hồ sơ Chuyên môn</Text>
        <Text style={{ fontSize: 13, color: colors.inkMuted, marginTop: -6 }}>
          Thiết kế hồ sơ chuẩn mực — mọi cập nhật công khai qua Admin phê duyệt
        </Text>

        {/* Verification Status Banner */}
        <View
          style={[
            styles.banner,
            {
              backgroundColor: hasPending ? colors.warmSoft : colors.primarySoft,
              borderColor: hasPending ? colors.warm : colors.primary,
            },
          ]}
        >
          {hasPending ? (
            <Clock size={18} color={colors.warm} />
          ) : (
            <ShieldCheck size={18} color={colors.primary} />
          )}
          <Text style={{ flex: 1, color: colors.ink, fontSize: 13, fontWeight: "600", lineHeight: 19 }}>
            {hasPending
              ? "Đang có bản cập nhật chờ Quản trị viên xét duyệt."
              : "Hồ sơ đã xác minh và đang hiển thị công khai trên danh mục Chuyên gia."}
          </Text>
        </View>

        {/* Edit / Live Preview Segment */}
        <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
          <BouncyPressable
            onPress={() => setViewMode("edit")}
            style={[styles.segBtn, viewMode === "edit" && { backgroundColor: colors.card }]}
          >
            <Text
              style={{
                fontWeight: "800",
                fontSize: 13,
                color: viewMode === "edit" ? colors.primary : colors.inkMuted,
              }}
            >
              Chỉnh sửa hồ sơ
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setViewMode("preview")}
            style={[styles.segBtn, viewMode === "preview" && { backgroundColor: colors.card }]}
          >
            <Eye size={14} color={viewMode === "preview" ? colors.primary : colors.inkMuted} />
            <Text
              style={{
                fontWeight: "800",
                fontSize: 13,
                color: viewMode === "preview" ? colors.primary : colors.inkMuted,
              }}
            >
              Xem trước
            </Text>
          </BouncyPressable>
        </View>

        {profileQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
        ) : viewMode === "preview" ? (
          <FadeSlideView>
            <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                <View style={[styles.prevAvatar, { backgroundColor: colors.primary }]}>
                  <Text style={{ color: "#FFFFFF", fontSize: 22, fontWeight: "900" }}>
                    {(user?.fullName || "C").charAt(0).toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 18, fontWeight: "900", color: colors.ink }}>
                    {user?.fullName || "Chuyên gia"}
                  </Text>
                  <Text style={{ fontSize: 13.5, color: colors.primary, fontWeight: "700" }}>
                    {title || "Chưa nhập chức danh"}
                  </Text>
                  <Text style={{ fontSize: 12.5, color: colors.inkMuted, marginTop: 2 }}>
                    {experienceYears} năm kinh nghiệm • {hourlyRate || "Liên hệ"}
                  </Text>
                </View>
              </View>

              <View style={[styles.divider, { backgroundColor: colors.border }]} />
              {education ? <Text style={styles.prevMeta(colors.textSecondary)}>🎓 {education}</Text> : null}
              {workplace ? <Text style={styles.prevMeta(colors.textSecondary)}>📍 {workplace}</Text> : null}
              {approach ? <Text style={styles.prevMeta(colors.textSecondary)}>🧠 Phương pháp: {approach}</Text> : null}
              {languages ? <Text style={styles.prevMeta(colors.textSecondary)}>🌐 Ngôn ngữ: {languages}</Text> : null}
              {targetClients ? <Text style={styles.prevMeta(colors.textSecondary)}>👥 Đối tượng: {targetClients}</Text> : null}

              {(introduction || bio) ? (
                <View style={{ marginTop: 8 }}>
                  <FormattedArticleText content={introduction || bio} />
                </View>
              ) : null}
            </View>
          </FadeSlideView>
        ) : (
          <View style={{ gap: 13 }}>
            {/* Group 1: Identity & Rate */}
            <FadeSlideView delay={0}>
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.groupHead}>
                  <Award size={17} color={colors.primary} />
                  <Text style={[styles.groupTitle, { color: colors.ink }]}>
                    Định danh & Phí tham vấn
                  </Text>
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Chức danh hiển thị</Text>
                  <TextInput
                    value={title}
                    onChangeText={setTitle}
                    placeholder="VD: ThS. Tâm lý lâm sàng"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>

                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1.4 }}>
                    <Text style={[styles.lbl, { color: colors.inkMuted }]}>Phí tham vấn / giờ</Text>
                    <TextInput
                      value={hourlyRate}
                      onChangeText={setHourlyRate}
                      placeholder="500.000 VND"
                      placeholderTextColor={colors.inkMuted}
                      style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.lbl, { color: colors.inkMuted }]}>Số năm KN</Text>
                    <TextInput
                      value={experienceYears}
                      onChangeText={setExperienceYears}
                      keyboardType="number-pad"
                      placeholder="5"
                      placeholderTextColor={colors.inkMuted}
                      style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                    />
                  </View>
                </View>
              </View>
            </FadeSlideView>

            {/* Group 2: Education & Workplace */}
            <FadeSlideView delay={40}>
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.groupHead}>
                  <GraduationCap size={17} color={colors.cool} />
                  <Text style={[styles.groupTitle, { color: colors.ink }]}>
                    Học vấn & Nơi công tác
                  </Text>
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Bằng cấp / Chuyên ngành</Text>
                  <TextInput
                    value={education}
                    onChangeText={setEducation}
                    placeholder="Thạc sĩ Tâm lý học lâm sàng..."
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Nơi công tác</Text>
                  <TextInput
                    value={workplace}
                    onChangeText={setWorkplace}
                    placeholder="Phòng tâm lý / Bệnh viện / Trung tâm..."
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Ngôn ngữ tham vấn</Text>
                  <TextInput
                    value={languages}
                    onChangeText={setLanguages}
                    placeholder="Tiếng Việt, Tiếng Anh"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>
              </View>
            </FadeSlideView>

            {/* Group 3: Therapy Approach & Target Clients */}
            <FadeSlideView delay={80}>
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.groupHead}>
                  <Briefcase size={17} color={colors.warm} />
                  <Text style={[styles.groupTitle, { color: colors.ink }]}>
                    Phương pháp & Đối tượng
                  </Text>
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Phương pháp trị liệu</Text>
                  <TextInput
                    value={approach}
                    onChangeText={setApproach}
                    placeholder="CBT, ACT, Chánh niệm, Tâm lý tích cực..."
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Đối tượng hỗ trợ chính</Text>
                  <TextInput
                    value={targetClients}
                    onChangeText={setTargetClients}
                    placeholder="Người đi làm, sinh viên, vị thành niên..."
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>
              </View>
            </FadeSlideView>

            {/* Group 4: Bio & Detailed Introduction */}
            <FadeSlideView delay={120}>
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={styles.groupHead}>
                  <FileText size={17} color={colors.primary} />
                  <Text style={[styles.groupTitle, { color: colors.ink }]}>
                    Giới thiệu chuyên sâu
                  </Text>
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Tóm tắt ngắn (Bio)</Text>
                  <TextInput
                    value={bio}
                    onChangeText={setBio}
                    placeholder="2–3 câu ngắn gọn về phong cách đồng hành của bạn..."
                    placeholderTextColor={colors.inkMuted}
                    multiline
                    style={[styles.input, styles.area, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>
                    Giới thiệu chi tiết (dùng “## ” cho tiêu đề, “- ” cho gạch đầu dòng)
                  </Text>
                  <TextInput
                    value={introduction}
                    onChangeText={setIntroduction}
                    placeholder="Trình bày kinh nghiệm thực hành, triết lý làm việc..."
                    placeholderTextColor={colors.inkMuted}
                    multiline
                    style={[
                      styles.input,
                      { minHeight: 120, textAlignVertical: "top", backgroundColor: colors.surfaceAlt, color: colors.ink },
                    ]}
                  />
                </View>
              </View>
            </FadeSlideView>

            <BouncyPressable
              disabled={updateMut.isPending}
              onPress={() => updateMut.mutate()}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              {updateMut.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <Save size={18} color="#FFFFFF" />
                  <Text style={styles.saveBtnText}>Gửi Quản trị viên duyệt hồ sơ</Text>
                </>
              )}
            </BouncyPressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = {
  ...StyleSheet.create({
    safe: { flex: 1 },
    scroll: { padding: 16, paddingBottom: 120, gap: 13 },
    heading: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      padding: 13,
      borderRadius: 18,
      borderWidth: 1,
    },
    segRow: { flexDirection: "row", padding: 4, borderRadius: 18, gap: 6 },
    segBtn: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      paddingVertical: 10,
      borderRadius: 14,
    },
    groupCard: { padding: 16, borderRadius: 22, borderWidth: 1, gap: 11 },
    groupHead: { flexDirection: "row", alignItems: "center", gap: 8 },
    groupTitle: { fontSize: 15.5, fontWeight: "800" },
    lbl: { fontSize: 12, fontWeight: "700", marginBottom: 5 },
    input: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14.5 },
    area: { minHeight: 76, textAlignVertical: "top" },
    saveBtn: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 8,
      height: 52,
      borderRadius: 18,
      marginTop: 4,
    },
    saveBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
    prevAvatar: {
      width: 58,
      height: 58,
      borderRadius: 22,
      alignItems: "center",
      justifyContent: "center",
    },
    divider: { height: 1, marginVertical: 2 },
  }),
  prevMeta: (color: string) => ({ fontSize: 13.5, color, lineHeight: 20 }),
};
