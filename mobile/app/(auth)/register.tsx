import React, { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { Check, Eye, EyeOff, Lock, Mail, User } from "lucide-react-native";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { AnimatedBrandLogo } from "@/components/AnimatedBrandLogo";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";

export default function RegisterScreen() {
  const { colors } = useTheme();
  const { register } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [agreed, setAgreed] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleRegister = async () => {
    setError(null);
    if (fullName.trim().length < 2) {
      setError("Vui lòng nhập họ và tên của bạn.");
      return;
    }
    if (!email.includes("@")) {
      setError("Địa chỉ email chưa hợp lệ.");
      return;
    }
    if (password.length < 8) {
      setError("Mật khẩu cần tối thiểu 8 ký tự.");
      return;
    }
    if (password !== confirmPassword) {
      setError("Mật khẩu xác nhận chưa trùng khớp.");
      return;
    }
    if (!agreed) {
      setError("Vui lòng đồng ý với điều khoản và cam kết quyền riêng tư.");
      return;
    }
    setSubmitting(true);
    try {
      await register(fullName, email, password);
      router.replace("/(auth)/onboarding");
    } catch (err: any) {
      setError(err?.message || "Không thể tạo tài khoản lúc này.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <FadeSlideView style={styles.hero}>
            <AnimatedBrandLogo size="md" />
            <Text style={[styles.brand, { color: colors.ink }]}>Tạo tài khoản mới</Text>
            <Text style={[styles.tagline, { color: colors.inkMuted }]}>
              Chỉ mất 1 phút để thiết kế lộ trình chăm sóc dành riêng cho bạn
            </Text>
          </FadeSlideView>

          <FadeSlideView delay={70}>
            <View
              style={[
                styles.segment,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Pressable
                style={styles.segBtn}
                onPress={() => router.replace("/(auth)/login")}
              >
                <Text style={[styles.segText, { color: colors.inkMuted }]}>Đăng nhập</Text>
              </Pressable>
              <View style={[styles.segBtn, { backgroundColor: colors.card }]}>
                <Text style={[styles.segText, { color: colors.primary }]}>Đăng ký</Text>
              </View>
            </View>
          </FadeSlideView>

          <FadeSlideView delay={130}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              {error && (
                <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                  <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
                </View>
              )}

              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.inkMuted }]}>Họ và tên</Text>
                <View
                  style={[
                    styles.inputRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <User size={18} color={colors.inkMuted} />
                  <TextInput
                    value={fullName}
                    onChangeText={setFullName}
                    placeholder="Nguyễn Minh Anh"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { color: colors.ink }]}
                  />
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.inkMuted }]}>Email</Text>
                <View
                  style={[
                    styles.inputRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Mail size={18} color={colors.inkMuted} />
                  <TextInput
                    value={email}
                    onChangeText={setEmail}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    placeholder="name@example.com"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { color: colors.ink }]}
                  />
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.inkMuted }]}>
                  Mật khẩu (tối thiểu 8 ký tự)
                </Text>
                <View
                  style={[
                    styles.inputRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Lock size={18} color={colors.inkMuted} />
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry={!showPass}
                    placeholder="Nhập mật khẩu"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { color: colors.ink }]}
                  />
                  <Pressable onPress={() => setShowPass((v) => !v)} hitSlop={10}>
                    {showPass ? (
                      <EyeOff size={18} color={colors.inkMuted} />
                    ) : (
                      <Eye size={18} color={colors.inkMuted} />
                    )}
                  </Pressable>
                </View>
              </View>

              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.inkMuted }]}>Xác nhận mật khẩu</Text>
                <View
                  style={[
                    styles.inputRow,
                    { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                  ]}
                >
                  <Lock size={18} color={colors.inkMuted} />
                  <TextInput
                    value={confirmPassword}
                    onChangeText={setConfirmPassword}
                    secureTextEntry={!showPass}
                    placeholder="Nhập lại mật khẩu"
                    placeholderTextColor={colors.inkMuted}
                    style={[styles.input, { color: colors.ink }]}
                  />
                </View>
              </View>

              <Pressable
                onPress={() => setAgreed((v) => !v)}
                style={styles.checkRow}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: agreed ? colors.primary : "transparent",
                      borderColor: agreed ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {agreed && <Check size={13} color={colors.primaryForeground} />}
                </View>
                <Text style={[styles.checkLabel, { color: colors.inkMuted }]}>
                  Tôi đồng ý với Điều khoản dịch vụ & cam kết bảo mật sức khỏe tinh thần
                </Text>
              </Pressable>

              <BouncyPressable
                onPress={() => void handleRegister()}
                disabled={submitting}
                style={[styles.cta, { backgroundColor: colors.primary }]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.primaryForeground} />
                ) : (
                  <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>
                    Tiếp tục thiết lập lộ trình →
                  </Text>
                )}
              </BouncyPressable>
            </View>
          </FadeSlideView>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { flexGrow: 1, paddingHorizontal: 22, paddingVertical: 20, gap: 16 },
  hero: { alignItems: "center", gap: 6 },
  brand: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  tagline: { fontSize: 13.5, textAlign: "center", lineHeight: 19 },
  segment: { flexDirection: "row", padding: 5, borderRadius: 999, borderWidth: 1 },
  segBtn: { flex: 1, paddingVertical: 11, borderRadius: 999, alignItems: "center" },
  segText: { fontSize: 14, fontWeight: "800" },
  card: { borderRadius: 28, padding: 20, borderWidth: 1, gap: 13 },
  errorBox: { padding: 12, borderRadius: 14 },
  errorText: { fontSize: 12.5, fontWeight: "600" },
  field: { gap: 6 },
  label: { fontSize: 11.5, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.4 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    height: 48,
    borderRadius: 16,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 14 },
  checkRow: { flexDirection: "row", alignItems: "flex-start", gap: 10, paddingTop: 2 },
  checkbox: {
    width: 20,
    height: 20,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 1,
  },
  checkLabel: { flex: 1, fontSize: 12.5, lineHeight: 18 },
  cta: {
    height: 52,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  ctaText: { fontSize: 15, fontWeight: "800" },
});
