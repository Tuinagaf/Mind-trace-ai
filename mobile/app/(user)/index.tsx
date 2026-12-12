import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Bell,
  BookOpen,
  Brain,
  CheckCircle2,
  ClipboardList,
  Crown,
  HeartHandshake,
  MessageCircle,
  Moon,
  PhoneCall,
  Play,
  Sparkles,
  Sun,
  Sunrise,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

const MOOD_CHOICES = [
  { score: 1, label: "Kiệt sức", short: "1" },
  { score: 2, label: "Lo âu", short: "2" },
  { score: 3, label: "Bình thường", short: "3" },
  { score: 4, label: "Bình yên", short: "4" },
  { score: 5, label: "Vui vẻ", short: "5" },
];

function getTimeGreeting(): { text: string; period: "morning" | "afternoon" | "evening" } {
  const hour = new Date().getHours();
  if (hour < 12) return { text: "Chào buổi sáng", period: "morning" };
  if (hour < 18) return { text: "Chào buổi chiều", period: "afternoon" };
  return { text: "Chào buổi tối", period: "evening" };
}

export default function UserHomeScreen() {
  const { colors } = useTheme();
  const { user, setSpace } = useAuth();
  const { showToast, unreadCount, refreshUnread } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const greeting = useMemo(() => getTimeGreeting(), []);
  const firstName = user?.fullName?.trim().split(/\s+/).pop() || "bạn";

  const [selectedMood, setSelectedMood] = useState<number>(4);
  const [selectedStress, setSelectedStress] = useState<number>(2);
  const [checkinNote, setCheckinNote] = useState("");
  const [submittingCheckin, setSubmittingCheckin] = useState(false);

  const overviewQuery = useQuery({
    queryKey: ["mobile", "dashboard", "overview"],
    queryFn: () => api.get<any>("/dashboard/overview"),
  });

  const stressSummaryQuery = useQuery({
    queryKey: ["mobile", "dashboard", "stress-summary"],
    queryFn: () => api.get<any>("/dashboard/stress-summary"),
  });

  const wellnessQuery = useQuery({
    queryKey: ["mobile", "wellness", "plan"],
    queryFn: () => api.get<any>("/wellness/plan"),
  });

  const refreshing =
    overviewQuery.isRefetching || stressSummaryQuery.isRefetching || wellnessQuery.isRefetching;

  const onRefresh = async () => {
    await Promise.all([
      overviewQuery.refetch(),
      stressSummaryQuery.refetch(),
      wellnessQuery.refetch(),
      refreshUnread(),
    ]);
  };

  const handleCheckin = async () => {
    setSubmittingCheckin(true);
    try {
      const moodObj = MOOD_CHOICES.find((m) => m.score === selectedMood) || MOOD_CHOICES[3];
      await api.post(
        "/dashboard/checkin",
        {
          mood_score: selectedMood,
          mood_label: moodObj.label,
          energy_level: selectedMood,
          stress_level: selectedStress,
          note: checkinNote.trim() || undefined,
        },
        { idempotent: true }
      );
      setCheckinNote("");
      showToast({
        title: "Đã lưu điểm danh cảm xúc!",
        body: `Trạng thái "${moodObj.label}" đã được cập nhật vào biểu đồ xu hướng.`,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard"] });
    } catch (err: any) {
      showToast({
        title: "Chưa thể lưu điểm danh",
        body: err?.message || "Bạn có thể đã check-in đủ 2 lần hôm nay.",
        variant: "warning",
      });
    } finally {
      setSubmittingCheckin(false);
    }
  };

  const stressData = stressSummaryQuery.data;
  const activeStressors: any[] = stressData?.active_stressors || [];
  const relievedStressors: any[] = stressData?.relieved_stressors || [];
  const todayActivities: any[] = wellnessQuery.data?.today?.activities || [];
  const featuredActivity = todayActivities[0];

  const QUICK_TOOLS = [
    { label: "Sàng lọc\nDASS-21", icon: ClipboardList, bg: colors.primarySoft, tint: colors.primary, route: "/features/screening" },
    { label: "Phân tích\ncảm xúc AI", icon: Brain, bg: colors.warmSoft, tint: colors.warm, route: "/features/ai-analysis" },
    { label: "Nhật ký\nriêng tư", icon: BookOpen, bg: colors.sunSoft, tint: colors.sun, route: "/features/journal" },
    { label: "Tin nhắn\nBạn bè", icon: MessageCircle, bg: colors.coolSoft, tint: colors.cool, route: "/features/messages" },
    { label: "Tarot\nhàng ngày", icon: Sparkles, bg: colors.warmSoft, tint: colors.warm, route: "/features/tarot" },
    { label: "Thần số\nhọc", icon: Sun, bg: colors.sunSoft, tint: colors.sun, route: "/features/numerology" },
    { label: "Hỗ trợ\nkhẩn cấp", icon: PhoneCall, bg: colors.dangerSoft, tint: colors.danger, route: "/features/support" },
    { label: "Thành viên\nVIP", icon: Crown, bg: colors.primarySoft, tint: colors.primary, route: "/features/vip" },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} />
        }
      >
        {/* Top Greeting Header + Space Switcher + Bell */}
        <FadeSlideView style={styles.headerRow}>
          <View style={{ flex: 1 }}>
            <View style={styles.greetingRow}>
              {greeting.period === "morning" ? (
                <Sunrise size={18} color={colors.sun} />
              ) : greeting.period === "afternoon" ? (
                <Sun size={18} color={colors.warm} />
              ) : (
                <Moon size={18} color={colors.cool} />
              )}
              <Text style={[styles.greetingEyebrow, { color: colors.inkMuted }]}>
                {greeting.text},
              </Text>
            </View>
            <Text style={[styles.greetingName, { color: colors.ink }]} numberOfLines={1}>
              {firstName}
            </Text>
          </View>

          <View style={styles.headerActions}>
            {user?.isProfessional && (
              <BouncyPressable
                onPress={() => {
                  setSpace("expert");
                  router.replace("/(pro)");
                }}
                style={[
                  styles.spaceChip,
                  { backgroundColor: colors.warmSoft, borderColor: colors.warm },
                ]}
              >
                <HeartHandshake size={14} color={colors.warm} />
                <Text style={[styles.spaceChipText, { color: colors.warm }]}>Chuyên gia</Text>
              </BouncyPressable>
            )}

            <BouncyPressable
              onPress={() => router.push("/features/notifications")}
              style={[
                styles.bellBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Bell size={20} color={colors.ink} />
              {unreadCount > 0 && (
                <View style={[styles.badgeDot, { backgroundColor: colors.warm }]}>
                  <Text style={styles.badgeNum}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
                </View>
              )}
            </BouncyPressable>
          </View>
        </FadeSlideView>

        {/* Featured Today's Wellness Hero Card (Headspace-style) */}
        <FadeSlideView delay={60}>
          <BouncyPressable
            onPress={() => router.push("/(user)/explore")}
            style={[
              styles.heroCard,
              { backgroundColor: colors.primary, shadowColor: colors.primary },
            ]}
          >
            <View style={styles.heroTop}>
              <View style={styles.heroBadge}>
                <Sparkles size={13} color="#FFFFFF" />
                <Text style={styles.heroBadgeText}>LỘ TRÌNH HÔM NAY</Text>
              </View>
              <View style={styles.playCircle}>
                <Play size={16} color={colors.primary} fill={colors.primary} />
              </View>
            </View>
            <Text style={styles.heroTitle}>
              {featuredActivity?.title || "Hít thở chậm 4-7-8 giải tỏa căng thẳng"}
            </Text>
            <Text style={styles.heroSub}>
              {featuredActivity?.short_description ||
                "Dành 5 phút lắng nghe nhịp thở để dịu lại hệ thần kinh ngay lúc này."}
            </Text>
            <View style={styles.heroMetaRow}>
              <Text style={styles.heroMeta}>
                {featuredActivity?.duration_minutes || 5} phút • Có video hướng dẫn YouTube
              </Text>
              <ArrowRight size={16} color="#FFFFFF" />
            </View>
          </BouncyPressable>
        </FadeSlideView>

        {/* Quick Check-in Card */}
        <FadeSlideView delay={110}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <Text style={[styles.cardTitle, { color: colors.ink }]}>
                Hôm nay tâm trạng bạn thế nào?
              </Text>
              <Text style={[styles.cardHint, { color: colors.inkMuted }]}>
                TB 7 ngày:{" "}
                {overviewQuery.data?.weekly_mood_average != null
                  ? `${overviewQuery.data.weekly_mood_average}/5`
                  : "—"}
              </Text>
            </View>

            <View style={styles.moodRow}>
              {MOOD_CHOICES.map((m) => {
                const active = selectedMood === m.score;
                return (
                  <BouncyPressable
                    key={m.score}
                    onPress={() => setSelectedMood(m.score)}
                    style={[
                      styles.moodPill,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.moodScore,
                        { color: active ? colors.primaryForeground : colors.ink },
                      ]}
                    >
                      {m.short}
                    </Text>
                    <Text
                      style={[
                        styles.moodLabel,
                        { color: active ? colors.primaryForeground : colors.inkMuted },
                      ]}
                      numberOfLines={1}
                    >
                      {m.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            <View style={styles.stressSelectRow}>
              <Text style={[styles.smallLabel, { color: colors.inkMuted }]}>Mức căng thẳng (1–5):</Text>
              <View style={styles.stressDots}>
                {[1, 2, 3, 4, 5].map((lvl) => (
                  <Pressable
                    key={lvl}
                    onPress={() => setSelectedStress(lvl)}
                    style={[
                      styles.stressDot,
                      {
                        backgroundColor:
                          selectedStress === lvl ? colors.warm : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: selectedStress === lvl ? "#FFFFFF" : colors.inkMuted,
                      }}
                    >
                      {lvl}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <TextInput
              value={checkinNote}
              onChangeText={setCheckinNote}
              placeholder="Ghi chú ngắn (VD: áp lực deadline công việc, khó ngủ...)"
              placeholderTextColor={colors.inkMuted}
              style={[
                styles.noteInput,
                {
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  color: colors.ink,
                },
              ]}
            />

            <BouncyPressable
              onPress={() => void handleCheckin()}
              disabled={submittingCheckin}
              style={[styles.saveBtn, { backgroundColor: colors.primarySoft }]}
            >
              {submittingCheckin ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text style={[styles.saveBtnText, { color: colors.primary }]}>
                  Lưu điểm danh hôm nay
                </Text>
              )}
            </BouncyPressable>
          </View>
        </FadeSlideView>

        {/* Dynamic Stress Summary Card (Synced with Companion AI relief!) */}
        <FadeSlideView delay={160}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <Activity size={17} color={colors.primary} />
                <Text style={[styles.cardTitle, { color: colors.ink }]}>
                  Tóm tắt nguồn căng thẳng
                </Text>
              </View>
              <Pressable onPress={() => router.push("/(user)/companion")}>
                <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>
                  Tâm sự AI →
                </Text>
              </Pressable>
            </View>

            <Text style={[styles.summaryText, { color: colors.inkMuted }]}>
              {stressData?.summary_text_vi ||
                "Khi bạn check-in, viết nhật ký hoặc tâm sự cùng AI, hệ thống sẽ tổng hợp các nguồn gây căng thẳng và tự giảm khi bạn chia sẻ đã đỡ hơn."}
            </Text>

            {activeStressors.length > 0 && (
              <View style={{ gap: 10 }}>
                {activeStressors.slice(0, 3).map((item: any) => (
                  <View key={item.topic_key} style={{ gap: 4 }}>
                    <View style={styles.stressorRow}>
                      <Text style={[styles.stressorName, { color: colors.ink }]}>
                        {item.label_vi}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        {item.trend === "decreasing" && (
                          <ArrowDownRight size={14} color={colors.primary} />
                        )}
                        <Text style={[styles.stressorPct, { color: colors.warm }]}>
                          {item.score}%
                        </Text>
                      </View>
                    </View>
                    <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
                      <View
                        style={[
                          styles.barFill,
                          {
                            width: `${Math.max(10, Math.min(100, item.score))}%`,
                            backgroundColor:
                              item.level === "high"
                                ? colors.danger
                                : item.level === "moderate"
                                ? colors.warm
                                : colors.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>
                ))}
              </View>
            )}

            {relievedStressors.length > 0 && (
              <View style={styles.relievedRow}>
                {relievedStressors.map((r: any) => (
                  <View
                    key={r.topic_key}
                    style={[styles.relievedChip, { backgroundColor: colors.primarySoft }]}
                  >
                    <CheckCircle2 size={13} color={colors.primary} />
                    <Text style={[styles.relievedText, { color: colors.primary }]}>
                      Đã lắng dịu: {r.label_vi}
                    </Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        </FadeSlideView>

        {/* Secondary Features Quick Discovery Carousel */}
        <FadeSlideView delay={210} style={{ gap: 10 }}>
          <View style={styles.cardHeader}>
            <Text style={[styles.sectionHeading, { color: colors.ink }]}>
              Tiện ích & Chức năng nhanh
            </Text>
            <Pressable onPress={() => router.push("/(user)/explore")}>
              <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.primary }}>
                Xem tất cả
              </Text>
            </Pressable>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10, paddingRight: 16 }}
          >
            {QUICK_TOOLS.map((tool) => {
              const Icon = tool.icon;
              return (
                <BouncyPressable
                  key={tool.label}
                  onPress={() => router.push(tool.route as any)}
                  style={[
                    styles.toolTile,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.toolIconWrap, { backgroundColor: tool.bg }]}>
                    <Icon size={20} color={tool.tint} />
                  </View>
                  <Text style={[styles.toolLabel, { color: colors.ink }]} numberOfLines={2}>
                    {tool.label}
                  </Text>
                </BouncyPressable>
              );
            })}
          </ScrollView>
        </FadeSlideView>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 112, gap: 16 },
  headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  greetingRow: { flexDirection: "row", alignItems: "center", gap: 6 },
  greetingEyebrow: { fontSize: 13.5, fontWeight: "600" },
  greetingName: { fontSize: 26, fontWeight: "900", letterSpacing: -0.5, marginTop: 1 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  spaceChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  spaceChipText: { fontSize: 11.5, fontWeight: "800" },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badgeDot: {
    position: "absolute",
    top: 4,
    right: 4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 3,
  },
  badgeNum: { color: "#FFFFFF", fontSize: 10, fontWeight: "900" },
  heroCard: {
    borderRadius: 28,
    padding: 20,
    gap: 10,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 8,
  },
  heroTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  heroBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.18)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  heroBadgeText: { color: "#FFFFFF", fontSize: 10.5, fontWeight: "800", letterSpacing: 0.8 },
  playCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  heroTitle: { color: "#FFFFFF", fontSize: 19, fontWeight: "900", lineHeight: 25 },
  heroSub: { color: "rgba(255,255,255,0.88)", fontSize: 13, lineHeight: 19 },
  heroMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  heroMeta: { color: "rgba(255,255,255,0.92)", fontSize: 12, fontWeight: "700" },
  card: { borderRadius: 24, padding: 18, borderWidth: 1, gap: 12 },
  cardHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  cardTitle: { fontSize: 15.5, fontWeight: "800" },
  cardHint: { fontSize: 12, fontWeight: "600" },
  moodRow: { flexDirection: "row", gap: 6 },
  moodPill: {
    flex: 1,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: "center",
    gap: 2,
  },
  moodScore: { fontSize: 15, fontWeight: "900" },
  moodLabel: { fontSize: 10, fontWeight: "700" },
  stressSelectRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  smallLabel: { fontSize: 12, fontWeight: "600" },
  stressDots: { flexDirection: "row", gap: 6 },
  stressDot: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  noteInput: {
    height: 44,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    fontSize: 13,
  },
  saveBtn: {
    height: 44,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  saveBtnText: { fontSize: 13.5, fontWeight: "800" },
  summaryText: { fontSize: 13, lineHeight: 19 },
  stressorRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  stressorName: { fontSize: 13, fontWeight: "700" },
  stressorPct: { fontSize: 12, fontWeight: "800" },
  barTrack: { height: 7, borderRadius: 999, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 999 },
  relievedRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, paddingTop: 2 },
  relievedChip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  relievedText: { fontSize: 11.5, fontWeight: "700" },
  sectionHeading: { fontSize: 16, fontWeight: "800" },
  toolTile: {
    width: 100,
    padding: 12,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    gap: 8,
  },
  toolIconWrap: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  toolLabel: { fontSize: 11.5, fontWeight: "700", textAlign: "center", lineHeight: 15 },
});
