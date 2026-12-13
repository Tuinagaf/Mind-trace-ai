import React, { useRef, useState } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  BarChart3,
  Compass,
  HeartHandshake,
  MessageCircle,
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
    title: "Trang Hôm nay & Nhắc sàng lọc mỗi tuần",
    desc: "Ghi nhận trạng thái cảm xúc 2 lần/ngày (Sáng & Tối), xem tóm tắt nguồn căng thẳng tự động cập nhật và làm bài sàng lọc PHQ-4 / DASS-21 để AI đồng bộ lộ trình chuẩn xác nhất.",
    tip: "Nếu bài sàng lọc quá 7 ngày, app sẽ nhắc nhẹ — bạn luôn có thể chọn bỏ qua 1 tuần hoặc tắt nhắc.",
    icon: Sun,
    accent: "sun",
  },
  {
    title: "Nút AI đa thao tác ở giữa thanh dưới",
    desc: "Chạm 1 lần để vào AI Tâm sự • Chạm nhanh 2 lần để mở AI Phân tích cảm xúc sâu • Nhấn giữ để hiện cùng lúc 2 lối tắt AI ngay phía trên nút.",
    tip: "Sau khi Phân tích sâu AI xong, bấm 1 nút để AI tự xếp Lộ trình chăm sóc cho riêng bạn!",
    icon: MessageCircleHeart,
    accent: "primary",
  },
  {
    title: "Khám phá: Lộ trình • Cộng đồng • Kiến thức",
    desc: "Lộ trình của bạn tách riêng khỏi kho 26+ bài tập video YouTube; Cộng đồng kiểu Reddit đủ 8 chủ đề và chạm tên tác giả để xem trang cá nhân; kèm Thư viện Kiến thức đã kiểm duyệt.",
    tip: "Bạn có thể thêm bất kỳ bài tập nào vào Lộ trình hôm nay hoặc chia sẻ thẳng cho bạn bè và chuyên gia.",
    icon: Compass,
    accent: "warm",
  },
  {
    title: "Nhắn tin Bạn bè & Tham vấn Chuyên gia 1-1",
    desc: "Tab Nhắn tin gom gọn cả khung chat Bạn bè lẫn phòng Tham vấn Chuyên gia — hỗ trợ gửi ảnh/video từ điện thoại và chia sẻ trực tiếp bài viết, bài tập thư giãn.",
    tip: "Kết bạn mới dễ dàng tại mục “Tìm & Gợi ý bạn” ngay trong tab Nhắn tin.",
    icon: MessageCircle,
    accent: "cool",
  },
  {
    title: "Đặt nhiều khung giờ Chuyên gia liền kề",
    desc: "Chọn nhanh gói 30 phút (1 khung), 60 phút (2 khung liên tiếp), 90 phút (3 khung) hoặc tự chọn nhiều khung giờ liên tiếp, đồng ý chia sẻ tóm tắt và đánh giá 1–5 sao xác thực.",
    tip: "Bạn cũng có thể nộp hồ sơ Đăng ký trở thành Chuyên gia ngay trong mục Cá nhân hoặc Tiện ích.",
    icon: HeartHandshake,
    accent: "primary",
  },
  {
    title: "Biểu đồ Phân tích, Nền ứng dụng & Quyền riêng tư",
    desc: "Trong mục Cá nhân, mở “Chi tiết Phân tích của tôi” (Ngày / Tuần / Tháng), đổi 5 chủ đề nền Sáng/Tối dịu mắt, quản lý quyền xem trang cá nhân và phiên thiết bị.",
    tip: "Bạn luôn có thể xem lại hướng dẫn này bất cứ lúc nào trong Cá nhân → Giao diện & Hướng dẫn!",
    icon: BarChart3,
    accent: "warm",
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
            { backgroundColor: colors.card, borderColor: colors.border, maxHeight: "86%" },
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

          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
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
          </ScrollView>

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
            ) : null}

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
