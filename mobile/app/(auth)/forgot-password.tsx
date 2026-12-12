import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, CheckCircle2, Mail } from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

export default function ForgotPasswordScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);

  const handleSend = () => {
    if (!email.trim().includes("@")) {
      showToast({
        title: "Email chưa hợp lệ",
        body: "Vui lòng nhập đúng email bạn đã đăng ký.",
        variant: "warning",
      });
      return;
    }
    setSent(true);
    showToast({
      title: "Đã ghi nhận yêu cầu khôi phục",
      body: "Nếu tài khoản tồn tại, hướng dẫn đặt lại mật khẩu đã được gửi tới email của bạn.",
      variant: "success",
    });
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <View style={styles.container}>
        <Pressable onPress={() => router.back()} style={styles.backRow}>
          <ArrowLeft size={20} color={colors.ink} />
          <Text style={[styles.backText, { color: colors.ink }]}>Quay lại đăng nhập</Text>
        </Pressable>

        <FadeSlideView style={styles.content}>
          <View style={[styles.orb, { backgroundColor: colors.warmSoft }]}>
            {sent ? (
              <CheckCircle2 size={38} color={colors.primary} />
            ) : (
              <Mail size={36} color={colors.warm} />
            )}
          </View>

          <Text style={[styles.title, { color: colors.ink }]}>
            {sent ? "Kiểm tra hộp thư của bạn" : "Quên mật khẩu?"}
          </Text>
          <Text style={[styles.sub, { color: colors.inkMuted }]}>
            {sent
              ? `Chúng tôi đã gửi hướng dẫn khôi phục tài khoản tới ${email.trim()}. Bạn cũng có thể đổi mật khẩu trực tiếp trong phần Cài đặt bảo mật sau khi đăng nhập.`
              : "Đừng lo lắng. Nhập địa chỉ email bạn dùng để đăng ký Mind Trace AI, chúng tôi sẽ hỗ trợ bạn lấy lại quyền truy cập."}
          </Text>

          {!sent ? (
            <View style={{ width: "100%", gap: 14, marginTop: 8 }}>
              <View
                style={[
                  styles.inputRow,
                  { backgroundColor: colors.card, borderColor: colors.border },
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

              <BouncyPressable
                onPress={handleSend}
                style={[styles.cta, { backgroundColor: colors.primary }]}
              >
                <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>
                  Gửi hướng dẫn đặt lại mật khẩu
                </Text>
              </BouncyPressable>
            </View>
          ) : (
            <BouncyPressable
              onPress={() => router.replace("/(auth)/login")}
              style={[styles.cta, { backgroundColor: colors.primary, width: "100%", marginTop: 12 }]}
            >
              <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>
                Quay về trang Đăng nhập
              </Text>
            </BouncyPressable>
          )}
        </FadeSlideView>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  container: { flex: 1, padding: 22 },
  backRow: { flexDirection: "row", alignItems: "center", gap: 8, paddingVertical: 8 },
  backText: { fontSize: 14, fontWeight: "700" },
  content: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingBottom: 60,
  },
  orb: {
    width: 82,
    height: 82,
    borderRadius: 41,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  title: { fontSize: 24, fontWeight: "900", textAlign: "center" },
  sub: { fontSize: 14, textAlign: "center", lineHeight: 21 },
  inputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 16,
    height: 52,
    borderRadius: 18,
    borderWidth: 1,
  },
  input: { flex: 1, fontSize: 15 },
  cta: {
    height: 52,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 15, fontWeight: "800" },
});
