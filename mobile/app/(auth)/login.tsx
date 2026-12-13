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
import { Eye, EyeOff, Lock, Mail, ShieldCheck } from "lucide-react-native";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { AnimatedBrandLogo } from "@/components/AnimatedBrandLogo";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

export default function LoginScreen() {
  const { colors } = useTheme();
  const { login } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleLogin = async () => {
    setError(null);
    if (!email.trim() || !password) {
      setError("Vui lòng nhập đầy đủ email và mật khẩu.");
      return;
    }
    setSubmitting(true);
    try {
      await login(email, password);
      showToast({
        title: "Chào mừng bạn quay lại!",
        body: "Hành trình chăm sóc tâm trí hôm nay đã sẵn sàng.",
        variant: "success",
      });
    } catch (err: any) {
      setError(err?.message || "Email hoặc mật khẩu chưa chính xác.");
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
          {/* Animated Headspace-style Calm Hero */}
          <FadeSlideView style={styles.hero}>
            <AnimatedBrandLogo size="lg" />
            <Text style={[styles.brand, { color: colors.ink }]}>Mind Trace AI</Text>
            <Text style={[styles.tagline, { color: colors.inkMuted }]}>
              Không gian dịu dàng cho tâm trí bạn
            </Text>
          </FadeSlideView>

          {/* Segmented Auth Mode Pill */}
          <FadeSlideView delay={80}>
            <View
              style={[
                styles.segment,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <View style={[styles.segBtn, { backgroundColor: colors.card }]}>
                <Text style={[styles.segText, { color: colors.primary }]}>Đăng nhập</Text>
              </View>
              <Pressable
                style={styles.segBtn}
                onPress={() => router.replace("/(auth)/register")}
              >
                <Text style={[styles.segText, { color: colors.inkMuted }]}>Đăng ký</Text>
              </Pressable>
            </View>
          </FadeSlideView>

          {/* Form Card */}
          <FadeSlideView delay={140}>
            <View
              style={[
                styles.card,
                {
                  backgroundColor: colors.card,
                  borderColor: colors.border,
                  shadowColor: colors.shadowColor,
                },
              ]}
            >
              {error && (
                <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
                  <Text style={[styles.errorText, { color: colors.danger }]}>{error}</Text>
                </View>
              )}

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
                <Text style={[styles.label, { color: colors.inkMuted }]}>Mật khẩu</Text>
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
                    placeholder="Nhập mật khẩu của bạn"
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

              <Pressable
                onPress={() => router.push("/(auth)/forgot-password")}
                style={styles.forgotWrap}
              >
                <Text style={[styles.forgotText, { color: colors.primary }]}>
                  Quên mật khẩu?
                </Text>
              </Pressable>

              <BouncyPressable
                onPress={() => void handleLogin()}
                disabled={submitting}
                style={[styles.cta, { backgroundColor: colors.primary }]}
              >
                {submitting ? (
                  <ActivityIndicator color={colors.primaryForeground} />
                ) : (
                  <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>
                    Đăng nhập
                  </Text>
                )}
              </BouncyPressable>

              {/* Quick Demo Prefill Pills */}
              <View style={[styles.demoSection, { borderTopColor: colors.border }]}>
                <Text style={[styles.demoLabel, { color: colors.inkMuted }]}>
                  Điền nhanh tài khoản Demo:
                </Text>
                <View style={styles.demoRow}>
                  <Pressable
                    onPress={() => {
                      setEmail("demo.user@mindtrace.ai");
                      setPassword("DemoMindTrace@2026!");
                    }}
                    style={[styles.demoChip, { backgroundColor: colors.primarySoft }]}
                  >
                    <Text style={[styles.demoChipText, { color: colors.primary }]}>
                      Người dùng Demo
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setEmail("demo.expert@mindtrace.ai");
                      setPassword("DemoMindTrace@2026!");
                    }}
                    style={[styles.demoChip, { backgroundColor: colors.warmSoft }]}
                  >
                    <Text style={[styles.demoChipText, { color: colors.warm }]}>
                      Chuyên gia Demo
                    </Text>
                  </Pressable>
                </View>
              </View>
            </View>
          </FadeSlideView>

          <FadeSlideView delay={220} style={styles.footer}>
            <ShieldCheck size={15} color={colors.primary} />
            <Text style={[styles.footerText, { color: colors.inkMuted }]}>
              Dữ liệu nhật ký & trò chuyện được mã hóa bảo vệ riêng tư
            </Text>
          </FadeSlideView>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 22,
    paddingVertical: 24,
    justifyContent: "center",
    gap: 18,
  },
  hero: { alignItems: "center", gap: 6 },
  brand: { fontSize: 28, fontWeight: "900", letterSpacing: -0.5, marginTop: 4 },
  tagline: { fontSize: 14, textAlign: "center" },
  segment: {
    flexDirection: "row",
    padding: 5,
    borderRadius: 999,
    borderWidth: 1,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: "center",
  },
  segText: { fontSize: 14, fontWeight: "800" },
  card: {
    borderRadius: 28,
    padding: 20,
    borderWidth: 1,
    gap: 14,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.08,
    shadowRadius: 24,
    elevation: 4,
  },
  errorBox: { padding: 12, borderRadius: 14 },
  errorText: { fontSize: 12.5, fontWeight: "600" },
  field: { gap: 6 },
  label: { fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.5 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    height: 50,
    borderRadius: 18,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 14.5 },
  forgotWrap: { alignSelf: "flex-end", paddingVertical: 2 },
  forgotText: { fontSize: 13, fontWeight: "700" },
  cta: {
    height: 52,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 4,
  },
  ctaText: { fontSize: 15.5, fontWeight: "800" },
  demoSection: {
    borderTopWidth: 1,
    paddingTop: 12,
    gap: 8,
  },
  demoLabel: { fontSize: 11.5, fontWeight: "600", textAlign: "center" },
  demoRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, justifyContent: "center" },
  demoChip: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999 },
  demoChipText: { fontSize: 12, fontWeight: "700" },
  footer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  footerText: { fontSize: 12, flexShrink: 1, textAlign: "center" },
});
