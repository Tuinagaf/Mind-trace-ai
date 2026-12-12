import React, { useRef, useState } from "react";
import { Animated, Modal, Pressable, StyleSheet, Text, View } from "react-native";
import {
  Compass,
  HeartHandshake,
  MessageCircleHeart,
  ShieldCheck,
  Sparkles,
  Sun,
} from "lucide-react-native";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";

interface TourStep {
  title: string;
  desc: string;
  tip: string;
  icon: React.ComponentType<any>;
  accent: "primary" | "warm" | "sun" | "cool";
}

const TOUR_STEPS: TourStep[] = [
  {
    title: "Trang Hôm nay & Nhịp cảm xúc",
    desc: "Mỗi ngày bạn có thể check-in nhanh 2 lần (sáng & tối) và xem bản tóm tắt nguồn căng thẳng tự động cập nhật từ dữ liệu thật của bạn.",
    tip: "Tâm sự xong mà bạn hết căng thẳng chủ đề nào, hệ thống sẽ tự hạ mức độ chủ đề đó ngay!",
    icon: Sun,
    accent: "sun",
  },
  {
    title: "Nút AI Tâm sự nổi ở giữa",
    desc: "Chạm biểu tượng tròn ở chính giữa thanh điều hướng bất cứ lúc nào để trò chuyện riêng tư cùng Trợ lý AI đồng cảm, lưu bộ nhớ cá nhân và nhận bài tập giảm áp lực.",
    tip: "Mọi tin nhắn đều được mã hóa bảo vệ trong cơ sở dữ liệu.",
    icon: MessageCircleHeart,
    accent: "primary",
  },
  {
    title: "Tìm mọi chức năng phụ tại Khám phá",
    desc: "Tab Khám phá gom gọn Lộ trình Wellness (26+ video YouTube), Cộng đồng chia sẻ và toàn bộ tiện ích phụ: Sàng lọc DASS-21/PHQ-4, Phân tích sâu AI, Nhật ký, Tin nhắn bạn bè, Tarot & Thần số học.",
    tip: "Thanh tiện ích trượt ngang trên Trang chủ cũng giúp mở nhanh chỉ với 1 chạm.",
    icon: Compass,
    accent: "warm",
  },
  {
    title: "Đặt lịch Chuyên gia & Đánh giá xác thực",
    desc: "Tìm chuyên gia theo sao đánh giá xác thực, chọn khung giờ 30 phút trực tiếp, đồng ý chia sẻ tóm tắt và đánh giá 1–5 sao sau khi hoàn tất buổi tham vấn.",
    tip: "Hệ thống có 6 lớp chống spam & bom review để đảm bảo điểm sao minh bạch.",
    icon: HeartHandshake,
    accent: "cool",
  },
  {
    title: "Quyền riêng tư do bạn làm chủ",
    desc: "Trong mục Cá nhân, bạn có thể đổi giao diện Sáng/Tối, quản lý phiên thiết bị, bật/tắt chia sẻ AI hoặc xem lại hướng dẫn này bất cứ lúc nào.",
    tip: "Chúc bạn có một hành trình dịu dàng cùng Mind Trace AI!",
    icon: ShieldCheck,
    accent: "primary",
  },
];

