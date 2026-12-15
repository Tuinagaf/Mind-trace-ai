import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  BarChart3,
  Bookmark,
  Camera,
  Check,
  ChevronRight,
  Edit3,
  Eye,
  HeartHandshake,
  HelpCircle,
  KeyRound,
  LogOut,
  Moon,
  Palette,
  Shield,
  Smartphone,
  Sun,
  Trash2,
  X,
} from "lucide-react-native";
import { api, getAccessToken, resolveMediaUrl } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { BG_THEMES, useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";
import { AppBackground } from "@/components/AppBackground";
import { BankAccountSettingsCard } from "@/components/BankAccountSettingsCard";
import { pickImagesFromLibrary } from "@/utils/mediaPicker";

const VISIBILITY_OPTIONS = [
  { key: "public", label: "Công khai" },
  { key: "friends_only", label: "Bạn bè" },
  { key: "private", label: "Riêng tư" },
] as const;

export default function ProfileScreen() {
  const { colors, mode, toggleTheme, bgThemeId, setBgThemeId } = useTheme();
  const { user, logout, refreshMe, setSpace, startTour } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [sessions, setSessions] = useState<any[]>([]);
  const [authToken, setAuthToken] = useState<string | null>(null);

  // Profile privacy settings (matching Web!)
  const [privacy, setPrivacy] = useState({
    profile_visibility: "public" as "public" | "friends_only" | "private",
    show_bio: true,
    show_birth_date: false,
    show_gender: true,
    show_posts: true,
    show_role: true,
  });

  // Edit personal info modal
  const [editOpen, setEditOpen] = useState(false);
  const [fullName, setFullName] = useState("");
  const [bio, setBio] = useState("");
  const [birthDate, setBirthDate] = useState("");
  const [gender, setGender] = useState("prefer_not_say");
  const [savingProfile, setSavingProfile] = useState(false);

  // Change password modal
  const [pwOpen, setPwOpen] = useState(false);
  const [curPw, setCurPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [savingPw, setSavingPw] = useState(false);

  // My activity modal (Posts / Comments / Saved)
  const [activityOpen, setActivityOpen] = useState(false);
  const [activityTab, setActivityTab] = useState<"posts" | "saved" | "comments">("posts");
  const [myPosts, setMyPosts] = useState<any[]>([]);
  const [savedPosts, setSavedPosts] = useState<any[]>([]);
  const [myComments, setMyComments] = useState<any[]>([]);

  const loadSettings = useCallback(async () => {
    const tk = await getAccessToken();
    setAuthToken(tk);
    const [cRes, sRes, pRes] = await Promise.allSettled([
      api.get<any>("/me/consents"),
      api.get<any[]>("/auth/sessions"),
      api.get<any>("/social/privacy/profile"),
    ]);

    if (cRes.status === "fulfilled" && cRes.value) {
      const val = cRes.value;
      const map: Record<string, boolean> = {};
      if (val.ai_sharing) map.ai_sharing = Boolean(val.ai_sharing.accepted);
      if (val.analytics) map.analytics = Boolean(val.analytics.accepted);
      if (Array.isArray(val.items)) {
        val.items.forEach((it: any) => {
          map[it.key] = Boolean(it.granted);
        });
      }
      setConsents(map);
    }

    if (sRes.status === "fulfilled" && Array.isArray(sRes.value)) {
      setSessions(sRes.value);
    }

    if (pRes.status === "fulfilled" && pRes.value) {
      setPrivacy((prev) => ({
        ...prev,
        ...pRes.value,
      }));
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const openEditProfile = () => {
    setFullName(user?.fullName || "");
    setBio(user?.bio || "");
    setEditOpen(true);
  };

  const handleSaveProfile = async () => {
    setSavingProfile(true);
    try {
      await api.patch("/me/profile", {
        full_name: fullName.trim() || undefined,
        bio: bio.trim(),
        birth_date: birthDate.trim() || undefined,
        gender,
      });
      await refreshMe();
      setEditOpen(false);
      showToast({ title: "Đã cập nhật hồ sơ cá nhân!", variant: "success" });
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Không thể lưu thông tin.");
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async () => {
    if (newPw.length < 8) {
      Alert.alert("Mật khẩu ngắn", "Mật khẩu mới cần tối thiểu 8 ký tự.");
      return;
    }
    setSavingPw(true);
    try {
      await api.post("/auth/change-password", {
        current_password: curPw,
        new_password: newPw,
      });
      setCurPw("");
      setNewPw("");
      setPwOpen(false);
      showToast({ title: "Đổi mật khẩu thành công!", variant: "success" });
    } catch (e: any) {
      Alert.alert("Không đổi được mật khẩu", e?.message || "Kiểm tra mật khẩu hiện tại.");
    } finally {
      setSavingPw(false);
    }
  };

  const openActivity = async () => {
    setActivityOpen(true);
    const [p, s, c] = await Promise.allSettled([
      api.get<any>("/community/me/posts"),
      api.get<any>("/community/saved"),
      api.get<any>("/community/me/comments"),
    ]);
    if (p.status === "fulfilled") setMyPosts(Array.isArray(p.value) ? p.value : p.value?.items || []);
    if (s.status === "fulfilled") setSavedPosts(Array.isArray(s.value) ? s.value : s.value?.items || []);
    if (c.status === "fulfilled") setMyComments(Array.isArray(c.value) ? c.value : c.value?.items || []);
  };

  const handleAvatarUpload = async () => {
    const picked = await pickImagesFromLibrary({
      multiple: false,
      allowsEditing: true,
      aspect: [1, 1],
    });
    if (!picked.length) return;
    const file = picked[0];
    try {
      const fd = new FormData();
      fd.append("file", {
        uri: file.uri,
        name: file.name,
        type: file.type,
      } as any);
      await api.postForm("/me/profile/avatar", fd);
      await refreshMe();
      showToast({ title: "Đã cập nhật ảnh đại diện!", variant: "success" });
    } catch (err: any) {
      showToast({ title: "Lỗi tải ảnh", body: err?.message || "Thử lại sau.", variant: "warning" });
    }
  };

  // FIXED CONSENT TOGGLE — calls exact endpoint for v1 (ai_sharing/analytics) AND v2 keys!
  const handleToggleConsent = async (key: string, nextVal: boolean) => {
    setConsents((prev) => ({ ...prev, [key]: nextVal }));
    try {
      if (key === "ai_sharing" || key === "analytics") {
        await api.put("/me/consents", { [key]: { accepted: nextVal } });
        if (key === "ai_sharing") {
          await api.put("/me/consents/ai_deep_questions", { granted: nextVal }).catch(() => {});
        }
      } else {
        await api.put(`/me/consents/${key}`, { granted: nextVal });
      }
      showToast({
        title: "Đã lưu thiết lập quyền riêng tư",
        body: nextVal ? "Đã bật tính năng thành công." : "Đã tắt tính năng thành công.",
        variant: "success",
      });
    } catch (err: any) {
      setConsents((prev) => ({ ...prev, [key]: !nextVal }));
      showToast({
        title: "Không lưu được thiết lập",
        body: err?.message || "Vui lòng thử lại.",
        variant: "warning",
      });
    }
  };

  const updatePrivacy = async (patch: Partial<typeof privacy>) => {
    const next = { ...privacy, ...patch };
    setPrivacy(next);
    try {
      await api.put("/social/privacy/profile", next);
      showToast({ title: "Đã cập nhật quyền xem trang cá nhân", variant: "success" });
    } catch {
      // revert quietly on fail
    }
  };

  const handleRevokeSession = async (familyId: string) => {
    try {
      await api.del(`/auth/sessions/${familyId}`);
      setSessions((prev) => prev.filter((s) => s.family_id !== familyId));
      showToast({ title: "Đã thu hồi thiết bị", variant: "success" });
    } catch (err: any) {
      showToast({ title: "Không thể thu hồi", body: err?.message || "Không thể tự thu hồi phiên hiện tại.", variant: "warning" });
    }
  };

  const handleRevokeOthers = async () => {
    try {
      await api.post("/auth/sessions/revoke-others", {});
      await loadSettings();
      showToast({ title: "Đã đăng xuất tất cả thiết bị khác!", variant: "success" });
    } catch (e: any) {
      Alert.alert("Lỗi", e?.message || "Thử lại sau.");
    }
  };

  const avatarUri = resolveMediaUrl(user?.avatarUrl);

  return (
    <AppBackground>
    <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Profile Hero Card */}
        <FadeSlideView>
          <View style={[styles.heroCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Pressable onPress={() => void handleAvatarUpload()} style={styles.avatarWrap}>
              {avatarUri ? (
                <Image
                  source={{
                    uri: avatarUri,
                    headers: authToken ? { Authorization: `Bearer ${authToken}` } : undefined,
                  }}
                  style={styles.avatarImg}
                />
              ) : (
                <View style={[styles.avatarImg, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                  <Text style={{ fontSize: 28, fontWeight: "900", color: colors.primary }}>
                    {(user?.fullName || "U").charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              <View style={[styles.camBadge, { backgroundColor: colors.primary }]}>
                <Camera size={13} color={colors.primaryForeground} />
              </View>
            </Pressable>

            <Text style={[styles.name, { color: colors.ink }]}>{user?.fullName || "Người dùng"}</Text>
            <Text style={[styles.email, { color: colors.inkMuted }]}>{user?.email}</Text>
            {user?.bio ? (
              <Text style={{ fontSize: 12.5, color: colors.textSecondary, textAlign: "center" }}>
                {user.bio}
              </Text>
            ) : null}

            <View style={{ flexDirection: "row", gap: 8, marginTop: 8, width: "100%" }}>
              <BouncyPressable
                onPress={openEditProfile}
                style={[styles.pillBtn, { flex: 1, backgroundColor: colors.primarySoft }]}
              >
                <Edit3 size={14} color={colors.primary} />
                <Text
                  style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Sửa thông tin
                </Text>
              </BouncyPressable>
              <BouncyPressable
                onPress={() => router.push(`/features/user-profile?userId=${user?.id}` as any)}
                style={[styles.pillBtn, { flex: 1, backgroundColor: colors.surfaceAlt }]}
              >
                <Eye size={14} color={colors.ink} />
                <Text
                  style={{ fontSize: 12, fontWeight: "800", color: colors.ink }}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  Trang cá nhân
                </Text>
              </BouncyPressable>
            </View>

            {user?.isProfessional && (
              <BouncyPressable
                onPress={() => {
                  setSpace("expert");
                  router.replace("/(pro)");
                }}
                style={[
                  styles.switchBtn,
                  { backgroundColor: colors.warmSoft, borderColor: colors.warm + "66" },
                ]}
              >
                <View style={[styles.switchIconBox, { backgroundColor: colors.warm }]}>
                  <HeartHandshake size={18} color="#FFFFFF" />
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text
                    style={{ fontSize: 13.5, fontWeight: "900", color: colors.ink }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    Chuyển sang Không gian Chuyên gia
                  </Text>
                  <Text
                    style={{ fontSize: 11.5, color: colors.textSecondary, marginTop: 1 }}
                    numberOfLines={1}
                  >
                    Quản lý lịch hẹn, lịch rảnh &amp; khách hàng
                  </Text>
                </View>
                <ChevronRight size={18} color={colors.warm} />
              </BouncyPressable>
            )}
          </View>
        </FadeSlideView>

        {/* Personal Detailed Analytics Entry Card */}
        <FadeSlideView delay={30}>
          <BouncyPressable
            onPress={() => router.push("/features/my-analytics" as any)}
            style={[
              styles.card,
              {
                backgroundColor: colors.primarySoft,
                borderColor: colors.primary,
                flexDirection: "row",
                alignItems: "center",
                gap: 12,
              },
            ]}
          >
            <View
              style={{
                width: 44,
                height: 44,
                borderRadius: 16,
                backgroundColor: colors.primary,
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <BarChart3 size={21} color="#FFFFFF" />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={{ fontSize: 15, fontWeight: "900", color: colors.ink }}>
                Chi tiết Phân tích của tôi
              </Text>
              <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 2 }}>
                Biểu đồ Ngày / Tuần / Tháng, bản tóm tắt & gợi ý cải thiện
              </Text>
            </View>
            <ChevronRight size={18} color={colors.primary} />
          </BouncyPressable>
        </FadeSlideView>

        {/* Account & Community Activity */}
        <FadeSlideView delay={40}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Tài khoản & Hoạt động</Text>

            <Pressable onPress={() => void openActivity()} style={styles.row}>
              <View style={styles.rowLeft}>
                <Bookmark size={18} color={colors.primary} />
                <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                  Bài viết, Bình luận & Đã lưu
                </Text>
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>

            <Pressable onPress={() => setPwOpen(true)} style={styles.row}>
              <View style={styles.rowLeft}>
                <KeyRound size={18} color={colors.warm} />
                <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                  Đổi mật khẩu tài khoản
                </Text>
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>

            <Pressable onPress={() => router.push("/(user)/experts")} style={styles.row}>
              <View style={styles.rowLeft}>
                <HeartHandshake size={18} color={colors.cool} />
                <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                  Chuyên gia & Lịch hẹn của tôi
                </Text>
              </View>
              <ChevronRight size={17} color={colors.inkMuted} />
            </Pressable>

            {!user?.isProfessional && (
              <Pressable
                onPress={() => router.push("/features/become-expert" as any)}
                style={styles.row}
              >
                <View style={styles.rowLeft}>
                  <Shield size={18} color={colors.primary} />
                  <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                    Đăng ký trở thành Chuyên gia
                  </Text>
                </View>
                <ChevronRight size={17} color={colors.inkMuted} />
              </Pressable>
            )}
          </View>
        </FadeSlideView>

        {/* Appearance & Walkthrough Guide (FIXED flex: 1 so Mở → never clips!) */}
        <FadeSlideView delay={75}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Giao diện & Hướng dẫn</Text>

            <View style={styles.row}>
              <View style={styles.rowLeft}>
                {mode === "dark" ? <Moon size={18} color={colors.sun} /> : <Sun size={18} color={colors.sun} />}
                <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                  Chế độ {mode === "dark" ? "Tối dịu mắt" : "Sáng ấm áp"}
                </Text>
              </View>
              <Switch value={mode === "dark"} onValueChange={toggleTheme} />
            </View>

            {/* Minimalist App Background Theme Selector (Light & Dark calibrated!) */}
            <View style={{ gap: 8, marginTop: 2 }}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Palette size={17} color={colors.warm} />
                <Text style={[styles.rowLabel, { color: colors.ink }]}>
                  Nền ứng dụng ({mode === "dark" ? "Tối" : "Sáng"})
                </Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {BG_THEMES.map((t) => {
                  const active = bgThemeId === t.id;
                  const swatch = mode === "dark" ? t.darkSwatch : t.lightSwatch;
                  return (
                    <BouncyPressable
                      key={t.id}
                      onPress={() => {
                        setBgThemeId(t.id);
                        showToast({
                          title: `Đã đổi nền sang “${t.label}”`,
                          body: "Tự động tối ưu theo chế độ Sáng/Tối hiện tại.",
                          variant: "success",
                        });
                      }}
                      style={{
                        width: 78,
                        paddingVertical: 10,
                        paddingHorizontal: 6,
                        borderRadius: 16,
                        borderWidth: active ? 2 : 1,
                        borderColor: active ? colors.primary : colors.border,
                        backgroundColor: swatch,
                        alignItems: "center",
                        gap: 5,
                      }}
                    >
                      <View
                        style={{
                          width: 24,
                          height: 24,
                          borderRadius: 12,
                          backgroundColor: active ? colors.primary : "rgba(128,128,128,0.18)",
                          alignItems: "center",
                          justifyContent: "center",
                        }}
                      >
                        {active && <Check size={14} color="#FFFFFF" />}
                      </View>
                      <Text
                        style={{ fontSize: 11, fontWeight: "800", color: colors.ink, textAlign: "center" }}
                        numberOfLines={1}
                        adjustsFontSizeToFit
                      >
                        {t.label}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </ScrollView>
            </View>

            <Pressable onPress={startTour} style={styles.row}>
              <View style={styles.rowLeft}>
                <HelpCircle size={18} color={colors.primary} />
                <Text style={[styles.rowLabel, { color: colors.ink }]} numberOfLines={1}>
                  Xem lại hướng dẫn người dùng mới
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>Mở →</Text>
            </Pressable>
          </View>
        </FadeSlideView>

        {/* AI & Data Privacy Consents (Working ON/OFF switches!) */}
        <FadeSlideView delay={110}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Shield size={17} color={colors.primary} />
              <Text style={[styles.secTitle, { color: colors.ink }]}>Quyền riêng tư & AI</Text>
            </View>

            {[
              { key: "ai_sharing", label: "Cho phép AI Tâm sự & Phân tích cảm xúc" },
              { key: "ai_proactive_checkin", label: "Cho phép AI chủ động hỏi thăm như người bạn" },
              { key: "personal_mood_view", label: "Lưu & hiển thị biểu đồ cảm xúc cá nhân" },
              { key: "analytics", label: "Chia sẻ thống kê ẩn danh cải thiện sản phẩm" },
            ].map((item) => (
              <View key={item.key} style={styles.row}>
                <Text style={[styles.rowLabel, { color: colors.ink, flex: 1 }]}>{item.label}</Text>
                <Switch
                  value={Boolean(consents[item.key])}
                  onValueChange={(v) => void handleToggleConsent(item.key, v)}
                />
              </View>
            ))}
          </View>
        </FadeSlideView>

        {/* User Refund Bank Account & QR Settings */}
        <FadeSlideView delay={125}>
          <BankAccountSettingsCard mode="user" />
        </FadeSlideView>

        {/* Profile Privacy Visibility (matching Web!) */}
        <FadeSlideView delay={140}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Eye size={17} color={colors.warm} />
              <Text style={[styles.secTitle, { color: colors.ink }]}>Hiển thị Trang cá nhân</Text>
            </View>

            <View style={{ flexDirection: "row", gap: 6 }}>
              {VISIBILITY_OPTIONS.map((opt) => {
                const active = privacy.profile_visibility === opt.key;
                return (
                  <BouncyPressable
                    key={opt.key}
                    onPress={() => void updatePrivacy({ profile_visibility: opt.key })}
                    style={[
                      styles.visBtn,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: active ? "#FFFFFF" : colors.inkMuted,
                      }}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                    >
                      {opt.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            {[
              { key: "show_bio" as const, label: "Hiển thị giới thiệu (Bio)" },
              { key: "show_posts" as const, label: "Hiển thị bài đã đăng trên trang cá nhân" },
              { key: "show_gender" as const, label: "Hiển thị giới tính" },
              { key: "show_birth_date" as const, label: "Hiển thị ngày sinh" },
            ].map((item) => (
              <View key={item.key} style={styles.row}>
                <Text style={[styles.rowLabel, { color: colors.ink, flex: 1 }]}>{item.label}</Text>
                <Switch
                  value={Boolean(privacy[item.key])}
                  onValueChange={(v) => void updatePrivacy({ [item.key]: v })}
                />
              </View>
            ))}
          </View>
        </FadeSlideView>

        {/* Active Sessions */}
        <FadeSlideView delay={165}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.row}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                <Smartphone size={17} color={colors.cool} />
                <Text style={[styles.secTitle, { color: colors.ink, flexShrink: 1 }]} numberOfLines={1}>
                  Thiết bị đăng nhập ({sessions.length})
                </Text>
              </View>
              {sessions.length > 1 && (
                <Pressable onPress={() => void handleRevokeOthers()}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.danger }}>
                    Đăng xuất khác
                  </Text>
                </Pressable>
              )}
            </View>
            {sessions.slice(0, 5).map((s) => (
              <View key={s.family_id} style={styles.row}>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontSize: 13, fontWeight: "700", color: colors.ink }}>
                    {s.device_label || s.platform || "Thiết bị"} {s.is_current ? "(Hiện tại)" : ""}
                  </Text>
                  <Text style={{ fontSize: 11.5, color: colors.inkMuted }}>
                    Hoạt động: {s.last_used_at ? new Date(s.last_used_at).toLocaleString("vi-VN") : "—"}
                  </Text>
                </View>
                {!s.is_current && (
                  <Pressable onPress={() => void handleRevokeSession(s.family_id)} hitSlop={10}>
                    <Trash2 size={16} color={colors.danger} />
                  </Pressable>
                )}
              </View>
            ))}
          </View>
        </FadeSlideView>

        {/* Logout */}
        <FadeSlideView delay={190}>
          <BouncyPressable
            onPress={() => void logout()}
            style={[styles.logoutBtn, { backgroundColor: colors.dangerSoft }]}
          >
            <LogOut size={17} color={colors.danger} />
            <Text style={{ fontSize: 14.5, fontWeight: "800", color: colors.danger }}>
              Đăng xuất tài khoản
            </Text>
          </BouncyPressable>
        </FadeSlideView>
      </ScrollView>

      {/* Edit Personal Profile Modal */}
      <Modal visible={editOpen} transparent animationType="slide" onRequestClose={() => setEditOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card, maxHeight: "88%" }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <View style={styles.row}>
                <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]}>Chỉnh sửa thông tin</Text>
                <Pressable onPress={() => setEditOpen(false)}>
                  <X size={21} color={colors.inkMuted} />
                </Pressable>
              </View>
              <TextInput
                value={fullName}
                onChangeText={setFullName}
                placeholder="Họ và tên"
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />
              <TextInput
                value={bio}
                onChangeText={setBio}
                placeholder="Giới thiệu ngắn về bạn..."
                placeholderTextColor={colors.inkMuted}
                multiline
                style={[styles.input, { minHeight: 74, textAlignVertical: "top", backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />
              <TextInput
                value={birthDate}
                onChangeText={setBirthDate}
                placeholder="Ngày sinh (YYYY-MM-DD, không bắt buộc)"
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />
              <View style={{ flexDirection: "row", gap: 6 }}>
                {[
                  { k: "male", l: "Nam" },
                  { k: "female", l: "Nữ" },
                  { k: "prefer_not_say", l: "Khác" },
                ].map((g) => (
                  <BouncyPressable
                    key={g.k}
                    onPress={() => setGender(g.k)}
                    style={[
                      styles.visBtn,
                      { backgroundColor: gender === g.k ? colors.primary : colors.surfaceAlt },
                    ]}
                  >
                    <Text style={{ fontSize: 12.5, fontWeight: "700", color: gender === g.k ? "#FFFFFF" : colors.inkMuted }}>
                      {g.l}
                    </Text>
                  </BouncyPressable>
                ))}
              </View>
              <BouncyPressable
                disabled={savingProfile}
                onPress={() => void handleSaveProfile()}
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                {savingProfile ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>Lưu thay đổi</Text>}
              </BouncyPressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Change Password Modal */}
      <Modal visible={pwOpen} transparent animationType="slide" onRequestClose={() => setPwOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card, maxHeight: "88%" }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <View style={styles.row}>
                <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]}>Đổi mật khẩu</Text>
                <Pressable onPress={() => setPwOpen(false)}>
                  <X size={21} color={colors.inkMuted} />
                </Pressable>
              </View>
              <TextInput
                value={curPw}
                onChangeText={setCurPw}
                secureTextEntry
                placeholder="Mật khẩu hiện tại"
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />
              <TextInput
                value={newPw}
                onChangeText={setNewPw}
                secureTextEntry
                placeholder="Mật khẩu mới (tối thiểu 8 ký tự)"
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />
              <BouncyPressable
                disabled={savingPw}
                onPress={() => void handleChangePassword()}
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                {savingPw ? <ActivityIndicator color="#FFFFFF" /> : <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>Cập nhật mật khẩu</Text>}
              </BouncyPressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* My Community Activity Modal */}
      <Modal visible={activityOpen} transparent animationType="slide" onRequestClose={() => setActivityOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.row}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Hoạt động Cộng đồng</Text>
              <Pressable onPress={() => setActivityOpen(false)}>
                <X size={21} color={colors.inkMuted} />
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(
                [
                  { k: "posts", l: `Đã đăng (${myPosts.length})` },
                  { k: "saved", l: `Đã lưu (${savedPosts.length})` },
                  { k: "comments", l: `Bình luận (${myComments.length})` },
                ] as const
              ).map((t) => (
                <BouncyPressable
                  key={t.k}
                  onPress={() => setActivityTab(t.k)}
                  style={[
                    styles.visBtn,
                    { backgroundColor: activityTab === t.k ? colors.primary : colors.surfaceAlt },
                  ]}
                >
                  <Text
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                    style={{ fontSize: 11, fontWeight: "800", color: activityTab === t.k ? "#FFFFFF" : colors.inkMuted }}
                  >
                    {t.l}
                  </Text>
                </BouncyPressable>
              ))}
            </View>
            <ScrollView style={{ maxHeight: 320 }} contentContainerStyle={{ gap: 8 }}>
              {(activityTab === "posts"
                ? myPosts
                : activityTab === "saved"
                ? savedPosts
                : myComments
              ).map((item: any, idx: number) => (
                <Pressable
                  key={item.id || idx}
                  onPress={() => {
                    const pid = item.post_id || item.id;
                    setActivityOpen(false);
                    if (pid) router.push(`/features/community-post?id=${pid}` as any);
                  }}
                  style={[styles.actItem, { backgroundColor: colors.surfaceAlt }]}
                >
                  <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 13.5 }} numberOfLines={1}>
                    {item.title || item.content?.slice(0, 60) || "Nội dung"}
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.inkMuted, marginTop: 2 }} numberOfLines={2}>
                    {item.content}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 12, paddingBottom: 136, gap: 13 },
  heroCard: {
    borderRadius: 24,
    padding: 18,
    borderWidth: 1,
    alignItems: "center",
    gap: 6,
  },
  avatarWrap: { position: "relative", marginBottom: 4 },
  avatarImg: { width: 82, height: 82, borderRadius: 41 },
  camBadge: {
    position: "absolute",
    right: 0,
    bottom: 0,
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  name: { fontSize: 20, fontWeight: "900" },
  email: { fontSize: 13 },
  pillBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 42,
    borderRadius: 14,
  },
  switchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    width: "100%",
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1,
    marginTop: 8,
  },
  switchIconBox: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  card: { borderRadius: 22, padding: 16, borderWidth: 1, gap: 12 },
  secTitle: { fontSize: 15.5, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowLeft: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1, minWidth: 0 },
  rowLabel: { fontSize: 13.5, fontWeight: "600", flex: 1 },
  visBtn: { flex: 1, paddingHorizontal: 6, paddingVertical: 10, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 16,
    height: 52,
    borderRadius: 18,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32, gap: 12 },
  modalTitle: { fontSize: 17.5, fontWeight: "900" },
  input: { borderRadius: 14, paddingHorizontal: 14, paddingVertical: 11, fontSize: 14 },
  saveBtn: { height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  actItem: { padding: 12, borderRadius: 14 },
});
