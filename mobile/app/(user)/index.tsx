import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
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
  Flame,
  HeartHandshake,
  MessageCircle,
  Moon,
  PhoneCall,
  Play,
  Search,
  Sparkles,
  Sun,
  Sunrise,
  Users,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";
import { DynamicWellnessBanner, getDailyAtmosphere } from "@/components/DynamicWellnessBanner";
import { AppBackground } from "@/components/AppBackground";
import { GlobalSearchModal } from "@/components/GlobalSearchModal";
import { useResponsive } from "@/utils/responsive";

const MOOD_CHOICES = [
  { score: 1, label: "Mệt", fullLabel: "Kiệt sức", emoji: "🌧️" },
  { score: 2, label: "Lo âu", fullLabel: "Lo âu", emoji: "🌥️" },
  { score: 3, label: "Ổn", fullLabel: "Bình thường", emoji: "☁️" },
  { score: 4, label: "Bình yên", fullLabel: "Bình yên", emoji: "🌿" },
  { score: 5, label: "Vui vẻ", fullLabel: "Vui vẻ", emoji: "☀️" },
];

function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

function getTimeGreeting(): { text: string; period: "morning" | "afternoon" | "evening" } {
  const hour = new Date().getHours();
  if (hour < 12) return { text: "Chào buổi sáng", period: "morning" };
  if (hour < 18) return { text: "Chào buổi chiều", period: "afternoon" };
  return { text: "Chào buổi tối", period: "evening" };
}

const SCREENING_POPUP_THEMES = [
  {
    badge: "CHECK-IN TÂM LÝ TUẦN NÀY",
    title: "Cùng lắng nghe nhịp tâm trí của bạn",
    desc: "Chỉ mất 1–5 phút để hệ thống hiểu chính xác mức căng thẳng & tự động điều chỉnh bài tập vừa sức nhất cho bạn.",
  },
  {
    badge: "ĐỒNG BỘ LỘ TRÌNH THÍCH ỨNG",
    title: "Cập nhật bức tranh cảm xúc của bạn",
    desc: "Bài sàng lọc chuẩn hóa giúp AI và Lộ trình chăm sóc gợi ý hoạt động phục hồi sát với trạng thái hiện tại nhất.",
  },
  {
    badge: "NHỊP CHĂM SÓC ĐỊNH KỲ",
    title: "Một phút dừng lại kiểm tra năng lượng",
    desc: "Ghi nhận chỉ số định kỳ giúp bạn thấy rõ mình đang tiến bộ thế nào qua từng tuần trên biểu đồ Phân tích.",
  },
];

