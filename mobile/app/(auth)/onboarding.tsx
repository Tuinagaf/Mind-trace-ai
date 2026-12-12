import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import {
  ArrowLeft,
  Check,
  Clock,
  Feather,
  HeartHandshake,
  Moon,
  Sparkles,
  Sun,
  Wind,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

const GOALS = [
  { code: "calm_mind", label: "Giảm căng thẳng & lo âu", sub: "Thở sâu, grounding và xoa dịu tâm trí", icon: Wind },
  { code: "better_sleep", label: "Ngủ ngon và sâu hơn", sub: "Thư giãn trước giờ ngủ, bỏ thói quen thức khuya", icon: Moon },
  { code: "emotional_clarity", label: "Hiểu cảm xúc mỗi ngày", sub: "Nhật ký, check-in và phân tích cảm xúc AI", icon: Sun },
  { code: "work_balance", label: "Vượt qua kiệt sức (Burnout)", sub: "Tái tạo năng lượng công việc & học tập", icon: Sparkles },
  { code: "expert_support", label: "Tìm chuyên gia đồng hành", sub: "Tham vấn 1-1 cùng chuyên gia đã xác minh", icon: HeartHandshake },
  { code: "daily_rhythm", label: "Xây nhịp sống cân bằng", sub: "Thói quen nhỏ dễ duy trì mỗi ngày", icon: Feather },
];

const STRESS_LEVELS = [
  { val: 2, title: "Khá nhẹ nhàng", desc: "Tôi chỉ muốn duy trì thói quen tích cực" },
  { val: 3, title: "Hơi căng thẳng", desc: "Thỉnh thoảng áp lực công việc hoặc học tập" },
  { val: 4, title: "Khá mệt mỏi & lo âu", desc: "Cần các bài tập hạ tải dịu nhẹ ngay" },
  { val: 5, title: "Rất quá tải lúc này", desc: "Ưu tiên bài tập siêu nhẹ và gợi ý hỗ trợ sâu" },
];

const DAILY_MINUTES = [
  { mins: 5, title: "5 phút / ngày", desc: "Ngắn gọn, dễ làm ngay giữa giờ nghỉ" },
  { mins: 10, title: "10 phút / ngày", desc: "Cân bằng lý tưởng cho người bận rộn (Khuyên dùng)" },
  { mins: 15, title: "15 phút / ngày", desc: "Đủ sâu cho thở, thiền và ghi chú cảm xúc" },
  { mins: 20, title: "20+ phút / ngày", desc: "Đầu tư trọn vẹn cho phục hồi tinh thần" },
];

const PACES = [
  { code: "gentle", title: "Nhẹ nhàng", desc: "Ít hoạt động, không tạo áp lực hoàn thành" },
  { code: "steady", title: "Đều đặn", desc: "Nhịp độ ổn định, tiến bộ từng chút mỗi ngày" },
  { code: "active", title: "Tích cực", desc: "Đa dạng bài tập vận động, chánh niệm và kết nối" },
];

export default function OnboardingScreen() {
  const { colors } = useTheme();
  const { user, completeOnboarding } = useAuth();
  const { showToast } = useToast();
  const router = useRouter();

  const [step, setStep] = useState(0);
  const [selectedGoals, setSelectedGoals] = useState<string[]>(["calm_mind", "better_sleep"]);
  const [initialStress, setInitialStress] = useState<number>(3);
  const [dailyMinutes, setDailyMinutes] = useState<number>(10);
  const [pace, setPace] = useState<string>("gentle");
  const [saving, setSaving] = useState(false);

  // Lively Headspace-style breathing orb + smooth slide transitions
  const breathe = useRef(new Animated.Value(1)).current;
  const stepSlide = useRef(new Animated.Value(0)).current;
  const stepFade = useRef(new Animated.Value(1)).current;
  const progressAnim = useRef(new Animated.Value(0.25)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, {
          toValue: 1.12,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(breathe, {
          toValue: 0.96,
          duration: 2100,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [breathe]);

  useEffect(() => {
    Animated.spring(progressAnim, {
      toValue: (step + 1) / 4,
      stiffness: 140,
      damping: 18,
      useNativeDriver: false,
    }).start();
  }, [step, progressAnim]);

  const transitionStep = (next: number) => {
    const dir = next > step ? 1 : -1;
    Animated.parallel([
      Animated.timing(stepFade, { toValue: 0, duration: 140, useNativeDriver: true }),
      Animated.timing(stepSlide, { toValue: -24 * dir, duration: 140, useNativeDriver: true }),
    ]).start(() => {
      setStep(next);
      stepSlide.setValue(24 * dir);
      Animated.parallel([
        Animated.timing(stepFade, { toValue: 1, duration: 240, useNativeDriver: true }),
        Animated.spring(stepSlide, {
          toValue: 0,
          stiffness: 180,
          damping: 18,
          useNativeDriver: true,
        }),
      ]).start();
    });
  };

  const toggleGoal = (code: string) => {
    setSelectedGoals((prev) => {
      if (prev.includes(code)) {
        return prev.length > 1 ? prev.filter((c) => c !== code) : prev;
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), code];
      }
      return [...prev, code];
    });
  };

  const handleFinish = async () => {
    setSaving(true);
    try {
      await api.post("/wellness/baseline", {
        focus_areas: selectedGoals.length > 0 ? selectedGoals : ["calm_mind"],
        daily_time_minutes: dailyMinutes,
        preferred_pace: pace,
      });
      // Record initial check-in so Dashboard already reflects their starting state!
      await api
        .post(
          "/dashboard/checkin",
          {
            mood_score: Math.max(1, 6 - initialStress),
            mood_label: initialStress >= 4 ? "Lo âu" : initialStress === 3 ? "Bình thường" : "Bình yên",
            energy_level: Math.max(1, 6 - initialStress),
            stress_level: initialStress,
            note: `Mục tiêu khởi đầu: ${selectedGoals.join(", ")}`,
          },
          { idempotent: true }
        )
        .catch(() => {});
      await Promise.allSettled([
        api.put("/me/consents", {
          ai_sharing: { accepted: true },
          analytics: { accepted: true },
        }),
        api.put("/me/consents/personal_mood_view", { granted: true }),
        api.put("/me/consents/ai_deep_questions", { granted: true }),
        api.put("/me/consents/anonymous_analytics", { granted: true }),
        api.put("/me/consents/community_profile_public", { granted: true }),
      ]);
      showToast({
        title: "Đã tạo lộ trình cá nhân hóa!",
        body: "Chào mừng bạn đến với không gian Mind Trace AI.",
        variant: "success",
      });
    } catch {
      // Non-blocking: still let user enter app cleanly
    } finally {
      setSaving(false);
      await completeOnboarding();
      router.replace("/(user)");
    }
  };

  const orbColors = [colors.primarySoft, colors.sunSoft, colors.warmSoft, colors.coolSoft];
  const orbTint = [colors.primary, colors.sun, colors.warm, colors.cool];

  const progressWidth = progressAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      {/* Top Progress Bar */}
      <View style={styles.topHeader}>
        {step > 0 ? (
          <Pressable onPress={() => transitionStep(step - 1)} hitSlop={10}>
            <ArrowLeft size={22} color={colors.ink} />
          </Pressable>
        ) : (
          <View style={{ width: 22 }} />
        )}

        <View style={[styles.progressTrack, { backgroundColor: colors.surfaceAlt }]}>
          <Animated.View
            style={[
              styles.progressFill,
              { width: progressWidth, backgroundColor: colors.primary },
            ]}
          />
        </View>

        <Pressable
          onPress={async () => {
            await completeOnboarding();
            router.replace("/(user)");
          }}
        >
          <Text style={[styles.skipText, { color: colors.inkMuted }]}>Bỏ qua</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
      >
        {/* Headspace-style Living Breathing Orb */}
        <View style={styles.orbSection}>
          <Animated.View
            style={[
              styles.breathingOrb,
              {
                backgroundColor: orbColors[step],
                transform: [{ scale: breathe }],
              },
            ]}
          >
            <View
              style={[
                styles.innerOrb,
                { backgroundColor: orbTint[step] },
              ]}
            >
              {step === 0 && <Sparkles size={26} color="#FFFFFF" />}
              {step === 1 && <Sun size={26} color="#FFFFFF" />}
              {step === 2 && <Clock size={26} color="#FFFFFF" />}
              {step === 3 && <Feather size={26} color="#FFFFFF" />}
            </View>
          </Animated.View>
          <Text style={[styles.stepPill, { color: colors.primary }]}>
            BƯỚC {step + 1} / 4
          </Text>
        </View>

        <Animated.View
          style={{
            opacity: stepFade,
            transform: [{ translateX: stepSlide }],
            gap: 14,
          }}
        >
          {step === 0 && (
            <>
              <Text style={[styles.heading, { color: colors.ink }]}>
                Điều gì mang {user?.fullName ? user.fullName.split(" ").pop() : "bạn"} đến với Mind Trace hôm nay?
              </Text>
              <Text style={[styles.sub, { color: colors.inkMuted }]}>
                Chọn tối đa 3 mục tiêu để hệ thống thiết kế lộ trình phù hợp nhất cho bạn.
              </Text>
              <View style={styles.list}>
                {GOALS.map((g) => {
                  const Icon = g.icon;
                  const active = selectedGoals.includes(g.code);
                  return (
                    <BouncyPressable
                      key={g.code}
                      onPress={() => toggleGoal(g.code)}
                      style={[
                        styles.optionCard,
                        {
                          backgroundColor: active ? colors.primarySoft : colors.card,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.optionIcon,
                          { backgroundColor: active ? colors.primary : colors.surfaceAlt },
                        ]}
                      >
                        <Icon size={18} color={active ? colors.primaryForeground : colors.primary} />
                      </View>
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: colors.ink }]}>{g.label}</Text>
                        <Text style={[styles.optionSub, { color: colors.inkMuted }]}>{g.sub}</Text>
                      </View>
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            backgroundColor: active ? colors.primary : "transparent",
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        {active && <Check size={13} color={colors.primaryForeground} />}
                      </View>
                    </BouncyPressable>
                  );
                })}
              </View>
            </>
          )}

          {step === 1 && (
            <>
              <Text style={[styles.heading, { color: colors.ink }]}>
                Gần đây mức căng thẳng của bạn đang ở tầm nào?
              </Text>
              <Text style={[styles.sub, { color: colors.inkMuted }]}>
                Không có câu trả lời đúng hay sai — điều này giúp lộ trình không bị quá tải.
              </Text>
              <View style={styles.list}>
                {STRESS_LEVELS.map((s) => {
                  const active = initialStress === s.val;
                  return (
                    <BouncyPressable
                      key={s.val}
                      onPress={() => setInitialStress(s.val)}
                      style={[
                        styles.optionCard,
                        {
                          backgroundColor: active ? colors.sunSoft : colors.card,
                          borderColor: active ? colors.sun : colors.border,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: colors.ink }]}>{s.title}</Text>
                        <Text style={[styles.optionSub, { color: colors.inkMuted }]}>{s.desc}</Text>
                      </View>
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            backgroundColor: active ? colors.sun : "transparent",
                            borderColor: active ? colors.sun : colors.border,
                          },
                        ]}
                      >
                        {active && <Check size={13} color="#FFFFFF" />}
                      </View>
                    </BouncyPressable>
                  );
                })}
              </View>
            </>
          )}

          {step === 2 && (
            <>
              <Text style={[styles.heading, { color: colors.ink }]}>
                Bạn có thể dành bao nhiêu phút mỗi ngày cho bản thân?
              </Text>
              <Text style={[styles.sub, { color: colors.inkMuted }]}>
                Chỉ cần vài phút đều đặn cũng tạo nên thay đổi tích cực rõ rệt.
              </Text>
              <View style={styles.list}>
                {DAILY_MINUTES.map((m) => {
                  const active = dailyMinutes === m.mins;
                  return (
                    <BouncyPressable
                      key={m.mins}
                      onPress={() => setDailyMinutes(m.mins)}
                      style={[
                        styles.optionCard,
                        {
                          backgroundColor: active ? colors.warmSoft : colors.card,
                          borderColor: active ? colors.warm : colors.border,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: colors.ink }]}>{m.title}</Text>
                        <Text style={[styles.optionSub, { color: colors.inkMuted }]}>{m.desc}</Text>
                      </View>
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            backgroundColor: active ? colors.warm : "transparent",
                            borderColor: active ? colors.warm : colors.border,
                          },
                        ]}
                      >
                        {active && <Check size={13} color="#FFFFFF" />}
                      </View>
                    </BouncyPressable>
                  );
                })}
              </View>
            </>
          )}

          {step === 3 && (
            <>
              <Text style={[styles.heading, { color: colors.ink }]}>
                Bạn muốn nhịp độ đồng hành như thế nào?
              </Text>
              <Text style={[styles.sub, { color: colors.inkMuted }]}>
                Bạn luôn có thể điều chỉnh lại bất cứ lúc nào trong phần Lộ trình chăm sóc.
              </Text>
              <View style={styles.list}>
                {PACES.map((p) => {
                  const active = pace === p.code;
                  return (
                    <BouncyPressable
                      key={p.code}
                      onPress={() => setPace(p.code)}
                      style={[
                        styles.optionCard,
                        {
                          backgroundColor: active ? colors.primarySoft : colors.card,
                          borderColor: active ? colors.primary : colors.border,
                        },
                      ]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={[styles.optionTitle, { color: colors.ink }]}>{p.title}</Text>
                        <Text style={[styles.optionSub, { color: colors.inkMuted }]}>{p.desc}</Text>
                      </View>
                      <View
                        style={[
                          styles.checkCircle,
                          {
                            backgroundColor: active ? colors.primary : "transparent",
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        {active && <Check size={13} color={colors.primaryForeground} />}
                      </View>
                    </BouncyPressable>
                  );
                })}
              </View>
            </>
          )}
        </Animated.View>
      </ScrollView>

      {/* Bottom Sticky CTA */}
      <View style={[styles.footerBar, { backgroundColor: colors.canvas, borderTopColor: colors.border }]}>
        <BouncyPressable
          onPress={() => {
            if (step < 3) {
              transitionStep(step + 1);
            } else {
              void handleFinish();
            }
          }}
          disabled={saving}
          style={[styles.cta, { backgroundColor: colors.primary }]}
        >
          {saving ? (
            <ActivityIndicator color={colors.primaryForeground} />
          ) : (
            <Text style={[styles.ctaText, { color: colors.primaryForeground }]}>
              {step < 3 ? "Tiếp tục →" : "Khởi tạo không gian của tôi"}
            </Text>
          )}
        </BouncyPressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 14,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 8,
  },
  progressTrack: {
    flex: 1,
    height: 7,
    borderRadius: 999,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 999,
  },
  skipText: { fontSize: 13, fontWeight: "700" },
  scroll: { paddingHorizontal: 22, paddingBottom: 32, gap: 14 },
  orbSection: { alignItems: "center", paddingTop: 10, paddingBottom: 4, gap: 10 },
  breathingOrb: {
    width: 86,
    height: 86,
    borderRadius: 43,
    alignItems: "center",
    justifyContent: "center",
  },
  innerOrb: {
    width: 56,
    height: 56,
    borderRadius: 28,
    alignItems: "center",
    justifyContent: "center",
  },
  stepPill: { fontSize: 11.5, fontWeight: "800", letterSpacing: 1.2 },
  heading: { fontSize: 23, fontWeight: "900", textAlign: "center", lineHeight: 30 },
  sub: { fontSize: 13.5, textAlign: "center", lineHeight: 20, marginBottom: 4 },
  list: { gap: 10 },
  optionCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    borderRadius: 22,
    borderWidth: 1.5,
  },
  optionIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  optionTitle: { fontSize: 15, fontWeight: "800" },
  optionSub: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  checkCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  footerBar: {
    paddingHorizontal: 22,
    paddingVertical: 14,
    borderTopWidth: 1,
  },
  cta: {
    height: 54,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  ctaText: { fontSize: 15.5, fontWeight: "800" },
});
