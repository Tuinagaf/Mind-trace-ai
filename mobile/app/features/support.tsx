import React from "react";
import { Linking, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { HeartHandshake, PhoneCall, ShieldAlert, Wind } from "lucide-react-native";
import { useTheme } from "../../src/theme/ThemeContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

const HOTLINES = [
  {
    name: "Đường dây nóng Hỗ trợ Tâm lý 24/7",
    number: "1900599930",
    display: "1900 599 930",
    desc: "Lắng nghe & hỗ trợ khủng hoảng tâm lý miễn phí, bảo mật.",
  },
  {
    name: "Tổng đài Quốc gia Bảo vệ Trẻ em & Thanh thiếu niên",
    number: "111",
    display: "111",
    desc: "Miễn cước toàn quốc 24/7 cho trẻ em, học sinh và gia đình.",
  },
  {
    name: "Cấp cứu Y tế Khẩn cấp",
    number: "115",
    display: "115",
    desc: "Gọi ngay khi bạn hoặc người thân đang trong tình huống nguy hiểm tính mạng.",
  },
];

export default function CrisisSupportScreen() {
  const { colors } = useTheme();

  const dial = (num: string) => {
    Linking.openURL(`tel:${num}`).catch(() => {});
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Hỗ trợ Khẩn cấp 24/7"
        subtitle="Bạn không một mình • Luôn có người lắng nghe"
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <FadeSlideView delay={0}>
          <View
            style={[
              styles.hero,
              { backgroundColor: colors.dangerSoft, borderColor: colors.danger },
            ]}
          >
            <ShieldAlert size={28} color={colors.danger} />
            <Text style={[styles.heroTitle, { color: colors.text }]}>
              Nếu bạn đang thấy quá tải hoặc mất an toàn
            </Text>
            <Text style={[styles.heroDesc, { color: colors.textSecondary }]}>
              Hãy gọi ngay một trong các tổng đài bên dưới hoặc liên hệ người thân tin cậy ở gần bạn nhất.
            </Text>
          </View>
        </FadeSlideView>

        {HOTLINES.map((h, i) => (
          <FadeSlideView key={h.number} delay={60 + i * 50}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.name, { color: colors.text }]}>{h.name}</Text>
              <Text style={[styles.desc, { color: colors.textSecondary }]}>{h.desc}</Text>
              <BouncyPressable
                onPress={() => dial(h.number)}
                style={[styles.callBtn, { backgroundColor: colors.danger }]}
              >
                <PhoneCall size={18} color="#FFFFFF" />
                <Text style={styles.callBtnText}>Gọi ngay {h.display}</Text>
              </BouncyPressable>
            </View>
          </FadeSlideView>
        ))}

        <FadeSlideView delay={220}>
          <View
            style={[
              styles.card,
              { backgroundColor: colors.primarySoft, borderColor: colors.primary },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Wind size={20} color={colors.primary} />
              <Text style={[styles.name, { color: colors.primary, flex: 1 }]}>
                Neo bình tĩnh nhanh 5-4-3-2-1
              </Text>
            </View>
            <Text style={[styles.desc, { color: colors.text }]}>
              • Nhìn xung quanh và gọi tên 5 vật bạn thấy{"\n"}
              • Chạm vào 4 bề mặt khác nhau gần tay bạn{"\n"}
              • Lắng nghe 3 âm thanh xung quanh{"\n"}
              • Hít sâu 4 giây — giữ 4 giây — thở ra chậm 6 giây
            </Text>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 4 }}>
              <HeartHandshake size={16} color={colors.primary} />
              <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12.5, flex: 1 }}>
                Mind Trace AI luôn đồng hành cùng sự an toàn của bạn.
              </Text>
            </View>
          </View>
        </FadeSlideView>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 12, paddingBottom: 40 },
  hero: { padding: 18, borderRadius: 22, borderWidth: 1.5, gap: 8 },
  heroTitle: { fontSize: 18, fontWeight: "800" },
  heroDesc: { fontSize: 14, lineHeight: 20 },
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 8 },
  name: { fontSize: 16, fontWeight: "800" },
  desc: { fontSize: 13.5, lineHeight: 20 },
  callBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 13,
    borderRadius: 14,
    marginTop: 4,
  },
  callBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
});