export default function UserHomeScreen() {
  const { colors } = useTheme();
  const r = useResponsive();
  const { user, setSpace } = useAuth();
  const { showToast, unreadCount, refreshUnread } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const greeting = useMemo(() => getTimeGreeting(), []);
  const atmosphere = useMemo(() => getDailyAtmosphere(), []);
  const firstName = user?.fullName?.trim().split(/\s+/).pop() || "bạn";

  const [selectedMood, setSelectedMood] = useState<number>(4);
  const [selectedStress, setSelectedStress] = useState<number>(2);
  const [checkinNote, setCheckinNote] = useState("");
  const [submittingCheckin, setSubmittingCheckin] = useState(false);

  // Weekly / First-time screening reminder modal state
  const [weeklyModalOpen, setWeeklyModalOpen] = useState(false);
  const [skipOptionsOpen, setSkipOptionsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const popupTheme = useMemo(
    () => SCREENING_POPUP_THEMES[new Date().getDate() % SCREENING_POPUP_THEMES.length],
    []
  );

  const screeningsQuery = useQuery({
    queryKey: ["mobile", "dashboard", "screenings"],
    queryFn: async () => {
      const res = await api.get<any>("/questionnaires/user/results");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const screeningList: any[] = screeningsQuery.data || [];
  const hasNeverScreened = screeningsQuery.isSuccess && screeningList.length === 0;
  const latestScreening = screeningList[0] || null;
  const isScreeningExpired = useMemo(() => {
    if (!latestScreening?.created_at) return false;
    const ageDays = (Date.now() - new Date(latestScreening.created_at).getTime()) / 86_400_000;
    return ageDays >= 7;
  }, [latestScreening?.created_at]);

  // Auto-hide popup IMMEDIATELY once user completes a fresh screening!
  useEffect(() => {
    if (screeningsQuery.isSuccess && !hasNeverScreened && !isScreeningExpired) {
      setWeeklyModalOpen(false);
      setSkipOptionsOpen(false);
    }
  }, [screeningsQuery.isSuccess, hasNeverScreened, isScreeningExpired]);

  useEffect(() => {
    if (!user?.id || !screeningsQuery.isSuccess) return;
    if (!hasNeverScreened && !isScreeningExpired) return;
    const key = `mindtrace_screening_prompt_${user.id}`;
    void AsyncStorage.getItem(key).then((raw) => {
      try {
        const pref = raw ? JSON.parse(raw) : null;
        if (pref?.neverShow) return;
        if (pref?.snoozeUntil && Date.now() < Number(pref.snoozeUntil)) return;
      } catch {
        // ignore
      }
      setWeeklyModalOpen(true);
    });
  }, [user?.id, screeningsQuery.isSuccess, hasNeverScreened, isScreeningExpired]);

  const handleDismissWeekly = async (modeChoice: "snooze" | "never") => {
    if (user?.id) {
      const key = `mindtrace_screening_prompt_${user.id}`;
      const payload =
        modeChoice === "never"
          ? { neverShow: true }
          : { snoozeUntil: Date.now() + 7 * 86_400_000 };
      await AsyncStorage.setItem(key, JSON.stringify(payload));
    }
    setSkipOptionsOpen(false);
    setWeeklyModalOpen(false);
    showToast({
      title:
        modeChoice === "never"
          ? "Đã tắt nhắc nhở đánh giá hàng tuần"
          : "Sẽ nhắc lại bạn sau 7 ngày tới",
      body: "Bạn luôn có thể tự làm bài sàng lọc trong mục Khám phá.",
      variant: "info",
    });
  };

  const overviewQuery = useQuery({
    queryKey: ["mobile", "dashboard", "overview"],
    queryFn: () => api.get<any>("/dashboard/overview?days=7&include_composite=true"),
  });

  const todayCheckinQuery = useQuery({
    queryKey: ["mobile", "dashboard", "checkin-today"],
    queryFn: () => api.get<any>("/dashboard/checkin/today"),
  });

  const stressSummaryQuery = useQuery({
    queryKey: ["mobile", "dashboard", "stress-summary"],
    queryFn: () => api.get<any>("/dashboard/stress-summary"),
  });

  const wellnessQuery = useQuery({
    queryKey: ["mobile", "wellness", "plan"],
    queryFn: () => api.get<any>(`/wellness/plan?local_hour=${new Date().getHours()}`),
  });

  // Silently sync fresh screening, wellness plan & stress summary every time Home regains focus!
  useFocusEffect(
    useCallback(() => {
      void screeningsQuery.refetch();
      void wellnessQuery.refetch();
      void stressSummaryQuery.refetch();
      void overviewQuery.refetch();
      void todayCheckinQuery.refetch();
      void refreshUnread();
    }, [])
  );

  const onRefresh = async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([
        screeningsQuery.refetch(),
        overviewQuery.refetch(),
        todayCheckinQuery.refetch(),
        stressSummaryQuery.refetch(),
        wellnessQuery.refetch(),
        refreshUnread(),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  };

  const todayCheckin = todayCheckinQuery.data;
  const todayCheckinItems: any[] = todayCheckin?.checkins_today || todayCheckin?.items || [];
  const canCheckinNow = todayCheckin ? Boolean(todayCheckin.can_checkin) : true;
  const nextAllowedLabel = useMemo(() => {
    if (!todayCheckin?.next_allowed_at) return null;
    try {
      const dt = new Date(todayCheckin.next_allowed_at);
      return dt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
    } catch {
      return null;
    }
  }, [todayCheckin?.next_allowed_at]);

  const handleCheckin = async () => {
    if (!canCheckinNow || submittingCheckin) return;
    setSubmittingCheckin(true);
    try {
      const moodObj = MOOD_CHOICES.find((m) => m.score === selectedMood) || MOOD_CHOICES[3];
      await api.post(
        "/dashboard/checkin",
        {
          mood_score: selectedMood,
          mood_label: moodObj.fullLabel,
          energy_level: selectedMood,
          stress_level: selectedStress,
          note: checkinNote.trim() || undefined,
        },
        { idempotent: true }
      );
      setCheckinNote("");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast({
        title: "Đã lưu điểm danh cảm xúc!",
        body: `Trạng thái "${moodObj.fullLabel}" đã được cập nhật (tối đa 2 lần/ngày, cách nhau ≥8 giờ).`,
        variant: "success",
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard"] }),
        queryClient.invalidateQueries({ queryKey: ["mobile", "analytics"] }),
        todayCheckinQuery.refetch(),
        overviewQuery.refetch(),
      ]);
    } catch (err: any) {
      await todayCheckinQuery.refetch();
      showToast({
        title: "Chưa thể lưu điểm danh tiếp",
        body: err?.message || "Mỗi ngày tối đa 2 lần điểm danh, mỗi lần cách nhau ít nhất 8 giờ.",
        variant: "warning",
      });
    } finally {
      setSubmittingCheckin(false);
    }
  };

  const overview = overviewQuery.data;
  const stressData = stressSummaryQuery.data;
  const activeStressors: any[] = stressData?.active_stressors || [];
  const relievedStressors: any[] = stressData?.relieved_stressors || [];
  const todayActivities: any[] =
    wellnessQuery.data?.daily_plan?.activities || wellnessQuery.data?.today?.activities || [];
  const remainingActivities = todayActivities.filter(
    (a) => !a.completed && a.status !== "completed"
  );
  const allDoneToday = todayActivities.length > 0 && remainingActivities.length === 0;
  const featuredActivity = remainingActivities[0] || todayActivities[0];
  const featuredYtId = extractYoutubeId(
    featuredActivity?.youtube_url || featuredActivity?.video_url
  );

  // 7-day trend bars
  const moodSeries: Array<{ label: string; score: number }> = useMemo(() => {
    const raw: any[] =
      overview?.mood_trend ||
      overview?.daily_moods ||
      overview?.recent_checkins ||
      [];
    if (raw.length === 0) return [];
    return raw.slice(-7).map((item: any, idx: number) => {
      const val = Number(item.mood_score ?? item.label ?? item.avg_mood ?? 3);
      const dayStr = item.day || item.local_day || item.date || "";
      const shortDay = dayStr ? dayStr.slice(-2) : `N${idx + 1}`;
      return { label: shortDay, score: Math.max(1, Math.min(5, val)) };
    });
  }, [overview]);

  const avgMood7d = overview?.mood_avg_7d ?? overview?.avg_mood_7d;
  const streakDays = overview?.streak_days ?? overview?.checkin_streak ?? moodSeries.length;
  const completedToday = todayActivities.filter((a) => a.completed || a.status === "completed").length;

  const FEATURE_HUB_CARDS = [
    {
      title: "Cộng đồng Chia sẻ",
      desc: "Lướt bài viết, đồng cảm & kết nối cộng đồng",
      icon: Users,
      bg: colors.primarySoft,
      tint: colors.primary,
      route: "/(user)/explore?segment=community",
    },
    {
      title: "Lộ trình Bài tập",
      desc: "26+ bài thở, thư giãn kèm video hướng dẫn",
      icon: Play,
      bg: colors.sunSoft,
      tint: colors.sun,
      route: "/(user)/explore?segment=wellness",
    },
    {
      title: "Nhật ký Riêng tư",
      desc: "Ghi chép cảm xúc mã hóa, chỉ mình bạn đọc",
      icon: BookOpen,
      bg: colors.warmSoft,
      tint: colors.warm,
      route: "/features/journal",
    },
    {
      title: "Sàng lọc Tâm lý",
      desc: "PHQ-4, DASS-21 đầy đủ, PHQ-9 & GAD-7",
      icon: ClipboardList,
      bg: colors.coolSoft,
      tint: colors.cool,
      route: "/features/screening",
    },
    {
      title: "Phân tích Sâu AI",
      desc: "Hỏi sâu từng bước & tự tạo lịch luyện tập",
      icon: Brain,
      bg: colors.warmSoft,
      tint: colors.warm,
      route: "/features/ai-analysis",
    },
    {
      title: "Chuyên gia Tâm lý",
      desc: "Đặt lịch tham vấn 1-1 & xem đánh giá sao",
      icon: HeartHandshake,
      bg: colors.primarySoft,
      tint: colors.primary,
      route: "/(user)/experts",
    },
  ];

  const EXTRA_TOOLS = [
    { label: "Nhắn tin", icon: MessageCircle, bg: colors.coolSoft, tint: colors.cool, route: "/(user)/messages" },
    { label: "Tarot", icon: Sparkles, bg: colors.warmSoft, tint: colors.warm, route: "/features/tarot" },
    { label: "Thần số", icon: Sun, bg: colors.sunSoft, tint: colors.sun, route: "/features/numerology" },
    { label: "Khẩn cấp", icon: PhoneCall, bg: colors.dangerSoft, tint: colors.danger, route: "/features/support" },
    { label: "Gói VIP", icon: Crown, bg: colors.primarySoft, tint: colors.primary, route: "/features/vip" },
  ];

  return (
    <AppBackground>
    <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            onRefresh={() => void onRefresh()}
            tintColor={colors.primary}
          />
        }
      >
        {/* Top Greeting Header */}
        <FadeSlideView style={styles.headerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <View style={styles.greetingRow}>
              {greeting.period === "morning" ? (
                <Sunrise size={15} color={colors.sun} />
              ) : greeting.period === "afternoon" ? (
                <Sun size={15} color={colors.warm} />
              ) : (
                <Moon size={15} color={colors.cool} />
              )}
              <Text style={[styles.greetingSmall, { color: colors.inkMuted }]}>
                {greeting.text}
              </Text>
            </View>
            <Text style={[styles.greetingName, { color: colors.ink }]} numberOfLines={2}>
              {firstName} ơi, hôm nay sao rồi?
            </Text>
          </View>

          <View style={styles.headerActions}>
            {user?.isProfessional && (
              <BouncyPressable
                onPress={() => {
                  setSpace("expert");
                  router.replace("/(pro)");
                }}
                style={[styles.modeChip, { backgroundColor: colors.primarySoft }]}
              >
                <Text style={[styles.modeChipText, { color: colors.primary }]}>Chuyên gia</Text>
              </BouncyPressable>
            )}
            <BouncyPressable
              onPress={() => router.push("/features/notifications")}
              style={[
                styles.bellBtn,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Bell size={19} color={colors.ink} />
              {unreadCount > 0 && (
                <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                  <Text style={styles.badgeText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
                </View>
              )}
            </BouncyPressable>
          </View>
        </FadeSlideView>

        {/* Global Search Trigger Bar */}
        <FadeSlideView delay={15}>
          <BouncyPressable
            onPress={() => setSearchOpen(true)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 10,
              paddingHorizontal: 14,
              height: 46,
              borderRadius: 23,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.border,
              marginBottom: 14,
            }}
          >
            <Search size={17} color={colors.primary} />
            <Text style={{ flex: 1, fontSize: r.fs(13), color: colors.inkMuted, fontWeight: "600" }} numberOfLines={1}>
              Tìm chuyên gia, bài tập, nhật ký, kiến thức...
            </Text>
          </BouncyPressable>
        </FadeSlideView>

        {/* KPI Overview Strip (matching Web Overview) */}
        <FadeSlideView delay={30}>
          <View style={styles.kpiStrip}>
            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Flame size={16} color={colors.warm} />
              <Text style={[styles.kpiValue, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>
                {streakDays || 0} ngày
              </Text>
              <Text style={[styles.kpiLabel, { color: colors.inkMuted }]} numberOfLines={1} adjustsFontSizeToFit>
                Chuỗi chăm sóc
              </Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <Sun size={16} color={colors.sun} />
              <Text style={[styles.kpiValue, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>
                {avgMood7d != null ? `${Number(avgMood7d).toFixed(1)}/5` : "—"}
              </Text>
              <Text style={[styles.kpiLabel, { color: colors.inkMuted }]} numberOfLines={1} adjustsFontSizeToFit>
                Cảm xúc 7N
              </Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <CheckCircle2 size={16} color={colors.primary} />
              <Text style={[styles.kpiValue, { color: colors.ink }]} numberOfLines={1} adjustsFontSizeToFit>
                {completedToday}/{todayActivities.length || 0}
              </Text>
              <Text style={[styles.kpiLabel, { color: colors.inkMuted }]} numberOfLines={1} adjustsFontSizeToFit>
                Bài hôm nay
              </Text>
            </View>
          </View>
        </FadeSlideView>

        {/* First-Time Psychological Screening Prompt Card (when user has never screened yet) */}
        {hasNeverScreened && (
          <FadeSlideView delay={45}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.coolSoft, borderColor: colors.cool },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <ClipboardList size={18} color={colors.cool} />
                <Text style={{ fontSize: 15, fontWeight: "900", color: colors.ink, flex: 1 }}>
                  Đánh giá tâm lý ban đầu (1 phút)
                </Text>
              </View>
              <Text style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 19 }}>
                Làm nhanh bài sàng lọc PHQ-4 hoặc DASS-21 giúp hệ thống hiểu tổng quan mức căng thẳng của bạn và tự động cá nhân hóa lộ trình bài tập chính xác nhất.
              </Text>
              <BouncyPressable
                onPress={() => router.push("/features/screening")}
                style={[styles.checkinBtn, { backgroundColor: colors.cool }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 }}>
                  Bắt đầu đánh giá ngay →
                </Text>
              </BouncyPressable>
            </View>
          </FadeSlideView>
        )}

        {/* Hero Today's Wellness Session — dynamically advances to next exercise or celebrates 100%! */}
        <FadeSlideView delay={60}>
          {allDoneToday ? (
            <DynamicWellnessBanner>
              <View style={styles.heroTopRow}>
                <View style={styles.heroPill}>
                  <CheckCircle2 size={13} color="#FFFFFF" />
                  <Text style={styles.heroPillText} numberOfLines={1}>
                    HOÀN THÀNH {completedToday}/{todayActivities.length} BÀI HÔM NAY
                  </Text>
                </View>
                <View style={styles.playCircle}>
                  <Sparkles size={16} color={colors.primary} />
                </View>
              </View>

              <Text style={styles.heroTitle}>
                Tuyệt vời {firstName}! Bạn đã hoàn thành trọn vẹn lộ trình hôm nay
              </Text>
              <Text style={styles.heroDesc}>
                Mỗi phút chăm sóc bản thân đều giúp hệ thần kinh phục hồi sâu hơn. Bạn có thể chọn thêm bài tập mới hoặc xem biểu đồ tiến độ của mình.
              </Text>

              <View style={{ flexDirection: "row", gap: 8, marginTop: 4 }}>
                <BouncyPressable
                  onPress={() => router.push("/(user)/explore?segment=wellness&sub=all" as any)}
                  style={{
                    flex: 1,
                    backgroundColor: "#FFFFFF",
                    paddingVertical: 10,
                    paddingHorizontal: 12,
                    borderRadius: 14,
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{ color: colors.primary, fontWeight: "900", fontSize: r.fs(12.5) }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    + Chọn thêm bài tập
                  </Text>
                </BouncyPressable>
                <BouncyPressable
                  onPress={() => router.push("/features/my-analytics" as any)}
                  style={{
                    flex: 1,
                    backgroundColor: "rgba(255,255,255,0.22)",
                    paddingVertical: 10,
                    paddingHorizontal: 10,
                    borderRadius: 14,
                    alignItems: "center",
                  }}
                >
                  <Text
                    style={{ color: "#FFFFFF", fontWeight: "800", fontSize: r.fs(12.5) }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.82}
                  >
                    Xem Phân tích →
                  </Text>
                </BouncyPressable>
              </View>
            </DynamicWellnessBanner>
          ) : (
            <View style={{ gap: 8 }}>
              <BouncyPressable
                onPress={() =>
                  router.push(
                    (featuredActivity?.id
                      ? `/(user)/explore?segment=wellness&exerciseId=${encodeURIComponent(featuredActivity.id)}`
                      : "/(user)/explore?segment=wellness") as any
                  )
                }
              >
                <DynamicWellnessBanner>
                  <View style={styles.heroTopRow}>
                    <View style={styles.heroPill}>
                      <Sparkles size={12} color="#FFFFFF" />
                      <Text style={styles.heroPillText} numberOfLines={1}>
                        {completedToday > 0
                          ? `ĐÃ XONG ${completedToday}/${todayActivities.length} • TIẾP THEO`
                          : `LỘ TRÌNH HÔM NAY • ${atmosphere.dayTag.toUpperCase()}`}
                      </Text>
                    </View>
                    <View style={styles.playCircle}>
                      <Play size={16} color={colors.primary} fill={colors.primary} />
                    </View>
                  </View>

                  <View style={styles.heroMainRow}>
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <Text style={styles.heroPeriodSub}>{atmosphere.periodLabel}</Text>
                      <Text style={styles.heroTitle} numberOfLines={2}>
                        {featuredActivity?.title || "Thở chậm 4-4-6 để dịu nhịp tim"}
                      </Text>
                      <Text style={styles.heroDesc} numberOfLines={2}>
                        {featuredActivity?.short_description ||
                          featuredActivity?.description ||
                          "Dành 3 phút nhẹ nhàng giúp hệ thần kinh thả lỏng và cân bằng năng lượng."}
                      </Text>
                    </View>
                    {featuredYtId ? (
                      <Image
                        source={{ uri: `https://img.youtube.com/vi/${featuredYtId}/hqdefault.jpg` }}
                        style={styles.heroThumb}
                      />
                    ) : null}
                  </View>

                  <View style={styles.heroFooter}>
                    <Text style={styles.heroMeta} numberOfLines={1}>
                      {featuredActivity?.duration_minutes || 5} phút • Còn {remainingActivities.length} bài tập hôm nay
                    </Text>
                    <ArrowRight size={16} color="#FFFFFF" />
                  </View>
                </DynamicWellnessBanner>
              </BouncyPressable>

              {/* Remaining Today's Activities Quick Chips */}
              {remainingActivities.length > 1 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={{ gap: 8 }}
                >
                  {remainingActivities.slice(1).map((rem: any, idx: number) => (
                    <BouncyPressable
                      key={rem.id || idx}
                      onPress={() =>
                        router.push(
                          `/(user)/explore?segment=wellness&exerciseId=${encodeURIComponent(rem.id)}` as any
                        )
                      }
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 12,
                        paddingVertical: 8,
                        borderRadius: 14,
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.border,
                        maxWidth: 230,
                      }}
                    >
                      <Play size={12} color={colors.primary} />
                      <Text
                        style={{ fontSize: 12, fontWeight: "700", color: colors.ink, flexShrink: 1 }}
                        numberOfLines={1}
                      >
                        Tiếp: {rem.title} ({rem.duration_minutes || 5}p)
                      </Text>
                    </BouncyPressable>
                  ))}
                </ScrollView>
              )}
            </View>
          )}
        </FadeSlideView>

        {/* Quick Mood & Stress Check-in Card (100% overflow-free!) */}
        <FadeSlideView delay={95}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeaderRow}>
              <Text style={[styles.cardTitle, { color: colors.ink, flex: 1 }]}>
                Hôm nay tâm trạng bạn thế nào?
              </Text>
              {avgMood7d != null && (
                <View style={[styles.miniPill, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                    TB {Number(avgMood7d).toFixed(1)}/5
                  </Text>
                </View>
              )}
            </View>

            {/* 5 Evenly Distributed Mood Pills */}
            <View style={styles.moodRow}>
              {MOOD_CHOICES.map((m) => {
                const active = selectedMood === m.score;
                return (
                  <BouncyPressable
                    key={m.score}
                    onPress={() => setSelectedMood(m.score)}
                    style={[
                      styles.moodBtn,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : "transparent",
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 16 }}>{m.emoji}</Text>
                    <Text
                      style={{
                        fontSize: 10.5,
                        fontWeight: "700",
                        marginTop: 3,
                        textAlign: "center",
                        color: active ? "#FFFFFF" : colors.inkMuted,
                      }}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.72}
                    >
                      {m.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            {/* Stress level stacked cleanly so 1-5 never overflows */}
            <View style={{ gap: 6 }}>
              <View style={styles.cardHeaderRow}>
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.inkMuted }}>
                  Mức độ căng thẳng hiện tại
                </Text>
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.warm }}>
                  {selectedStress}/5
                </Text>
              </View>
              <View style={styles.stressRow}>
                {[1, 2, 3, 4, 5].map((lv) => {
                  const active = selectedStress === lv;
                  return (
                    <BouncyPressable
                      key={lv}
                      onPress={() => setSelectedStress(lv)}
                      style={[
                        styles.stressPill,
                        {
                          backgroundColor: active ? colors.warm : colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 13,
                          fontWeight: "800",
                          color: active ? "#FFFFFF" : colors.ink,
                        }}
                      >
                        {lv}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </View>
            </View>

            <TextInput
              value={checkinNote}
              onChangeText={setCheckinNote}
              placeholder="Ghi chú ngắn (VD: áp lực deadline công việc...)"
              placeholderTextColor={colors.inkMuted}
              style={[
                styles.noteInput,
                { backgroundColor: colors.surfaceAlt, color: colors.ink },
              ]}
            />

            <BouncyPressable
              disabled={submittingCheckin || !canCheckinNow}
              onPress={() => void handleCheckin()}
              style={[
                styles.checkinBtn,
                {
                  backgroundColor: canCheckinNow ? colors.primary : colors.surfaceAlt,
                  borderWidth: canCheckinNow ? 0 : 1,
                  borderColor: colors.border,
                },
              ]}
            >
              {submittingCheckin ? (
                <ActivityIndicator size="small" color="#FFFFFF" />
              ) : (
                <Text
                  style={{
                    color: canCheckinNow ? "#FFFFFF" : colors.inkMuted,
                    fontWeight: "800",
                    fontSize: 13.5,
                    textAlign: "center",
                  }}
                >
                  {canCheckinNow
                    ? `Lưu điểm danh cảm xúc (${todayCheckinItems.length}/2 hôm nay)`
                    : todayCheckinItems.length >= 2
                    ? "Đã hoàn tất 2/2 lượt điểm danh hôm nay"
                    : `Đã lưu (1/2) • Lượt tiếp từ ${nextAllowedLabel || "sau 8 giờ"}`}
                </Text>
              )}
            </BouncyPressable>
            {!canCheckinNow && (
              <Text style={{ fontSize: 11.5, color: colors.inkMuted, textAlign: "center", lineHeight: 16 }}>
                {todayCheckinItems.length >= 2
                  ? "Giới hạn tối đa 2 lần điểm danh/ngày (Sáng & Tối). Hẹn gặp lại bạn ngày mai nhé!"
                  : `Giới hạn 2 lần/ngày (cách nhau tối thiểu 8 giờ). Bạn có thể lưu tiếp lúc ${nextAllowedLabel || "buổi sau"}.`}
              </Text>
            )}
          </View>
        </FadeSlideView>

        {/* 7-day Mood Chart (if data exists) */}
        {moodSeries.length > 0 && (
          <FadeSlideView delay={125}>
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={styles.cardHeaderRow}>
                <Text style={[styles.cardTitle, { color: colors.ink, flex: 1 }]}>
                  Nhịp cảm xúc 7 ngày gần nhất
                </Text>
                <Pressable onPress={() => router.push("/features/my-analytics" as any)} hitSlop={8}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                    Phân tích chi tiết →
                  </Text>
                </Pressable>
              </View>
              <View style={styles.chartRow}>
                {moodSeries.map((pt, i) => (
                  <View key={i} style={styles.chartCol}>
                    <View style={[styles.chartTrack, { backgroundColor: colors.surfaceAlt }]}>
                      <View
                        style={[
                          styles.chartBar,
                          {
                            height: `${(pt.score / 5) * 100}%`,
                            backgroundColor: pt.score >= 4 ? colors.primary : pt.score === 3 ? colors.sun : colors.warm,
                          },
                        ]}
                      />
                    </View>
                    <Text style={{ fontSize: 10.5, color: colors.inkMuted, fontWeight: "700" }}>
                      {pt.label}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
          </FadeSlideView>
        )}

        {/* Dynamic Stress Summary Card (Overflow-free!) */}
        <FadeSlideView delay={150}>
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.cardHeaderRow}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, flex: 1 }}>
                <Activity size={17} color={colors.primary} />
                <Text style={[styles.cardTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                  Tóm tắt nguồn căng thẳng
                </Text>
              </View>
              <Pressable onPress={() => router.push("/(user)/companion")} hitSlop={8}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                  Tâm sự AI →
                </Text>
              </Pressable>
            </View>

            {stressData?.summary_text_vi || stressData?.summary_vi ? (
              <Text style={[styles.summaryText, { color: colors.inkMuted }]}>
                {stressData.summary_text_vi || stressData.summary_vi}
              </Text>
            ) : (
              <Text style={[styles.summaryText, { color: colors.inkMuted }]}>
                Hệ thống tự tổng hợp chủ đề áp lực từ điểm danh, nhật ký & trò chuyện AI — và tự giảm mức căng thẳng khi bạn chia sẻ đã nhẹ lòng hơn.
              </Text>
            )}

            {activeStressors.length > 0 && (
              <View style={{ gap: 11, marginTop: 4 }}>
                {activeStressors.slice(0, 4).map((st: any) => {
                  const scoreNum = Number(st.score ?? st.intensity_score ?? 0);
                  const levelVi =
                    st.severity_label_vi ||
                    (st.level === "high"
                      ? "Cao"
                      : st.level === "moderate"
                      ? "Trung bình"
                      : "Nhẹ");
                  const trendLabel =
                    st.trend === "decreasing"
                      ? " ↓ Giảm"
                      : st.trend === "increasing"
                      ? " ↑ Tăng"
                      : "";
                  const labelText = st.label_vi || st.topic_label || st.topic_key;
                  return (
                    <View key={st.topic_key} style={{ gap: 5 }}>
                      <View style={styles.cardHeaderRow}>
                        <Text
                          style={{ fontSize: 13, fontWeight: "800", color: colors.ink, flex: 1 }}
                          numberOfLines={1}
                        >
                          {labelText}
                        </Text>
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "800",
                            color:
                              scoreNum >= 65
                                ? colors.danger
                                : st.trend === "decreasing"
                                ? colors.primary
                                : colors.warm,
                          }}
                        >
                          {scoreNum}% • {levelVi}
                          {trendLabel}
                        </Text>
                      </View>
                      <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
                        <View
                          style={[
                            styles.barFill,
                            {
                              width: `${Math.min(100, Math.max(8, scoreNum))}%`,
                              backgroundColor:
                                scoreNum >= 65
                                  ? colors.danger
                                  : scoreNum >= 35
                                  ? colors.warm
                                  : colors.sun,
                            },
                          ]}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            )}

            {relievedStressors.length > 0 && (
              <View style={[styles.reliefBox, { backgroundColor: colors.primarySoft }]}>
                <ArrowDownRight size={15} color={colors.primary} />
                <Text style={{ flex: 1, fontSize: 12.5, color: colors.primary, fontWeight: "700" }}>
                  Đã giảm căng thẳng:{" "}
                  {relievedStressors.map((r: any) => r.label_vi || r.topic_label || r.topic_key).join(", ")}
                </Text>
              </View>
            )}
          </View>
        </FadeSlideView>

        {/* Rich Feature Navigation Grid (Cộng đồng, Bài tập, Nhật ký, Sàng lọc, AI Phân tích, Chuyên gia) */}
        <FadeSlideView delay={185}>
          <View style={styles.cardHeaderRow}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>
              Khám phá tính năng chăm sóc
            </Text>
            <Pressable onPress={() => router.push("/(user)/explore")}>
              <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                Tất cả →
              </Text>
            </Pressable>
          </View>

          <View style={styles.hubGrid}>
            {FEATURE_HUB_CARDS.map((item) => {
              const Icon = item.icon;
              return (
                <BouncyPressable
                  key={item.title}
                  onPress={() => router.push(item.route as any)}
                  style={[
                    styles.hubCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.hubIcon, { backgroundColor: item.bg }]}>
                    <Icon size={20} color={item.tint} />
                  </View>
                  <Text style={[styles.hubTitle, { color: colors.ink }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.hubDesc, { color: colors.inkMuted }]} numberOfLines={2}>
                    {item.desc}
                  </Text>
                </BouncyPressable>
              );
            })}
          </View>
        </FadeSlideView>

        {/* Extra Utilities Horizontal Strip */}
        <FadeSlideView delay={220}>
          <Text style={[styles.sectionTitle, { color: colors.ink, marginBottom: 10 }]}>
            Tiện ích mở rộng
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
            {EXTRA_TOOLS.map((t) => {
              const Icon = t.icon;
              return (
                <BouncyPressable
                  key={t.label}
                  onPress={() => router.push(t.route as any)}
                  style={[
                    styles.miniToolCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.miniToolIcon, { backgroundColor: t.bg }]}>
                    <Icon size={18} color={t.tint} />
                  </View>
                  <Text
                    style={{ fontSize: 11.5, fontWeight: "700", color: colors.ink, textAlign: "center" }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                    minimumFontScale={0.8}
                  >
                    {t.label}
                  </Text>
                </BouncyPressable>
              );
            })}
          </ScrollView>
        </FadeSlideView>
      </ScrollView>

      {/* Rich & Diverse Weekly / First-Time Screening Popup Modal */}
      <Modal
        visible={weeklyModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setWeeklyModalOpen(false)}
      >
        <View style={[styles.modalOverlay, { padding: r.isCompact ? 14 : 22 }]}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.card,
                borderColor: colors.border,
                padding: r.isCompact ? 16 : 22,
                maxHeight: Math.round(r.height * 0.84),
              },
            ]}
          >
            <ScrollView
              style={{ width: "100%" }}
              contentContainerStyle={{ alignItems: "center", gap: r.isShort ? 8 : 10 }}
              showsVerticalScrollIndicator={false}
            >
            <View style={[styles.modalBadge, { backgroundColor: colors.primarySoft }]}>
              <ClipboardList size={22} color={colors.primary} />
            </View>
            <Text style={{ fontSize: r.fs(11), fontWeight: "800", color: colors.primary, letterSpacing: 0.6 }}>
              {hasNeverScreened ? "KHỞI ĐẦU CÁ NHÂN HÓA" : popupTheme.badge}
            </Text>
            <Text style={{ fontSize: r.fs(17.5), fontWeight: "900", color: colors.ink, textAlign: "center" }}>
              {hasNeverScreened ? "Đánh giá nhanh để hiểu tâm trí bạn" : popupTheme.title}
            </Text>
            <Text style={{ fontSize: r.fs(13), color: colors.inkMuted, textAlign: "center", lineHeight: 19 }}>
              {popupTheme.desc}
            </Text>

            {!skipOptionsOpen ? (
              <View style={{ gap: 8, width: "100%", marginTop: 4 }}>
                {(
                  [
                    {
                      kind: "phq4",
                      tag: "NHANH NHẤT • 1 PHÚT",
                      title: "Sàng lọc nhanh PHQ-4 (4 câu)",
                      bg: colors.primary,
                      text: "#FFFFFF",
                      sub: "rgba(255,255,255,0.85)",
                    },
                    {
                      kind: "dass-stress",
                      tag: "CĂNG THẲNG • 2 PHÚT",
                      title: "Thang đo Stress DASS-21 (7 câu)",
                      bg: colors.primarySoft,
                      text: colors.primary,
                      sub: colors.inkMuted,
                    },
                    {
                      kind: "dass21",
                      tag: "TOÀN DIỆN • 5 PHÚT",
                      title: "DASS-21 Đầy đủ (21 câu • 3 chỉ số)",
                      bg: colors.surfaceAlt,
                      text: colors.ink,
                      sub: colors.inkMuted,
                    },
                  ] as const
                ).map((opt) => (
                  <BouncyPressable
                    key={opt.kind}
                    onPress={() => {
                      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
                      setWeeklyModalOpen(false);
                      router.push(`/features/screening?autoStart=${opt.kind}` as any);
                    }}
                    style={{
                      backgroundColor: opt.bg,
                      paddingHorizontal: 14,
                      paddingVertical: 11,
                      borderRadius: 15,
                    }}
                  >
                    <Text style={{ fontSize: 10, fontWeight: "800", color: opt.sub }}>
                      {opt.tag}
                    </Text>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: opt.text, marginTop: 1 }}>
                      {opt.title} →
                    </Text>
                  </BouncyPressable>
                ))}

                <Pressable
                  onPress={() => setSkipOptionsOpen(true)}
                  style={{ paddingVertical: 8, alignItems: "center" }}
                >
                  <Text style={{ color: colors.inkMuted, fontWeight: "700", fontSize: 13 }}>
                    Để lúc khác / Bỏ qua
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={{ gap: 9, width: "100%", marginTop: 6 }}>
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.ink, textAlign: "center" }}>
                  Bạn muốn bỏ qua trong bao lâu?
                </Text>
                <BouncyPressable
                  onPress={() => void handleDismissWeekly("snooze")}
                  style={[styles.checkinBtn, { backgroundColor: colors.primarySoft }]}
                >
                  <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 13 }}>
                    Nhắc lại vào kỳ hạn tuần sau (7 ngày)
                  </Text>
                </BouncyPressable>
                <BouncyPressable
                  onPress={() => void handleDismissWeekly("never")}
                  style={[styles.checkinBtn, { backgroundColor: colors.dangerSoft }]}
                >
                  <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 13 }}>
                    Không hiển thị nhắc nhở này nữa
                  </Text>
                </BouncyPressable>
                <Pressable onPress={() => setSkipOptionsOpen(false)} style={{ paddingVertical: 6 }}>
                  <Text style={{ color: colors.inkMuted, textAlign: "center", fontWeight: "700", fontSize: 12.5 }}>
                    ← Quay lại
                  </Text>
                </Pressable>
              </View>
            )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      <GlobalSearchModal visible={searchOpen} onClose={() => setSearchOpen(false)} />
    </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 136, gap: 14 },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  greetingRow: { flexDirection: "row", alignItems: "center", gap: 5 },
  greetingSmall: { fontSize: 12, fontWeight: "700" },
  greetingName: { fontSize: 18, fontWeight: "900", letterSpacing: -0.3, lineHeight: 24, marginTop: 2 },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  modeChip: { paddingHorizontal: 11, paddingVertical: 8, borderRadius: 999 },
  modeChipText: { fontSize: 12, fontWeight: "800" },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  badge: {
    position: "absolute",
    top: -3,
    right: -3,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  badgeText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  kpiStrip: { flexDirection: "row", gap: 8 },
  kpiCard: {
    flex: 1,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    gap: 3,
  },
  kpiValue: { fontSize: 15.5, fontWeight: "900", marginTop: 2 },
  kpiLabel: { fontSize: 10.5, fontWeight: "600", textAlign: "center" },
  heroCard: { borderRadius: 24, padding: 18, gap: 12 },
  heroTopRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  heroPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    flexShrink: 1,
    backgroundColor: "rgba(255,255,255,0.2)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  heroPillText: { color: "#FFFFFF", fontSize: 10.5, fontWeight: "800", letterSpacing: 0.5, flexShrink: 1 },
  playCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: "#FFFFFF",
    alignItems: "center",
    justifyContent: "center",
  },
  heroMainRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  heroPeriodSub: {
    color: "rgba(255,255,255,0.78)",
    fontSize: 11.5,
    fontWeight: "700",
    marginBottom: 2,
  },
  heroThumb: { width: 88, height: 64, borderRadius: 14 },
  heroTitle: { color: "#FFFFFF", fontSize: 17.5, fontWeight: "900", lineHeight: 23 },
  heroDesc: { color: "rgba(255,255,255,0.88)", fontSize: 12.5, lineHeight: 18, marginTop: 4 },
  heroFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 4,
  },
  heroMeta: { color: "rgba(255,255,255,0.92)", fontSize: 12, fontWeight: "700", flex: 1 },
  card: { borderRadius: 22, padding: 16, borderWidth: 1, gap: 12 },
  cardHeaderRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  cardTitle: { fontSize: 15.5, fontWeight: "800" },
  miniPill: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  moodRow: { flexDirection: "row", gap: 6 },
  moodBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 10,
    paddingHorizontal: 2,
    borderRadius: 15,
    borderWidth: 1.5,
  },
  stressRow: { flexDirection: "row", gap: 8 },
  stressPill: {
    flex: 1,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  noteInput: {
    borderRadius: 14,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 13.5,
  },
  checkinBtn: { minHeight: 46, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  chartRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 92,
    gap: 8,
    paddingTop: 6,
  },
  chartCol: { flex: 1, alignItems: "center", gap: 6, height: "100%" },
  chartTrack: {
    flex: 1,
    width: "100%",
    maxWidth: 26,
    borderRadius: 999,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  chartBar: { width: "100%", borderRadius: 999 },
  summaryText: { fontSize: 13.5, lineHeight: 20 },
  barTrack: { height: 8, borderRadius: 999, overflow: "hidden" },
  barFill: { height: "100%", borderRadius: 999 },
  reliefBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    padding: 10,
    borderRadius: 14,
  },
  sectionTitle: { fontSize: 16, fontWeight: "900" },
  hubGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 10,
    marginTop: 10,
  },
  hubCard: {
    width: "48.5%",
    borderRadius: 20,
    borderWidth: 1,
    padding: 14,
    gap: 6,
  },
  hubIcon: {
    width: 40,
    height: 40,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
  hubTitle: { fontSize: 14, fontWeight: "800" },
  hubDesc: { fontSize: 12, lineHeight: 17 },
  miniToolCard: {
    width: 88,
    borderRadius: 18,
    borderWidth: 1,
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  miniToolIcon: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "center",
    paddingHorizontal: 22,
  },
  modalCard: {
    borderRadius: 26,
    borderWidth: 1,
    padding: 22,
    alignItems: "center",
    gap: 10,
  },
  modalBadge: {
    width: 54,
    height: 54,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 2,
  },
});
