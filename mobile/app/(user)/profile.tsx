import React, { useCallback, useEffect, useState } from "react";
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import {
  Camera,
  HelpCircle,
  HeartHandshake,
  LogOut,
  Moon,
  Shield,
  Smartphone,
  Sun,
  Trash2,
} from "lucide-react-native";
import { api, getAccessToken, resolveMediaUrl } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

export default function ProfileScreen() {
  const { colors, mode, toggleTheme } = useTheme();
  const { user, logout, refreshMe, setSpace, startTour } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [consents, setConsents] = useState<Record<string, boolean>>({});
  const [sessions, setSessions] = useState<any[]>([]);
  const [authToken, setAuthToken] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    const tk = await getAccessToken();
    setAuthToken(tk);
    const [cRes, sRes] = await Promise.allSettled([
      api.get<any>("/me/consents"),
      api.get<any[]>("/auth/sessions"),
    ]);
    if (cRes.status === "fulfilled" && cRes.value) {
      const map: Record<string, boolean> = {};
      if (Array.isArray(cRes.value)) {
        cRes.value.forEach((item: any) => {
          map[item.consent_type || item.key] = Boolean(item.accepted ?? item.granted);
        });
      } else if (typeof cRes.value === "object") {
        Object.entries(cRes.value).forEach(([k, v]: [string, any]) => {
          map[k] = typeof v === "boolean" ? v : Boolean(v?.accepted ?? v?.granted);
        });
      }
      setConsents(map);
    }
    if (sRes.status === "fulfilled" && Array.isArray(sRes.value)) {
      setSessions(sRes.value);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
  }, [loadSettings]);

  const handleAvatarUpload = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const picked = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: true,
      aspect: [1, 1],
      quality: 0.8,
    });
    if (picked.canceled || !picked.assets[0]) return;
    try {
      const fd = new FormData();
      fd.append("file", {
        uri: picked.assets[0].uri,
        name: `avatar_${Date.now()}.jpg`,
        type: "image/jpeg",
      } as any);
      await api.post("/me/profile/avatar", fd);
      await refreshMe();
      showToast({ title: "Đã cập nhật ảnh đại diện!", body: "Ảnh mới đã đồng bộ trên tài khoản.", variant: "success" });
    } catch (err: any) {
      showToast({ title: "Lỗi tải ảnh", body: err?.message || "Thử lại sau.", variant: "warning" });
    }
  };

  const handleToggleConsent = async (key: string, nextVal: boolean) => {
    setConsents((prev) => ({ ...prev, [key]: nextVal }));
    try {
      await api.put(`/me/consents/${key}`, { granted: nextVal });
      showToast({ title: "Đã cập nhật quyền riêng tư", body: `Đã lưu thiết lập ${key}.`, variant: "success" });
    } catch {
      setConsents((prev) => ({ ...prev, [key]: !nextVal }));
    }
  };

  const handleRevokeSession = async (familyId: string) => {
    try {
      await api.del(`/auth/sessions/${familyId}`);
      setSessions((prev) => prev.filter((s) => s.family_id !== familyId));
      showToast({ title: "Đã thu hồi thiết bị", body: "Phiên đăng nhập đã được đăng xuất.", variant: "success" });
    } catch (err: any) {
      showToast({ title: "Không thể thu hồi", body: err?.message || "Không thể tự thu hồi phiên hiện tại.", variant: "warning" });
    }
  };

  const avatarUri = resolveMediaUrl(user?.avatarUrl);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {/* Profile Header Card */}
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

            {user?.isProfessional && (
              <BouncyPressable
                onPress={() => {
                  setSpace("expert");
                  router.replace("/(pro)");
                }}
                style={[styles.switchBtn, { backgroundColor: colors.warmSoft, borderColor: colors.warm }]}
              >
                <HeartHandshake size={16} color={colors.warm} />
                <Text style={{ fontSize: 13, fontWeight: "800", color: colors.warm }}>
                  Chuyển sang Không gian Chuyên gia →
                </Text>
              </BouncyPressable>
            )}
          </View>
        </FadeSlideView>

        {/* Appearance & Walkthrough Guide */}
        <FadeSlideView delay={60}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Text style={[styles.secTitle, { color: colors.ink }]}>Giao diện & Hướng dẫn</Text>

            <View style={styles.row}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                {mode === "dark" ? <Moon size={18} color={colors.sun} /> : <Sun size={18} color={colors.sun} />}
                <Text style={[styles.rowLabel, { color: colors.ink }]}>
                  Chế độ {mode === "dark" ? "Tối dịu mắt" : "Sáng ấm áp"}
                </Text>
              </View>
              <Switch value={mode === "dark"} onValueChange={toggleTheme} />
            </View>

            <Pressable onPress={startTour} style={styles.row}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
                <HelpCircle size={18} color={colors.primary} />
                <Text style={[styles.rowLabel, { color: colors.ink }]}>
                  Xem lại hướng dẫn người dùng mới
                </Text>
              </View>
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.primary }}>Mở →</Text>
            </Pressable>
          </View>
        </FadeSlideView>

        {/* Privacy Consents */}
        <FadeSlideView delay={110}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Shield size={17} color={colors.primary} />
              <Text style={[styles.secTitle, { color: colors.ink }]}>Quyền riêng tư (Consent)</Text>
            </View>

            {[
              { key: "ai_sharing", label: "Cho phép AI Tâm sự & Phân tích cảm xúc" },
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

        {/* Active Sessions */}
        <FadeSlideView delay={150}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Smartphone size={17} color={colors.cool} />
              <Text style={[styles.secTitle, { color: colors.ink }]}>
                Thiết bị đang đăng nhập ({sessions.length})
              </Text>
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
        <FadeSlideView delay={180}>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 12, paddingBottom: 112, gap: 14 },
  heroCard: {
    borderRadius: 26,
    padding: 20,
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
  switchBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
    borderWidth: 1,
    marginTop: 8,
  },
  card: { borderRadius: 22, padding: 16, borderWidth: 1, gap: 12 },
  secTitle: { fontSize: 15, fontWeight: "800" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  rowLabel: { fontSize: 13.5, fontWeight: "600" },
  logoutBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 52,
    borderRadius: 999,
  },
});
