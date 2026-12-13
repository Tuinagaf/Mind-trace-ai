import React from "react";
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Crown, Sparkles } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

const PLANS = [
  {
    code: "monthly" as const,
    name: "Gói Tháng",
    price: "99.000đ / tháng",
    perks: ["AI Tâm sự không giới hạn", "Lộ trình thích ứng nâng cao", "Ưu tiên đặt lịch Chuyên gia"],
  },
  {
    code: "quarterly" as const,
    name: "Gói 3 Tháng (Phổ biến)",
    price: "249.000đ / 3 tháng",
    perks: ["Tiết kiệm 16%", "Toàn bộ quyền lợi VIP", "Báo cáo xu hướng cảm xúc chi tiết"],
  },
  {
    code: "yearly" as const,
    name: "Gói Năm",
    price: "799.000đ / năm",
    perks: ["Tiết kiệm 33%", "Toàn bộ quyền lợi VIP", "1 buổi định hướng cùng chuyên gia (Demo)"],
  },
];

export default function VipDemoScreen() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const statusQ = useQuery({
    queryKey: ["vip-status"],
    queryFn: async () => {
      const res = await api.get<any>("/vip/status");
      return res;
    },
  });

  const buyDemoMut = useMutation({
    mutationFn: async (plan_code: "monthly" | "quarterly" | "yearly") => {
      const orderRes = await api.post<any>("/vip/orders", { plan_code });
      const orderId = orderRes?.id || orderRes?.order_id;
      if (!orderId) throw new Error("Không tạo được đơn hàng demo");
      return api.post("/vip/simulate-payment", { order_id: orderId });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["vip-status"] });
      showToast({
        title: "Kích hoạt VIP Demo thành công!",
        body: "Đây là thanh toán giả lập phục vụ trải nghiệm đồ án.",
        tone: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể kích hoạt VIP demo."),
  });

  const isVip = Boolean(statusQ.data?.is_vip || statusQ.data?.active);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Mind Trace VIP (Demo)"
        subtitle="Mở khóa trải nghiệm nâng cao • Không trừ tiền thật"
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <FadeSlideView delay={0}>
          <View
            style={[
              styles.hero,
              { backgroundColor: colors.accentSoft, borderColor: colors.accent },
            ]}
          >
            <Crown size={30} color={colors.accent} />
            <Text style={[styles.heroTitle, { color: colors.text }]}>
              {isVip ? "Bạn đang là Hội viên VIP ✨" : "Nâng cấp trải nghiệm chăm sóc tâm trí"}
            </Text>
            <Text style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 }}>
              {isVip
                ? `Hiệu lực đến: ${
                    statusQ.data?.expires_at
                      ? new Date(statusQ.data.expires_at).toLocaleDateString("vi-VN")
                      : "Đang hoạt động"
                  }`
                : "Chế độ Demo giúp bạn trải nghiệm toàn bộ luồng thanh toán và quyền lợi VIP sẵn sàng cho mở rộng thương mại."}
            </Text>
          </View>
        </FadeSlideView>

        {PLANS.map((p, idx) => (
          <FadeSlideView key={p.code} delay={60 + idx * 50}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <Text style={[styles.planName, { color: colors.text }]}>{p.name}</Text>
                <Text style={{ fontWeight: "800", color: colors.primary, flexShrink: 0 }}>{p.price}</Text>
              </View>
              <View style={{ gap: 6, marginVertical: 6 }}>
                {p.perks.map((perk) => (
                  <View key={perk} style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <CheckCircle2 size={15} color={colors.primary} />
                    <Text style={{ color: colors.textSecondary, fontSize: 13.5, flex: 1 }}>{perk}</Text>
                  </View>
                ))}
              </View>
              <BouncyPressable
                disabled={buyDemoMut.isPending}
                onPress={() => buyDemoMut.mutate(p.code)}
                style={[styles.btn, { backgroundColor: colors.primary }]}
              >
                {buyDemoMut.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <>
                    <Sparkles size={16} color="#FFFFFF" />
                    <Text style={styles.btnText}>Kích hoạt thử (Thanh toán Demo)</Text>
                  </>
                )}
              </BouncyPressable>
            </View>
          </FadeSlideView>
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  hero: { padding: 20, borderRadius: 24, borderWidth: 1.5, gap: 8 },
  heroTitle: { fontSize: 19, fontWeight: "800" },
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 8 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  planName: { fontSize: 16, fontWeight: "800", flex: 1 },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
  },
  btnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14 },
});
