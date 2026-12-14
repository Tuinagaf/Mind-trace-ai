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
  Calendar,
  Clock,
  Eye,
  FileText,
  GraduationCap,
  Languages,
  Lock,
  MapPin,
  Save,
  ShieldCheck,
  Star,
  Upload,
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
import { AuthImage } from "@/components/AuthImage";
import { BankAccountSettingsCard } from "@/components/BankAccountSettingsCard";
import { pickMediaFromLibrary } from "@/utils/mediaPicker";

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
  const [degreeName, setDegreeName] = useState("");
  const [degreeInstitution, setDegreeInstitution] = useState("");
  const [degreeYear, setDegreeYear] = useState("");
  const [degreeNumber, setDegreeNumber] = useState("");
  const [degreeEvidenceUrl, setDegreeEvidenceUrl] = useState("");
  const [uploadingDegree, setUploadingDegree] = useState(false);

  const profileQ = useQuery({
    queryKey: ["pro-my-profile", user?.id],
    queryFn: async () => api.get<any>("/professionals/me/profile"),
  });

  useEffect(() => {
    const p = profileQ.data;
    if (!p) return;
    const src =
      p.pending_change_request?.proposed_data &&
      Object.keys(p.pending_change_request.proposed_data).length > 0
        ? p.pending_change_request.proposed_data
        : p;
    setTitle(src.title || "");
    setHourlyRate(src.hourly_rate || "");
    setExperienceYears(String(src.experience_years ?? 1));
    setEducation(src.education || "");
    setWorkplace(src.workplace || "");
    setApproach(src.approach || "");
    setLanguages(src.languages || "");
    setTargetClients(src.target_clients || "");
    setBio(src.bio || "");
    setIntroduction(src.introduction || "");
    setDegreeName(src.degree_name || "");
    setDegreeInstitution(src.degree_institution || "");
    setDegreeYear(src.degree_year ? String(src.degree_year) : "");
    setDegreeNumber(src.degree_number || "");
    setDegreeEvidenceUrl(src.degree_evidence_url || "");
  }, [profileQ.data]);

  const handleUploadDegreeEvidence = async () => {
    if (uploadingDegree) return;
    const picked = await pickMediaFromLibrary();
    if (!picked) return;
    setUploadingDegree(true);
    try {
      const fd = new FormData();
      fd.append("file", {
        uri: picked.uri,
        name: picked.name || "degree.jpg",
        type: picked.type || "image/jpeg",
      } as any);
      const res = await api.postForm<any>("/professionals/me/degree-evidence", fd);
      if (res?.degree_evidence_url) {
        setDegreeEvidenceUrl(res.degree_evidence_url);
        showToast({
          title: "Đã tải ảnh bằng cấp chuyên ngành!",
          body: "Nhấn 'Gửi Quản trị viên duyệt hồ sơ' để gửi đối chiếu.",
          variant: "success",
        });
      }
    } catch (e: any) {
      Alert.alert("Không tải được ảnh bằng cấp", e?.message || "Vui lòng chọn ảnh JPG/PNG ≤ 8MB.");
    } finally {
      setUploadingDegree(false);
    }
  };

  const updateMut = useMutation({
    mutationFn: async () => {
      const parsedDegYear = degreeYear.trim() ? Number(degreeYear.trim()) : undefined;
      return api.put("/professionals/me/profile", {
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
        degree_name: degreeName.trim() || undefined,
        degree_institution: degreeInstitution.trim() || undefined,
        degree_year: parsedDegYear && !Number.isNaN(parsedDegYear) ? parsedDegYear : undefined,
        degree_number: degreeNumber.trim() || undefined,
        degree_evidence_url: degreeEvidenceUrl.trim() || undefined,
      });
    },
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

  const hasPending = Boolean(profileQ.data?.pending_change_request);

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
          /* EXACT USER-FACING LINKEDIN EXPERT PROFILE PREVIEW */
          <FadeSlideView>
            <View style={{ gap: 13 }}>
              <View
                style={{
                  borderRadius: 24,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.card,
                  overflow: "hidden",
                }}
              >
                <View style={{ height: 68, backgroundColor: colors.primarySoft }} />
                <View style={{ paddingHorizontal: 18, paddingBottom: 18, marginTop: -36 }}>
                  <View style={{ flexDirection: "row", alignItems: "flex-end", justifyContent: "space-between" }}>
                    {user?.avatarUrl ? (
                      <AuthImage
                        uri={user.avatarUrl}
                        style={{
                          width: 74,
                          height: 74,
                          borderRadius: 26,
                          borderWidth: 4,
                          borderColor: colors.card,
                        }}
                      />
                    ) : (
                      <View
                        style={{
                          width: 74,
                          height: 74,
                          borderRadius: 26,
                          borderWidth: 4,
                          borderColor: colors.card,
                          backgroundColor: colors.primary,
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        <Text style={{ color: "#FFFFFF", fontSize: 28, fontWeight: "900" }}>
                          {(user?.fullName || "C").charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        paddingVertical: 5,
                        borderRadius: 999,
                        backgroundColor: colors.primarySoft,
                      }}
                    >
                      <ShieldCheck size={14} color={colors.primary} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>
                        Đã xác minh
                      </Text>
                    </View>
                  </View>

                  <Text style={{ fontSize: 21, fontWeight: "900", color: colors.ink, marginTop: 10 }}>
                    {user?.fullName || "Chuyên gia"}
                  </Text>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, marginTop: 3 }}>
                    {title || "Chưa nhập chức danh"}
                  </Text>

                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceAlt }}>
                      <Star size={14} color={colors.sun} fill={colors.sun} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.ink }}>
                        {profileQ.data?.review_count > 0
                          ? `${Number(profileQ.data?.rating_avg || 0).toFixed(1)} (${profileQ.data.review_count})`
                          : "Mới"}
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.surfaceAlt }}>
                      <Clock size={14} color={colors.primary} />
                      <Text style={{ fontSize: 12, fontWeight: "700", color: colors.ink }}>
                        {experienceYears || 0} năm KN
                      </Text>
                    </View>
                    {hourlyRate ? (
                      <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999, backgroundColor: colors.warmSoft }}>
                        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.warm }}>
                          {hourlyRate}
                        </Text>
                      </View>
                    ) : null}
                  </View>

                  {Array.isArray(profileQ.data?.specializations) && profileQ.data.specializations.length > 0 && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                      {profileQ.data.specializations.map((sp: string) => (
                        <View
                          key={sp}
                          style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, backgroundColor: colors.primarySoft }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "600", color: colors.primary }}>
                            {sp}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </View>

              {/* Credentials & Formatted Introduction Card (exact user view) */}
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Text style={{ fontSize: 16, fontWeight: "800", color: colors.ink }}>
                  Thông tin chuyên môn
                </Text>
                {education ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <GraduationCap size={16} color={colors.primary} />
                    <Text style={styles.prevMeta(colors.textSecondary)}>{education}</Text>
                  </View>
                ) : null}
                {workplace ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <MapPin size={16} color={colors.primary} />
                    <Text style={styles.prevMeta(colors.textSecondary)}>{workplace}</Text>
                  </View>
                ) : null}
                {approach ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Briefcase size={16} color={colors.primary} />
                    <Text style={styles.prevMeta(colors.textSecondary)}>Phương pháp: {approach}</Text>
                  </View>
                ) : null}
                {languages ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Languages size={16} color={colors.primary} />
                    <Text style={styles.prevMeta(colors.textSecondary)}>Ngôn ngữ: {languages}</Text>
                  </View>
                ) : null}
                {targetClients ? (
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Award size={16} color={colors.primary} />
                    <Text style={styles.prevMeta(colors.textSecondary)}>Đối tượng: {targetClients}</Text>
                  </View>
                ) : null}

                {(introduction || bio) ? (
                  <View style={{ marginTop: 6 }}>
                    <FormattedArticleText content={introduction || bio} />
                  </View>
                ) : null}
              </View>

              {/* Booking Card Preview (as clients see it) */}
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Calendar size={17} color={colors.primary} />
                  <Text style={{ fontSize: 15.5, fontWeight: "800", color: colors.ink, flex: 1 }}>
                    Khu vực Đặt lịch (Hiển thị với Khách hàng)
                  </Text>
                </View>
                <Text style={{ fontSize: 13, color: colors.inkMuted, lineHeight: 19 }}>
                  Khách hàng sẽ nhìn thấy các khung giờ 30 phút còn trống trong 14 ngày tới từ tab “Lịch rảnh” của bạn cùng mục đánh giá sao xác thực ngay bên dưới.
                </Text>
              </View>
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

            {/* Private Degree Credentials (Admin Only — hidden from public) */}
            <FadeSlideView delay={140}>
              <View style={[styles.groupCard, { backgroundColor: colors.card, borderColor: colors.primary }]}>
                <View style={styles.groupHead}>
                  <Lock size={17} color={colors.primary} />
                  <Text style={[styles.groupTitle, { color: colors.ink, flex: 1 }]}>
                    Bằng cấp chuyên ngành (Nội bộ Admin)
                  </Text>
                </View>
                <Text style={{ fontSize: 12, color: colors.inkMuted, lineHeight: 17 }}>
                  Bắt buộc điền để Quản trị viên đối chiếu xác minh. Thông tin &amp; ảnh chụp bằng cấp tuyệt đối không hiển thị công khai.
                </Text>

                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Tên bằng cấp chuyên ngành</Text>
                  <TextInput
                    value={degreeName}
                    onChangeText={setDegreeName}
                    placeholder="VD: Bằng Thạc sĩ Tâm lý học Lâm sàng"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>
                <View>
                  <Text style={[styles.lbl, { color: colors.inkMuted }]}>Trường / Cơ sở đào tạo cấp bằng</Text>
                  <TextInput
                    value={degreeInstitution}
                    onChangeText={setDegreeInstitution}
                    placeholder="VD: ĐH KHXH&NV TP.HCM"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                </View>
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.lbl, { color: colors.inkMuted }]}>Năm cấp bằng</Text>
                    <TextInput
                      value={degreeYear}
                      onChangeText={setDegreeYear}
                      keyboardType="number-pad"
                      placeholder="2020"
                      placeholderTextColor={colors.inkMuted}
                      style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                    />
                  </View>
                  <View style={{ flex: 1.5 }}>
                    <Text style={[styles.lbl, { color: colors.inkMuted }]}>Số hiệu văn bằng</Text>
                    <TextInput
                      value={degreeNumber}
                      onChangeText={setDegreeNumber}
                      placeholder="QH-2020-001234"
                      placeholderTextColor={colors.inkMuted}
                      style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                    />
                  </View>
                </View>

                <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                  {degreeEvidenceUrl ? (
                    <AuthImage
                      uri={degreeEvidenceUrl}
                      style={{ width: 64, height: 48, borderRadius: 10, backgroundColor: colors.surfaceAlt }}
                      resizeMode="cover"
                    />
                  ) : null}
                  <BouncyPressable
                    disabled={uploadingDegree}
                    onPress={() => void handleUploadDegreeEvidence()}
                    style={{
                      flex: 1,
                      flexDirection: "row",
                      alignItems: "center",
                      justifyContent: "center",
                      gap: 6,
                      borderWidth: 1,
                      borderColor: colors.primary,
                      borderRadius: 12,
                      paddingVertical: 10,
                    }}
                  >
                    <Upload size={15} color={colors.primary} />
                    <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                      {uploadingDegree ? "Đang tải..." : degreeEvidenceUrl ? "Đổi ảnh bằng cấp" : "Tải ảnh bằng cấp"}
                    </Text>
                  </BouncyPressable>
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

            {/* Expert Payout Bank Account & QR Settings */}
            <BankAccountSettingsCard mode="professional" />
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
  prevMeta: (color: string) => ({ fontSize: 13.5, color, lineHeight: 20, flex: 1 }),
};
