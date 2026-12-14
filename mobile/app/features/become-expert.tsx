import React, { useState } from "react";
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  CheckCircle2,
  Clock,
  FileCheck2,
  Lock,
  ShieldCheck,
  Upload,
  XCircle,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { AppBackground } from "@/components/AppBackground";
import { AuthImage } from "@/components/AuthImage";
import { pickMediaFromLibrary } from "@/utils/mediaPicker";

const SPEC_SUGGESTIONS = [
  "Tâm lý lâm sàng",
  "Quản trị căng thẳng",
  "Lo âu & Trầm cảm",
  "Giấc ngủ",
  "Hôn nhân & Gia đình",
  "Tâm lý học đường",
  "CBT",
  "Chánh niệm",
];

export default function BecomeExpertScreen() {
  const { colors } = useTheme();
  const { user, refreshMe, setSpace } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();

  const [title, setTitle] = useState("");
  const [hourlyRate, setHourlyRate] = useState("250.000đ / giờ");
  const [experienceYears, setExperienceYears] = useState("3");
  const [education, setEducation] = useState("");
  const [workplace, setWorkplace] = useState("");
  const [licenseNumber, setLicenseNumber] = useState("");
  const [issuingAuthority, setIssuingAuthority] = useState("");
  const [specializationText, setSpecializationText] = useState("");
  const [selectedSpecs, setSelectedSpecs] = useState<string[]>([
    "Quản trị căng thẳng",
    "Tâm lý lâm sàng",
  ]);
  const [bio, setBio] = useState("");
  const [introduction, setIntroduction] = useState("");
  const [degreeName, setDegreeName] = useState("");
  const [degreeInstitution, setDegreeInstitution] = useState("");
  const [degreeYear, setDegreeYear] = useState("");
  const [degreeNumber, setDegreeNumber] = useState("");
  const [degreeEvidenceUrl, setDegreeEvidenceUrl] = useState("");
  const [uploadingDegree, setUploadingDegree] = useState(false);

  const handlePickDegreeImage = async () => {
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
        showToast({ title: "Đã tải ảnh bằng cấp chuyên ngành!", variant: "success" });
      }
    } catch (e: any) {
      Alert.alert("Không tải được ảnh bằng cấp", e?.message || "Vui lòng chọn ảnh JPG/PNG ≤ 8MB.");
    } finally {
      setUploadingDegree(false);
    }
  };

  const appQ = useQuery({
    queryKey: ["my-pro-application"],
    queryFn: async () => {
      try {
        return await api.get<any>("/professionals/me/application");
      } catch {
        return null;
      }
    },
  });

  const submitMut = useMutation({
    mutationFn: async () => {
      return api.post("/professionals/register", {
        title: title.trim(),
        bio: bio.trim(),
        hourly_rate: hourlyRate.trim(),
        specializations: selectedSpecs.length > 0 ? selectedSpecs : ["Tham vấn tâm lý"],
        license_number: licenseNumber.trim(),
        issuing_authority: issuingAuthority.trim(),
        specialization_text: specializationText.trim() || selectedSpecs.join(", "),
        education: education.trim(),
        experience_years: Math.max(0, Math.min(80, Number(experienceYears) || 0)),
        workplace: workplace.trim() || undefined,
        introduction: introduction.trim() || bio.trim(),
        degree_name: degreeName.trim() || education.trim(),
        degree_institution: degreeInstitution.trim() || issuingAuthority.trim(),
        degree_year: degreeYear.trim() ? Number(degreeYear.trim()) || undefined : undefined,
        degree_number: degreeNumber.trim() || undefined,
        degree_evidence_url: degreeEvidenceUrl.trim() || undefined,
      });
    },
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-pro-application"] });
      await refreshMe();
      showToast({
        title: "Đã gửi hồ sơ đăng ký Chuyên gia!",
        body: "Quản trị viên sẽ kiểm duyệt chứng chỉ và thông báo kết quả cho bạn.",
        variant: "success",
      });
    },
    onError: (e: any) =>
      Alert.alert("Chưa gửi được hồ sơ", e?.message || "Vui lòng điền đầy đủ thông tin."),
  });

  const cancelMut = useMutation({
    mutationFn: async () => api.post("/professionals/me/cancel", {}),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: ["my-pro-application"] });
      showToast({ title: "Đã hủy hồ sơ đang chờ duyệt", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể hủy hồ sơ."),
  });

  const toggleSpec = (sp: string) => {
    setSelectedSpecs((prev) =>
      prev.includes(sp) ? prev.filter((x) => x !== sp) : [...prev, sp].slice(0, 6)
    );
  };

  const statusVal = appQ.data?.verification_status || appQ.data?.status;
  const isVerified = Boolean(user?.isProfessional || statusVal === "approved");
  const isPending = !isVerified && statusVal === "pending";
  const isRejected = !isVerified && statusVal === "rejected";

  const canSubmit =
    title.trim().length >= 2 &&
    licenseNumber.trim().length >= 2 &&
    issuingAuthority.trim().length >= 2 &&
    education.trim().length >= 2 &&
    bio.trim().length >= 10 &&
    hourlyRate.trim().length >= 2;

  return (
    <AppBackground>
      <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]}>
        <ScreenHeader
          title="Đăng ký làm Chuyên gia"
          subtitle="Xác minh chứng chỉ & mở lịch tham vấn trên Mind Trace"
        />

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            {appQ.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
            ) : isVerified ? (
              <FadeSlideView delay={0}>
                <View
                  style={[
                    styles.statusCard,
                    { backgroundColor: colors.primarySoft, borderColor: colors.primary },
                  ]}
                >
                  <CheckCircle2 size={34} color={colors.primary} />
                  <Text style={[styles.statusTitle, { color: colors.primary }]}>
                    Tài khoản của bạn đã được xác minh Chuyên gia!
                  </Text>
                  <Text style={[styles.statusDesc, { color: colors.ink }]}>
                    Bạn có thể chuyển sang Không gian Chuyên gia để quản lý lịch rảnh, lịch hẹn, ghi chú và chỉ số khách hàng.
                  </Text>
                  <BouncyPressable
                    onPress={() => setSpace("expert")}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <ShieldCheck size={17} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Chuyển sang Không gian Chuyên gia</Text>
                  </BouncyPressable>
                </View>
              </FadeSlideView>
            ) : isPending ? (
              <FadeSlideView delay={0}>
                <View
                  style={[
                    styles.statusCard,
                    { backgroundColor: colors.sunSoft, borderColor: colors.sun },
                  ]}
                >
                  <Clock size={34} color={colors.sun} />
                  <Text style={[styles.statusTitle, { color: colors.ink }]}>
                    Hồ sơ đang chờ Quản trị viên xét duyệt
                  </Text>
                  <Text style={[styles.statusDesc, { color: colors.textSecondary }]}>
                    Chức danh: {appQ.data?.title || "Chuyên gia tâm lý"} • Khi được phê duyệt, bạn sẽ nhận thông báo tức thì và có thể chuyển đổi 2 chế độ Người dùng / Chuyên gia.
                  </Text>
                  <BouncyPressable
                    disabled={cancelMut.isPending}
                    onPress={() =>
                      Alert.alert(
                        "Hủy hồ sơ đang chờ?",
                        "Bạn có thể nộp lại hồ sơ mới sau khi hủy.",
                        [
                          { text: "Đóng", style: "cancel" },
                          { text: "Hủy hồ sơ", style: "destructive", onPress: () => cancelMut.mutate() },
                        ]
                      )
                    }
                    style={[
                      styles.secondaryBtn,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <Text style={{ color: colors.danger, fontWeight: "800" }}>
                      {cancelMut.isPending ? "Đang hủy..." : "Hủy hồ sơ để chỉnh sửa lại"}
                    </Text>
                  </BouncyPressable>
                </View>
              </FadeSlideView>
            ) : (
              <FadeSlideView delay={0}>
                {isRejected && (
                  <View
                    style={[
                      styles.rejectBanner,
                      { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
                    ]}
                  >
                    <XCircle size={18} color={colors.danger} />
                    <Text style={{ flex: 1, fontSize: 13, color: colors.ink, lineHeight: 19 }}>
                      Hồ sơ trước chưa được duyệt
                      {appQ.data?.review_reason ? `: ${appQ.data.review_reason}` : "."} Bạn có thể cập nhật đầy đủ thông tin và nộp lại bên dưới.
                    </Text>
                  </View>
                )}

                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Award size={20} color={colors.primary} />
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>
                      Thông tin hành nghề & chứng chỉ
                    </Text>
                  </View>

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Chức danh hiển thị *</Text>
                  <TextInput
                    value={title}
                    onChangeText={setTitle}
                    placeholder="VD: ThS. Tâm lý lâm sàng Nguyễn Văn A"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />

                  <View style={{ flexDirection: "row", gap: 10 }}>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.label, { color: colors.inkMuted }]}>Phí tham vấn / giờ *</Text>
                      <TextInput
                        value={hourlyRate}
                        onChangeText={setHourlyRate}
                        placeholder="250.000đ / giờ"
                        placeholderTextColor={colors.inkMuted}
                        style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                      />
                    </View>
                    <View style={{ width: 105 }}>
                      <Text style={[styles.label, { color: colors.inkMuted }]}>Số năm KN *</Text>
                      <TextInput
                        value={experienceYears}
                        onChangeText={setExperienceYears}
                        keyboardType="numeric"
                        placeholder="3"
                        placeholderTextColor={colors.inkMuted}
                        style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                      />
                    </View>
                  </View>

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Số chứng chỉ / Giấy phép *</Text>
                  <TextInput
                    value={licenseNumber}
                    onChangeText={setLicenseNumber}
                    placeholder="VD: CCHN-TL-2024-00123"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Cơ quan cấp chứng chỉ *</Text>
                  <TextInput
                    value={issuingAuthority}
                    onChangeText={setIssuingAuthority}
                    placeholder="VD: Sở Y tế / Hội Tâm lý học Việt Nam"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Học vấn / Bằng cấp *</Text>
                  <TextInput
                    value={education}
                    onChangeText={setEducation}
                    placeholder="VD: Thạc sĩ Tâm lý học Lâm sàng — ĐH KHXH&NV"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />

                  <View
                    style={{
                      marginTop: 6,
                      padding: 12,
                      borderRadius: 14,
                      backgroundColor: colors.primarySoft,
                      gap: 8,
                    }}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <Lock size={15} color={colors.primary} />
                      <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary, flex: 1 }}>
                        Bằng cấp chuyên ngành đối chiếu (Chỉ Admin xem — ẩn công khai)
                      </Text>
                    </View>
                    <TextInput
                      value={degreeName}
                      onChangeText={setDegreeName}
                      placeholder="Tên bằng cấp chuyên ngành (VD: Bằng Thạc sĩ Tâm lý) *"
                      placeholderTextColor={colors.inkMuted}
                      style={[styles.input, { backgroundColor: colors.card, color: colors.ink }]}
                    />
                    <TextInput
                      value={degreeInstitution}
                      onChangeText={setDegreeInstitution}
                      placeholder="Trường / Cơ sở đào tạo cấp bằng *"
                      placeholderTextColor={colors.inkMuted}
                      style={[styles.input, { backgroundColor: colors.card, color: colors.ink }]}
                    />
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      <TextInput
                        value={degreeYear}
                        onChangeText={setDegreeYear}
                        keyboardType="numeric"
                        placeholder="Năm cấp (2020)"
                        placeholderTextColor={colors.inkMuted}
                        style={[styles.input, { flex: 1, backgroundColor: colors.card, color: colors.ink }]}
                      />
                      <TextInput
                        value={degreeNumber}
                        onChangeText={setDegreeNumber}
                        placeholder="Số hiệu văn bằng"
                        placeholderTextColor={colors.inkMuted}
                        style={[styles.input, { flex: 1.4, backgroundColor: colors.card, color: colors.ink }]}
                      />
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                      {degreeEvidenceUrl ? (
                        <AuthImage
                          uri={degreeEvidenceUrl}
                          style={{ width: 56, height: 42, borderRadius: 8, backgroundColor: colors.card }}
                          resizeMode="cover"
                        />
                      ) : null}
                      <BouncyPressable
                        disabled={uploadingDegree}
                        onPress={() => void handlePickDegreeImage()}
                        style={{
                          flex: 1,
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          paddingVertical: 10,
                          borderRadius: 12,
                          borderWidth: 1,
                          borderColor: colors.primary,
                          backgroundColor: colors.card,
                        }}
                      >
                        <Upload size={14} color={colors.primary} />
                        <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                          {uploadingDegree ? "Đang tải..." : degreeEvidenceUrl ? "Đổi ảnh bằng cấp *" : "Tải ảnh chụp bằng cấp *"}
                        </Text>
                      </BouncyPressable>
                    </View>
                  </View>

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Nơi công tác hiện tại</Text>
                  <TextInput
                    value={workplace}
                    onChangeText={setWorkplace}
                    placeholder="VD: Trung tâm Tham vấn Tâm lý Bình An"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Lĩnh vực chuyên môn</Text>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {SPEC_SUGGESTIONS.map((sp) => {
                      const active = selectedSpecs.includes(sp);
                      return (
                        <BouncyPressable
                          key={sp}
                          onPress={() => toggleSpec(sp)}
                          style={{
                            paddingHorizontal: 11,
                            paddingVertical: 7,
                            borderRadius: 999,
                            backgroundColor: active ? colors.primary : colors.surfaceAlt,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "700",
                              color: active ? "#FFFFFF" : colors.inkMuted,
                            }}
                          >
                            {sp}
                          </Text>
                        </BouncyPressable>
                      );
                    })}
                  </View>

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Mô tả chuyên sâu</Text>
                  <TextInput
                    value={specializationText}
                    onChangeText={setSpecializationText}
                    placeholder="VD: Tham vấn CBT, điều hòa cảm xúc & phục hồi giấc ngủ"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Giới thiệu ngắn (Bio) *</Text>
                  <TextInput
                    value={bio}
                    onChangeText={setBio}
                    multiline
                    placeholder="Kinh nghiệm nổi bật và phong cách đồng hành của bạn (tối thiểu 10 ký tự)..."
                    placeholderTextColor={colors.inkMuted}
                    style={[
                      styles.input,
                      { minHeight: 84, textAlignVertical: "top", backgroundColor: colors.surfaceAlt, color: colors.ink },
                    ]}
                  />

                  <Text style={[styles.label, { color: colors.inkMuted }]}>Thư giới thiệu chi tiết</Text>
                  <TextInput
                    value={introduction}
                    onChangeText={setIntroduction}
                    multiline
                    placeholder="Chia sẻ phương pháp trị liệu, đối tượng thân chủ ưu tiên..."
                    placeholderTextColor={colors.inkMuted}
                    style={[
                      styles.input,
                      { minHeight: 88, textAlignVertical: "top", backgroundColor: colors.surfaceAlt, color: colors.ink },
                    ]}
                  />

                  <BouncyPressable
                    disabled={!canSubmit || submitMut.isPending}
                    onPress={() => submitMut.mutate()}
                    style={[
                      styles.primaryBtn,
                      { backgroundColor: canSubmit ? colors.primary : colors.border, marginTop: 10 },
                    ]}
                  >
                    {submitMut.isPending ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <>
                        <FileCheck2 size={18} color="#FFFFFF" />
                        <Text style={styles.primaryBtnText}>Gửi hồ sơ xác minh Chuyên gia</Text>
                      </>
                    )}
                  </BouncyPressable>
                </View>
              </FadeSlideView>
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 44, gap: 12 },
  statusCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    alignItems: "center",
    gap: 10,
  },
  statusTitle: { fontSize: 18, fontWeight: "900", textAlign: "center" },
  statusDesc: { fontSize: 13.5, lineHeight: 20, textAlign: "center" },
  rejectBanner: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 8,
    padding: 13,
    borderRadius: 16,
    borderWidth: 1,
    marginBottom: 12,
  },
  card: { borderRadius: 24, borderWidth: 1, padding: 18, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: "900" },
  label: { fontSize: 12.5, fontWeight: "700", marginTop: 4 },
  input: {
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 12,
    minHeight: 50,
    borderRadius: 16,
    width: "100%",
  },
  primaryBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "800", flexShrink: 1, textAlign: "center" },
  secondaryBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 6,
  },
});
