import React, { useCallback, useMemo, useState } from "react";
import {
  ActivityIndicator,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import Svg, { Circle } from "react-native-svg";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Lightbulb,
  PieChart as PieIcon,
  Sparkles,
  TrendingUp,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { AppBackground } from "@/components/AppBackground";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";

type Period = "day" | "week" | "month";

const DONUT_COLORS = ["#2E7D6B", "#3B82F6", "#D97706", "#8B5CF6", "#E11D48", "#64748B"];

export default function MyAnalyticsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const [period, setPeriod] = useState<Period>("week");
  const overviewDays = period === "month" ? 30 : 7;

  const overviewQ = useQuery({
    queryKey: ["mobile", "analytics", "overview", overviewDays],
    queryFn: () => api.get<any>(`/dashboard/overview?days=${overviewDays}`),
    refetchInterval: 30_000,
  });

  const todayCheckinQ = useQuery({
    queryKey: ["mobile", "analytics", "checkin-today"],
    queryFn: () => api.get<any>("/dashboard/checkin/today"),
    refetchInterval: 30_000,
  });

  const stressQ = useQuery({
    queryKey: ["mobile", "analytics", "stress"],
    queryFn: () => api.get<any>("/dashboard/stress-summary"),
  });

  const screeningsQ = useQuery({
    queryKey: ["mobile", "analytics", "screenings"],
    queryFn: async () => {
      const res = await api.get<any>("/questionnaires/user/results");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const wellnessQ = useQuery({
    queryKey: ["mobile", "analytics", "wellness"],
    queryFn: () => api.get<any>("/wellness/plan"),
  });

  const journalsQ = useQuery({
    queryKey: ["mobile", "analytics", "journals"],
    queryFn: async () => {
      const res = await api.get<any>("/journals?limit=50");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  useFocusEffect(
    useCallback(() => {
      void overviewQ.refetch();
      void todayCheckinQ.refetch();
      void stressQ.refetch();
    }, [overviewDays])
  );

  const isLoading =
    overviewQ.isLoading || stressQ.isLoading || screeningsQ.isLoading;

  const isRefetching =
    overviewQ.isRefetching || stressQ.isRefetching || screeningsQ.isRefetching;

  const onRefresh = async () => {
    await Promise.all([
      overviewQ.refetch(),
      todayCheckinQ.refetch(),
      stressQ.refetch(),
      screeningsQ.refetch(),
      wellnessQ.refetch(),
      journalsQ.refetch(),
    ]);
  };

  const compositeSummary = overviewQ.data?.composite_summary || null;

  // Build period-aware dual chart points (Mood 1..5 & Stress 1..5) from realtime multi-source composite API
  const chartData = useMemo(() => {
    const ov = overviewQ.data || {};
    const compositeRaw: any[] = Array.isArray(ov.composite_trends) ? ov.composite_trends : [];
    const fallbackMoods: any[] = Array.isArray(ov.mood_trends) ? ov.mood_trends : [];
    const allMoods = compositeRaw.length > 0 ? compositeRaw : fallbackMoods;
    const todayItems: any[] = todayCheckinQ.data?.checkins_today || todayCheckinQ.data?.items || [];

    if (period === "day") {
      if (todayItems.length > 0) {
        return todayItems.map((it: any, idx: number) => {
          const dt = it.created_at ? new Date(it.created_at) : null;
          const m = Math.max(1, Math.min(5, Number(it.mood_score ?? 3)));
          const s =
            it.stress_level != null
              ? Math.max(1, Math.min(5, Number(it.stress_level)))
              : Math.max(1, Math.min(5, Number((6 - m).toFixed(1))));
          return {
            label: dt
              ? dt.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
              : `Lần ${idx + 1}`,
            mood: m,
            stress: s,
          };
        });
      }
      // Fallback to today's composite point (e.g. user chatted with AI, journaled, or screened today)
      const latestPt = allMoods[allMoods.length - 1];
      if (latestPt && (latestPt.mood != null || latestPt.stress != null)) {
        return [
          {
            label: "Hôm nay",
            mood: Math.max(1, Math.min(5, Number(latestPt.mood ?? 3))),
            stress: Math.max(1, Math.min(5, Number(latestPt.stress ?? 2))),
          },
        ];
      }
      return [];
    }

    if (period === "week") {
      return allMoods
        .slice(-7)
        .filter((m: any) => m.mood != null || m.stress != null)
        .map((m: any, idx: number) => {
          const dayStr = m.date || m.day || m.local_day || "";
          const shortLbl = dayStr ? String(dayStr).slice(5, 10).replace("-", "/") : `N${idx + 1}`;
          return {
            label: shortLbl,
            mood: Math.max(1, Math.min(5, Number(m.mood ?? m.mood_score ?? 3))),
            stress: Math.max(1, Math.min(5, Number(m.stress ?? m.stress_level ?? 2))),
          };
        });
    }

    // Month: group 30-day composite trends into up to 4 weekly buckets
    const nowMs = Date.now();
    const buckets: Array<{ label: string; moods: number[]; stresses: number[] }> = [
      { label: "Tuần 1", moods: [], stresses: [] },
      { label: "Tuần 2", moods: [], stresses: [] },
      { label: "Tuần 3", moods: [], stresses: [] },
      { label: "Tuần 4", moods: [], stresses: [] },
    ];
    allMoods.forEach((m: any) => {
      if (m.mood == null && m.stress == null) return;
      const ts = new Date(m.date || m.day || Date.now()).getTime();
      const daysAgo = Math.floor((nowMs - ts) / 86_400_000);
      if (daysAgo >= 0 && daysAgo < 30) {
        const bIdx = Math.max(0, Math.min(3, 3 - Math.floor(daysAgo / 7)));
        if (m.mood != null) buckets[bIdx].moods.push(Number(m.mood));
        if (m.stress != null) buckets[bIdx].stresses.push(Number(m.stress));
      }
    });
    return buckets
      .filter((b) => b.moods.length > 0 || b.stresses.length > 0)
      .map((b) => ({
        label: b.label,
        mood: b.moods.length > 0 ? Number((b.moods.reduce((a, c) => a + c, 0) / b.moods.length).toFixed(1)) : 3,
        stress: b.stresses.length > 0 ? Number((b.stresses.reduce((a, c) => a + c, 0) / b.stresses.length).toFixed(1)) : 2,
      }));
  }, [period, overviewQ.data, todayCheckinQ.data]);

  const pieDistribution: Array<{ key: string; label_vi: string; percent: number; color: string }> =
    useMemo(() => {
      const ov = overviewQ.data || {};
      const raw: any[] =
        Array.isArray(ov.composite_emotion_distribution) && ov.composite_emotion_distribution.length > 0
          ? ov.composite_emotion_distribution
          : Array.isArray(ov.emotion_distribution)
            ? ov.emotion_distribution
            : [];
      return raw.map((item, idx) => ({
        key: String(item.key || idx),
        label_vi: String(item.label_vi || "Khác"),
        percent: Math.max(0, Number(item.percent || 0)),
        color: DONUT_COLORS[idx % DONUT_COLORS.length],
      }));
    }, [overviewQ.data]);

  const avgMood = useMemo(() => {
    if (period !== "day" && compositeSummary?.avg_mood != null) {
      return Number(compositeSummary.avg_mood);
    }
    if (chartData.length === 0) return null;
    return Number(
      (chartData.reduce((s, p) => s + p.mood, 0) / chartData.length).toFixed(1)
    );
  }, [period, compositeSummary, chartData]);

  const avgStress = useMemo(() => {
    if (period !== "day" && compositeSummary?.avg_stress != null) {
      return Number(compositeSummary.avg_stress);
    }
    if (chartData.length === 0) return null;
    return Number(
      (chartData.reduce((s, p) => s + p.stress, 0) / chartData.length).toFixed(1)
    );
  }, [period, compositeSummary, chartData]);

  const screenings: any[] = screeningsQ.data || [];
  const latestScreening = screenings[0] || null;
  const stressData = stressQ.data || {};
  const activeStressors: any[] = stressData.active_stressors || [];
  const relievedStressors: any[] = stressData.relieved_stressors || [];
  const todayActs: any[] = wellnessQ.data?.today?.activities || [];
  const completedToday = todayActs.filter((a) => a.completed || a.status === "completed").length;

  // Dynamic Vietnamese Summary by selected period (Ngày / Tuần / Tháng)
  const periodSummaryText = useMemo(() => {
    const scopeName =
      period === "day" ? "hôm nay" : period === "week" ? "trong 7 ngày qua" : "trong 30 ngày qua";

    if (chartData.length === 0) {
      return `Chưa có đủ điểm dữ liệu cảm xúc ${scopeName}. Hãy duy trì điểm danh 1–2 lần mỗi ngày và viết vài dòng nhật ký để Mind Trace phân tích chính xác nhịp cảm xúc của bạn.`;
    }

    const moodDesc =
      (avgMood ?? 3) >= 4
        ? "khá tích cực và ổn định"
        : (avgMood ?? 3) >= 3
        ? "ở mức cân bằng trung bình"
        : "có xu hướng trùng xuống, cần được nghỉ ngơi nhẹ nhàng";

    const stressDesc =
      (avgStress ?? 2) >= 3.5
        ? "Mức căng thẳng đang hơi cao"
        : (avgStress ?? 2) >= 2.5
        ? "Mức căng thẳng ở ngưỡng vừa phải"
        : "Mức căng thẳng được kiểm soát tốt";

    const stressorNote =
      activeStressors.length > 0
        ? ` Nguồn áp lực nổi bật gồm: ${activeStressors
            .slice(0, 2)
            .map((s) => s.topic_label)
            .join(", ")}.`
        : "";

    return `Tổng kết ${scopeName}: cảm xúc trung bình đạt ${avgMood}/5 (${moodDesc}). ${stressDesc} (${avgStress}/5).${stressorNote}`;
  }, [period, chartData.length, avgMood, avgStress, activeStressors]);

  // Personalized actionable improvements ("Những thứ bạn có thể cải thiện")
  const improvements = useMemo(() => {
    const list: Array<{
      id: string;
      title: string;
      desc: string;
      cta: string;
      route: string;
      tone: "primary" | "warm" | "cool" | "sun";
    }> = [];

    if (!latestScreening) {
      list.push({
        id: "imp-scr",
        title: "Thực hiện sàng lọc nền (PHQ-4 / DASS-21)",
        desc: "Chỉ mất 1–5 phút để hệ thống hiểu rõ mức độ căng thẳng nền và cá nhân hóa lộ trình bài tập.",
        cta: "Làm bài sàng lọc →",
        route: "/features/screening",
        tone: "cool",
      });
    } else if (
      String(latestScreening.severity_level || latestScreening.severity_band || latestScreening.severity || "")
        .toLowerCase()
        .match(/moderate|severe|high|elevated|vừa|nặng|cao/)
    ) {
      list.push({
        id: "imp-pro",
        title: "Trao đổi định hướng cùng Chuyên gia",
        desc: `Kết quả sàng lọc ${latestScreening.questionnaire_code || ""} gần nhất ở mức cần lưu tâm. Đặt 1 buổi tham vấn giúp bạn có góc nhìn an toàn.`,
        cta: "Xem Chuyên gia →",
        route: "/(user)/experts",
        tone: "warm",
      });
    }

    if ((avgStress ?? 0) >= 3 || activeStressors.length > 0) {
      list.push({
        id: "imp-breath",
        title: "Hạ nhịp căng thẳng bằng 5 phút thở chậm",
        desc:
          activeStressors.length > 0
            ? `Áp lực quanh "${activeStressors[0].topic_label}" đang nổi bật — thử bài Thở chậm 4-4-6 hoặc Tiếp đất 5-4-3-2-1 hôm nay.`
            : "Dành 3–5 phút luyện thở chậm giúp giảm kích thích hệ thần kinh hiệu quả.",
        cta: "Mở Lộ trình bài tập →",
        route: "/(user)/explore?segment=wellness",
        tone: "primary",
      });
    }

    if ((journalsQ.data || []).length < 3) {
      list.push({
        id: "imp-journal",
        title: "Duy trì thói quen viết Nhật ký cảm xúc",
        desc: "Viết ra 3 dòng suy nghĩ trước khi ngủ giúp giải tỏa vòng lặp lo âu và cải thiện chất lượng giấc ngủ.",
        cta: "Viết Nhật ký →",
        route: "/features/journal",
        tone: "sun",
      });
    }

    if (completedToday < todayActs.length && todayActs.length > 0) {
      list.push({
        id: "imp-today",
        title: `Hoàn tất ${todayActs.length - completedToday} bài tập còn lại hôm nay`,
        desc: "Hoàn thành đều các hoạt động nhẹ sẽ giúp lộ trình thích ứng học được thói quen phù hợp nhất với bạn.",
        cta: "Tiếp tục Lộ trình →",
        route: "/(user)/explore?segment=wellness",
        tone: "primary",
      });
    }

    if (list.length === 0) {
      list.push({
        id: "imp-keep",
        title: "Duy trì nhịp sống cân bằng hiện tại",
        desc: "Các chỉ số cảm xúc và lộ trình của bạn đang rất tích cực! Tiếp tục check-in đều và tâm sự AI khi cần chia sẻ.",
        cta: "Tâm sự cùng AI →",
        route: "/(user)/companion",
        tone: "primary",
      });
    }

    return list;
  }, [latestScreening, avgStress, activeStressors, journalsQ.data, completedToday, todayActs.length]);

  return (
    <AppBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <ScreenHeader
          title="Chi tiết Phân tích của tôi"
          subtitle="Tổng hợp cảm xúc • Căng thẳng • Gợi ý cải thiện"
        />

        {/* 3-Period Selector: Ngày | Tuần | Tháng */}
        <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
          {(
            [
              { k: "day", label: "Theo Ngày" },
              { k: "week", label: "Theo Tuần" },
              { k: "month", label: "Theo Tháng" },
            ] as const
          ).map((p) => {
            const active = period === p.k;
            return (
              <BouncyPressable
                key={p.k}
                onPress={() => setPeriod(p.k)}
                style={[styles.segBtn, active && { backgroundColor: colors.card }]}
              >
                <Text
                  style={{
                    fontSize: 13,
                    fontWeight: active ? "800" : "600",
                    color: active ? colors.primary : colors.inkMuted,
                  }}
                >
                  {p.label}
                </Text>
              </BouncyPressable>
            );
          })}
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefetching}
              onRefresh={() => void onRefresh()}
              tintColor={colors.primary}
            />
          }
        >
          {isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
          ) : (
            <>
              {/* Period KPI Row */}
              <FadeSlideView>
                <View style={styles.kpiRow}>
                  <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <TrendingUp size={16} color={colors.primary} />
                    <Text style={[styles.kpiVal, { color: colors.primary }]}>
                      {avgMood != null ? `${avgMood}/5` : "—"}
                    </Text>
                    <Text style={[styles.kpiLbl, { color: colors.inkMuted }]}>Cảm xúc TB</Text>
                  </View>
                  <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <Activity size={16} color={colors.warm} />
                    <Text style={[styles.kpiVal, { color: colors.warm }]}>
                      {avgStress != null ? `${avgStress}/5` : "—"}
                    </Text>
                    <Text style={[styles.kpiLbl, { color: colors.inkMuted }]}>Căng thẳng TB</Text>
                  </View>
                  <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <CheckCircle2 size={16} color={colors.cool} />
                    <Text style={[styles.kpiVal, { color: colors.ink }]}>
                      {screenings.length}
                    </Text>
                    <Text style={[styles.kpiLbl, { color: colors.inkMuted }]}>Bài sàng lọc</Text>
                  </View>
                </View>
              </FadeSlideView>

              {/* Dual Bar Chart: Multi-Source Realtime Composite Mood vs Stress */}
              <FadeSlideView delay={50}>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={{ gap: 6 }}>
                    <View style={styles.rowBetween}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1 }}>
                        <BarChart3 size={17} color={colors.primary} />
                        <Text style={[styles.cardTitle, { color: colors.ink }]} numberOfLines={1}>
                          Biểu đồ Tổng hợp Đa nguồn
                        </Text>
                      </View>
                      {compositeSummary && compositeSummary.sources_count > 0 && (
                        <View
                          style={{
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 999,
                            backgroundColor: compositeSummary.is_estimated
                              ? colors.warmSoft
                              : colors.primarySoft,
                          }}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: "800",
                              color: compositeSummary.is_estimated ? colors.warm : colors.primary,
                            }}
                          >
                            {compositeSummary.sources_count}/5 nguồn
                          </Text>
                        </View>
                      )}
                    </View>
                    {compositeSummary?.estimation_note_vi ? (
                      <Text style={{ fontSize: 11.5, color: colors.inkMuted, lineHeight: 16 }}>
                        {compositeSummary.estimation_note_vi}
                      </Text>
                    ) : null}
                    {Array.isArray(compositeSummary?.active_source_labels) &&
                      compositeSummary.active_source_labels.length > 0 && (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5 }}>
                          {compositeSummary.active_source_labels.map((lbl: string) => (
                            <View
                              key={lbl}
                              style={{
                                paddingHorizontal: 8,
                                paddingVertical: 3,
                                borderRadius: 999,
                                backgroundColor: colors.primarySoft,
                              }}
                            >
                              <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                                {lbl}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}
                  </View>

                  <View style={{ flexDirection: "row", gap: 14 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View style={[styles.legendDot, { backgroundColor: colors.primary }]} />
                      <Text style={{ fontSize: 11.5, color: colors.inkMuted, fontWeight: "700" }}>
                        Cảm xúc (1–5)
                      </Text>
                    </View>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <View style={[styles.legendDot, { backgroundColor: colors.warm }]} />
                      <Text style={{ fontSize: 11.5, color: colors.inkMuted, fontWeight: "700" }}>
                        Căng thẳng (1–5)
                      </Text>
                    </View>
                  </View>

                  {chartData.length === 0 ? (
                    <View style={{ paddingVertical: 24, alignItems: "center" }}>
                      <Text style={{ color: colors.inkMuted, fontSize: 13, textAlign: "center" }}>
                        Chưa có dữ liệu cảm xúc trong khoảng thời gian này. Hãy check-in, trò chuyện AI hoặc viết nhật ký để biểu đồ tự cập nhật realtime.
                      </Text>
                    </View>
                  ) : (
                    <View style={styles.chartWrap}>
                      {chartData.map((pt, idx) => (
                        <View key={`bar-${idx}`} style={styles.chartCol}>
                          <View style={styles.dualBarGroup}>
                            <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
                              <View
                                style={[
                                  styles.barFill,
                                  {
                                    height: `${(pt.mood / 5) * 100}%`,
                                    backgroundColor: colors.primary,
                                  },
                                ]}
                              />
                            </View>
                            <View style={[styles.barTrack, { backgroundColor: colors.surfaceAlt }]}>
                              <View
                                style={[
                                  styles.barFill,
                                  {
                                    height: `${(pt.stress / 5) * 100}%`,
                                    backgroundColor: colors.warm,
                                  },
                                ]}
                              />
                            </View>
                          </View>
                          <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }} numberOfLines={1}>
                            {pt.label}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              </FadeSlideView>

              {/* Realtime Multi-Source Emotion Donut/Pie Chart (Responsive, zero overflow on compact iPhone) */}
              <FadeSlideView delay={75}>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 160 }}>
                      <PieIcon size={17} color={colors.primary} />
                      <Text style={[styles.cardTitle, { color: colors.ink, flexShrink: 1 }]} numberOfLines={2}>
                        Biểu đồ tròn Phân bổ Cảm xúc
                      </Text>
                    </View>
                    {compositeSummary?.wellbeing_index != null && (
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: colors.primarySoft,
                          flexShrink: 0,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "900", color: colors.primary }}>
                          Thư thái {compositeSummary.wellbeing_index}/100
                        </Text>
                      </View>
                    )}
                  </View>

                  {pieDistribution.length === 0 ? (
                    <Text style={{ color: colors.inkMuted, fontSize: 12.5, textAlign: "center", paddingVertical: 14 }}>
                      Chưa có dữ liệu để vẽ phân bổ cảm xúc.
                    </Text>
                  ) : (
                    <View style={{ gap: 14, width: "100%" }}>
                      {/* Centered Donut SVG so it never squeezes or overflows horizontally */}
                      <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 4 }}>
                        <View style={{ width: 136, height: 136, alignItems: "center", justifyContent: "center" }}>
                          <Svg width={136} height={136} viewBox="0 0 136 136">
                            {(() => {
                              const rCircle = 50;
                              const circ = 2 * Math.PI * rCircle;
                              const activeSegs = pieDistribution.filter((s) => s.percent > 0);
                              const totalPct = activeSegs.reduce((acc, s) => acc + s.percent, 0) || 100;
                              let cumulative = 0;
                              return activeSegs.map((seg) => {
                                const normalizedRatio = seg.percent / totalPct;
                                const dash = normalizedRatio * circ;
                                const gap = activeSegs.length > 1 ? Math.min(2, dash * 0.15) : 0;
                                const offset = -cumulative;
                                cumulative += dash;
                                return (
                                  <Circle
                                    key={seg.key}
                                    cx={68}
                                    cy={68}
                                    r={rCircle}
                                    fill="transparent"
                                    stroke={seg.color}
                                    strokeWidth={18}
                                    strokeDasharray={`${Math.max(1, dash - gap)} ${circ}`}
                                    strokeDashoffset={offset}
                                    rotation={-90}
                                    origin="68, 68"
                                  />
                                );
                              });
                            })()}
                          </Svg>
                          <View style={{ position: "absolute", alignItems: "center" }}>
                            <Text style={{ fontSize: 19, fontWeight: "900", color: colors.ink }}>
                              {compositeSummary?.wellbeing_index ?? "—"}
                            </Text>
                            <Text style={{ fontSize: 10, fontWeight: "700", color: colors.inkMuted }}>
                              /100 điểm
                            </Text>
                          </View>
                        </View>
                      </View>

                      {/* Full-width Legend Rows with Mini Progress Bar */}
                      <View style={{ gap: 9, width: "100%" }}>
                        {pieDistribution.map((seg) => (
                          <View key={seg.key} style={{ gap: 4, width: "100%" }}>
                            <View
                              style={{
                                flexDirection: "row",
                                alignItems: "center",
                                justifyContent: "space-between",
                                gap: 8,
                              }}
                            >
                              <View style={{ flexDirection: "row", alignItems: "center", gap: 7, flex: 1, minWidth: 0 }}>
                                <View
                                  style={{
                                    width: 10,
                                    height: 10,
                                    borderRadius: 5,
                                    backgroundColor: seg.color,
                                    flexShrink: 0,
                                  }}
                                />
                                <Text
                                  style={{ fontSize: 12.5, fontWeight: "700", color: colors.ink, flex: 1 }}
                                  numberOfLines={1}
                                >
                                  {seg.label_vi}
                                </Text>
                              </View>
                              <Text style={{ fontSize: 12.5, fontWeight: "900", color: colors.ink, flexShrink: 0 }}>
                                {seg.percent}%
                              </Text>
                            </View>
                            <View
                              style={{
                                height: 6,
                                width: "100%",
                                borderRadius: 999,
                                backgroundColor: colors.surfaceAlt,
                                overflow: "hidden",
                              }}
                            >
                              <View
                                style={{
                                  height: "100%",
                                  width: `${Math.min(100, Math.max(2, seg.percent))}%`,
                                  borderRadius: 999,
                                  backgroundColor: seg.color,
                                }}
                              />
                            </View>
                          </View>
                        ))}
                      </View>
                    </View>
                  )}
                </View>
              </FadeSlideView>

              {/* Period Summary Card */}
              <FadeSlideView delay={95}>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <Sparkles size={17} color={colors.primary} />
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>
                      Bản tóm tắt {period === "day" ? "Hôm nay" : period === "week" ? "Tuần này" : "Tháng này"}
                    </Text>
                  </View>
                  <Text style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 21 }}>
                    {periodSummaryText}
                  </Text>

                  {relievedStressors.length > 0 && (
                    <View style={[styles.reliefPill, { backgroundColor: colors.primarySoft }]}>
                      <ArrowDownRight size={15} color={colors.primary} />
                      <Text style={{ flex: 1, fontSize: 12.5, fontWeight: "700", color: colors.primary }}>
                        Điểm sáng: Bạn đã giảm căng thẳng ở chủ đề{" "}
                        {relievedStressors.map((r: any) => r.topic_label).join(", ")}!
                      </Text>
                    </View>
                  )}
                </View>
              </FadeSlideView>

              {/* Personalized Improvements ("Những thứ bạn có thể cải thiện") */}
              <FadeSlideView delay={140}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 7, marginTop: 2 }}>
                  <Lightbulb size={18} color={colors.sun} />
                  <Text style={{ fontSize: 16, fontWeight: "900", color: colors.ink }}>
                    Những điều bạn có thể cải thiện
                  </Text>
                </View>

                <View style={{ gap: 10, marginTop: 8 }}>
                  {improvements.map((imp) => {
                    const bg =
                      imp.tone === "warm"
                        ? colors.warmSoft
                        : imp.tone === "cool"
                        ? colors.coolSoft
                        : imp.tone === "sun"
                        ? colors.sunSoft
                        : colors.primarySoft;
                    const fg =
                      imp.tone === "warm"
                        ? colors.warm
                        : imp.tone === "cool"
                        ? colors.cool
                        : imp.tone === "sun"
                        ? colors.sun
                        : colors.primary;
                    return (
                      <BouncyPressable
                        key={imp.id}
                        onPress={() => router.push(imp.route as any)}
                        style={[styles.impCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                      >
                        <View style={{ flex: 1, gap: 4 }}>
                          <Text style={{ fontSize: 14.5, fontWeight: "800", color: colors.ink }}>
                            {imp.title}
                          </Text>
                          <Text style={{ fontSize: 13, color: colors.inkMuted, lineHeight: 19 }}>
                            {imp.desc}
                          </Text>
                          <View style={[styles.impCta, { backgroundColor: bg }]}>
                            <Text style={{ fontSize: 12, fontWeight: "800", color: fg }}>
                              {imp.cta}
                            </Text>
                          </View>
                        </View>
                        <ArrowRight size={18} color={fg} />
                      </BouncyPressable>
                    );
                  })}
                </View>
              </FadeSlideView>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  segRow: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginTop: 12,
    marginBottom: 4,
    padding: 4,
    borderRadius: 16,
    gap: 4,
  },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  scroll: { padding: 16, gap: 13, paddingBottom: 40 },
  kpiRow: { flexDirection: "row", gap: 9 },
  kpiCard: {
    flex: 1,
    paddingVertical: 13,
    paddingHorizontal: 8,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    gap: 4,
  },
  kpiVal: { fontSize: 18, fontWeight: "900" },
  kpiLbl: { fontSize: 11, fontWeight: "700" },
  card: { padding: 16, borderRadius: 22, borderWidth: 1, gap: 11, overflow: "hidden" },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: "800" },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  chartWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    height: 120,
    gap: 4,
    paddingTop: 8,
  },
  chartCol: { flex: 1, minWidth: 0, alignItems: "center", gap: 6, height: "100%" },
  dualBarGroup: {
    flex: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 2,
    width: "100%",
    justifyContent: "center",
  },
  barTrack: {
    width: 9,
    height: "100%",
    borderRadius: 999,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  barFill: { width: "100%", borderRadius: 999 },
  reliefPill: { flexDirection: "row", alignItems: "center", gap: 7, padding: 10, borderRadius: 13 },
  impCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    borderRadius: 20,
    borderWidth: 1,
  },
  impCta: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    marginTop: 4,
  },
});