export function NewUserTourModal({
  visible,
  onDone,
}: {
  visible: boolean;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const [stepIdx, setStepIdx] = useState(0);
  const fadeAnim = useRef(new Animated.Value(1)).current;

  const step = TOUR_STEPS[stepIdx];
  const Icon = step.icon;

  const accentBg =
    step.accent === "sun"
      ? colors.sunSoft
      : step.accent === "warm"
      ? colors.warmSoft
      : step.accent === "cool"
      ? colors.coolSoft
      : colors.primarySoft;

  const accentColor =
    step.accent === "sun"
      ? colors.sun
      : step.accent === "warm"
      ? colors.warm
      : step.accent === "cool"
      ? colors.cool
      : colors.primary;

  const goStep = (next: number) => {
    Animated.timing(fadeAnim, { toValue: 0, duration: 120, useNativeDriver: true }).start(() => {
      setStepIdx(next);
      Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }).start();
    });
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onDone}>
      <View style={styles.backdrop}>
        <View
          style={[
            styles.sheet,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={styles.topRow}>
            <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
              <Sparkles size={13} color={colors.primary} />
              <Text style={[styles.badgeText, { color: colors.primary }]}>
                Hướng dẫn nhanh ({stepIdx + 1}/{TOUR_STEPS.length})
              </Text>
            </View>
            <Pressable onPress={onDone} hitSlop={10}>
              <Text style={[styles.skipText, { color: colors.inkMuted }]}>Bỏ qua</Text>
            </Pressable>
          </View>

          <Animated.View style={[styles.body, { opacity: fadeAnim }]}>
            <View style={[styles.iconHero, { backgroundColor: accentBg }]}>
              <Icon size={36} color={accentColor} />
            </View>
            <Text style={[styles.title, { color: colors.ink }]}>{step.title}</Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>{step.desc}</Text>
            <View
              style={[
                styles.tipBox,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.tipText, { color: colors.ink }]}>💡 {step.tip}</Text>
            </View>
          </Animated.View>

          {/* Dots */}
          <View style={styles.dotsRow}>
            {TOUR_STEPS.map((_, idx) => (
              <View
                key={idx}
                style={[
                  styles.dot,
                  {
                    width: idx === stepIdx ? 22 : 7,
                    backgroundColor: idx === stepIdx ? colors.primary : colors.border,
                  },
                ]}
              />
            ))}
          </View>

          {/* Actions */}
          <View style={styles.actionsRow}>
            {stepIdx > 0 ? (
              <BouncyPressable
                onPress={() => goStep(stepIdx - 1)}
                style={[
                  styles.secondaryBtn,
                  { borderColor: colors.border, backgroundColor: colors.surfaceAlt },
                ]}
              >
                <Text style={[styles.secondaryBtnText, { color: colors.ink }]}>Quay lại</Text>
              </BouncyPressable>
            ) : (
              <View style={{ width: 88 }} />
            )}

            <BouncyPressable
              onPress={() => {
                if (stepIdx < TOUR_STEPS.length - 1) {
                  goStep(stepIdx + 1);
                } else {
                  setStepIdx(0);
                  onDone();
                }
              }}
              style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={[styles.primaryBtnText, { color: colors.primaryForeground }]}>
                {stepIdx < TOUR_STEPS.length - 1 ? "Tiếp theo →" : "Bắt đầu trải nghiệm"}
              </Text>
            </BouncyPressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.58)",
    justifyContent: "center",
    padding: 20,
  },
  sheet: {
    borderRadius: 28,
    padding: 22,
    borderWidth: 1,
    gap: 18,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    fontSize: 11.5,
    fontWeight: "700",
  },
  skipText: {
    fontSize: 13,
    fontWeight: "600",
  },
  body: {
    alignItems: "center",
    gap: 12,
  },
  iconHero: {
    width: 78,
    height: 78,
    borderRadius: 39,
    alignItems: "center",
    justifyContent: "center",
    marginVertical: 4,
  },
  title: {
    fontSize: 19,
    fontWeight: "800",
    textAlign: "center",
  },
  desc: {
    fontSize: 13.5,
    lineHeight: 20,
    textAlign: "center",
  },
  tipBox: {
    width: "100%",
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  tipText: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  dotsRow: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  dot: {
    height: 7,
    borderRadius: 999,
  },
  actionsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  secondaryBtn: {
    paddingHorizontal: 18,
    paddingVertical: 13,
    borderRadius: 999,
    borderWidth: 1,
  },
  secondaryBtnText: {
    fontSize: 13.5,
    fontWeight: "700",
  },
  primaryBtn: {
    flex: 1,
    paddingVertical: 14,
    borderRadius: 999,
    alignItems: "center",
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: "800",
  },
});
