import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  Briefcase,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  Languages,
  MapPin,
  Share2,
  ShieldCheck,
  Star,
  Video,
} from "lucide-react-native";
import { api, resolveMediaUrl } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  BouncyPressable,
  FadeSlideView,
  FormattedArticleText,
} from "../../src/components/MotionPrimitives";
import { useResponsive } from "../../src/utils/responsive";

type SlotItem = {
  id: string;
  starts_at: string;
  ends_at: string;
  duration_minutes?: number;
  status: string;
  session_type?: string;
  price_vnd?: number;
};

type ReviewItem = {
  id: string;
  rating: number;
  comment?: string;
  author_display: string;
  created_at: string;
};

export default function ExpertDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { fs, isCompact } = useResponsive();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [selectedSlotIds, setSelectedSlotIds] = useState<string[]>([]);
  const [slotFilter, setSlotFilter] = useState<"online" | "online_free" | "online_paid" | "offline">("online");
  const [slotCountPreset, setSlotCountPreset] = useState<1 | 2 | 3 | 0>(2);
  const [format, setFormat] = useState<"online" | "offline">("online");
  const [reason, setReason] = useState("");

  const myProQ = useQuery({
    queryKey: ["pro-my-profile-self-check"],
    enabled: Boolean(user?.isProfessional),
    queryFn: async () => {
      try {
        return await api.get<any>("/professionals/me/profile");
      } catch {
        return null;
      }
    },
  });

  const detailQ = useQuery({
    queryKey: ["expert-detail", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<any>(`/experts/${id}`);
      return res;
    },
  });

  const reviewsQ = useQuery({
    queryKey: ["expert-reviews", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<any>(`/experts/${id}/reviews?limit=20`);
      return res;
    },
  });

  const billingQ = useQuery({
    queryKey: ["mobile", "billing", "status"],
    queryFn: async () => {
      try {
        return await api.get<any>("/appointments/billing/status");
      } catch {
        return null;
      }
    },
  });

  const bookMut = useMutation({
    mutationFn: async () => {
      // Sort slot_ids chronologically so backend consecutive 30-min validation always passes cleanly
      const sortedIds = [...selectedSlotIds].sort((a, b) => {
        const sa = openSlots.find((s) => s.id === a);
        const sb = openSlots.find((s) => s.id === b);
        return (
          new Date(sa?.starts_at || 0).getTime() - new Date(sb?.starts_at || 0).getTime()
        );
      });
      const firstSlot = openSlots.find((s) => s.id === sortedIds[0]);
      const resolvedFormat: "online" | "offline" =
        firstSlot?.session_type === "OFFLINE_PAID"
          ? "offline"
          : firstSlot?.session_type === "CHAT_FREE" || firstSlot?.session_type === "CALL_PAID"
            ? "online"
            : format;
      return api.post("/appointments", {
        slot_ids: sortedIds,
        format: resolvedFormat,
        reason_topic: reason.trim() || undefined,
      });
    },
    onSuccess: (created: any) => {
      qc.invalidateQueries({ queryKey: ["my-appointments"] });
      qc.invalidateQueries({ queryKey: ["expert-detail", id] });
      setSelectedSlotIds([]);
      setReason("");
      if (created?.payment_status === "PENDING_PAYMENT" && created?.id) {
        showToast({
          title: "Đã giữ chỗ 10 phút!",
          body: "Tiếp tục thanh toán vào Ví tạm giữ Escrow để xác nhận lịch.",
          tone: "success",
        });
        router.push(`/features/checkout?appointmentId=${created.id}` as any);
      } else if (created?.session_type === "CHAT_FREE" && created?.id) {
        showToast({
          title: "Đặt lịch thành công!",
          body: "Phòng nhắn tin miễn phí đã sẵn sàng — bạn có thể bắt đầu trao đổi ngay.",
          tone: "success",
        });
        router.push(`/consultation/${created.id}` as any);
      } else {
        showToast({
          title: "Đặt lịch thành công!",
          body: "Chuyên gia sẽ xác nhận lịch hẹn của bạn sớm nhất.",
          tone: "success",
        });
        router.push("/(user)/experts");
      }
    },
    onError: (e: any) => {
      if (e?.status === 402 || e?.code === "OVERDUE_OVERTIME") {
        Alert.alert(
          "Cần thanh toán công nợ quá giờ",
          e?.message || "Tài khoản đang có khoản phí quá giờ chưa thanh toán.",
          [
            { text: "Đóng", style: "cancel" },
            {
              text: "Thanh toán ngay",
              onPress: () => router.push("/features/checkout?mode=debt" as any),
            },
          ]
        );
      } else {
        Alert.alert("Không thể đặt lịch", e?.message || "Vui lòng chọn khung giờ liên tiếp cùng loại.");
      }
    },
  });

  const expert = detailQ.data;
  const isSelfExpert = Boolean(
    user?.isProfessional && myProQ.data?.id && expert?.id && myProQ.data.id === expert.id
  );
  const openSlots: SlotItem[] = useMemo(
    () =>
      (expert?.open_slots || expert?.slots || [])
        .filter((s: SlotItem) => s.status === "open")
        .sort(
          (a: SlotItem, b: SlotItem) =>
            new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
        ),
    [expert]
  );

  const onlineFreeSlots = useMemo(
    () => openSlots.filter((s) => s.session_type === "CHAT_FREE"),
    [openSlots]
  );

  const onlinePaidSlots = useMemo(
    () => openSlots.filter((s) => s.session_type === "CALL_PAID"),
    [openSlots]
  );

  const offlineSlots = useMemo(
    () => openSlots.filter((s) => s.session_type !== "CHAT_FREE" && s.session_type !== "CALL_PAID"),
    [openSlots]
  );

  const groupSlotList = (list: SlotItem[]) => {
    const map: { dayKey: string; label: string; items: SlotItem[] }[] = [];
    const byKey: Record<string, { dayKey: string; label: string; items: SlotItem[] }> = {};
    const days = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
    for (const sl of list.slice(0, 64)) {
      const d = new Date(sl.starts_at);
      const dayKey = `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
      if (!byKey[dayKey]) {
        const label = `${days[d.getDay()]}, ${String(d.getDate()).padStart(2, "0")}/${String(
          d.getMonth() + 1
        ).padStart(2, "0")}`;
        byKey[dayKey] = { dayKey, label, items: [] };
        map.push(byKey[dayKey]);
      }
      byKey[dayKey].items.push(sl);
    }
    return map;
  };

  const groupedOnlineSlots = useMemo(() => {
    if (slotFilter === "offline") return [];
    if (slotFilter === "online_free") return groupSlotList(onlineFreeSlots);
    if (slotFilter === "online_paid") return groupSlotList(onlinePaidSlots);
    const combined = [...onlineFreeSlots, ...onlinePaidSlots].sort(
      (a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime()
    );
    return groupSlotList(combined);
  }, [slotFilter, onlineFreeSlots, onlinePaidSlots]);

  const groupedOfflineSlots = useMemo(() => {
    if (slotFilter !== "offline") return [];
    return groupSlotList(offlineSlots);
  }, [slotFilter, offlineSlots]);

  const ratingAvg = expert?.rating ?? expert?.rating_avg ?? reviewsQ.data?.average_rating ?? 0;
  const reviewCount = expert?.reviews_count ?? expert?.review_count ?? reviewsQ.data?.reviews_count ?? 0;
  const breakdown: Record<string, number> =
    reviewsQ.data?.rating_breakdown || expert?.rating_breakdown || {};
  const reviews: ReviewItem[] = reviewsQ.data?.items || [];

  const isConsecutiveChain = (ids: string[]): boolean => {
    if (ids.length <= 1) return true;
    const list = ids
      .map((sid) => openSlots.find((s) => s.id === sid))
      .filter((s): s is SlotItem => Boolean(s))
      .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
    for (let i = 0; i < list.length - 1; i += 1) {
      const stepMin = Number(list[i].duration_minutes || 30);
      const diffMs =
        new Date(list[i + 1].starts_at).getTime() - new Date(list[i].starts_at).getTime();
      if (diffMs !== stepMin * 60 * 1000) return false;
    }
    return true;
  };

  const getMobileSlotKind = (slot: SlotItem): "online_free" | "online_paid" | "offline" => {
    const st = (slot.session_type || "").toUpperCase();
    if (st === "CHAT_FREE") return "online_free";
    if (st === "CALL_PAID") return "online_paid";
    return "offline";
  };

  const toggleSlot = (slot: SlotItem) => {
    const slotKind = getMobileSlotKind(slot);
    setFormat(slotKind === "offline" ? "offline" : "online");

    // Quick preset mode (1, 2, or 3 consecutive 30-min slots of the SAME type in 1 tap!)
    if (slotCountPreset > 0) {
      const chain: SlotItem[] = [slot];
      let cursorMs = new Date(slot.starts_at).getTime();
      let cursorStepMin = Number(slot.duration_minutes || 30);
      for (let i = 1; i < slotCountPreset; i += 1) {
        const nextMs = cursorMs + cursorStepMin * 60 * 1000;
        const nextSlot = openSlots.find(
          (s) =>
            new Date(s.starts_at).getTime() === nextMs &&
            getMobileSlotKind(s) === slotKind
        );
        if (!nextSlot) break;
        chain.push(nextSlot);
        cursorMs = nextMs;
        cursorStepMin = Number(nextSlot.duration_minutes || 30);
      }
      const chainDurationMin = chain.reduce((acc, s) => acc + Number(s.duration_minutes || 30), 0);
      if (chain.length < slotCountPreset) {
        showToast({
          title: `Không đủ ${slotCountPreset} khung cùng loại liên tiếp`,
          body: `Đã tự chọn ${chain.length} khung ${
            slotKind === "online_free"
              ? "Online 0đ"
              : slotKind === "online_paid"
                ? "Online có phí"
                : "Offline trực tiếp"
          } khả dụng (${chainDurationMin} phút).`,
          tone: "warning",
        });
      }
      setSelectedSlotIds(chain.map((s) => s.id));
      return;
    }

    // Free multi-select mode (validates consecutive chain & same slot type)
    setSelectedSlotIds((prev) => {
      if (prev.includes(slot.id)) {
        const remaining = prev.filter((x) => x !== slot.id);
        return isConsecutiveChain(remaining) ? remaining : [];
      }
      if (prev.length > 0) {
        const firstSlot = openSlots.find((s) => s.id === prev[0]);
        if (firstSlot && getMobileSlotKind(firstSlot) !== slotKind) {
          showToast({
            title: "Không thể chọn chung khác loại khung giờ",
            body: "Vui lòng đặt riêng từng loại: Online 0đ, Online có phí và Offline trực tiếp.",
            tone: "warning",
          });
          return prev;
        }
      }
      const candidate = [...prev, slot.id];
      if (candidate.length > 8) {
        showToast({ title: "Tối đa 8 khung giờ (4 giờ) mỗi lần đặt", tone: "warning" });
        return prev;
      }
      if (isConsecutiveChain(candidate)) {
        return candidate;
      }
      // If user tapped a non-adjacent slot, cleanly start a fresh selection at that slot
      showToast({
        title: "Chuyển sang khung giờ mới",
        body: "Các khung đặt cùng lúc phải liên tiếp nhau mỗi 30 phút.",
        tone: "info",
      });
      return [slot.id];
    });
  };

  const fmtHourMin = (iso: string) => {
    const d = new Date(iso);
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  const selectedMeta = useMemo(() => {
    if (selectedSlotIds.length === 0) return null;
    const picked = selectedSlotIds
      .map((sid) => openSlots.find((s) => s.id === sid))
      .filter((s): s is SlotItem => Boolean(s))
      .sort((a, b) => new Date(a.starts_at).getTime() - new Date(b.starts_at).getTime());
    if (picked.length === 0) return null;
    const isFree = picked.every((s) => s.session_type === "CHAT_FREE");
    const totalDurationMin = picked.reduce((acc, s) => acc + Number(s.duration_minutes || 30), 0);
    const lastDurMin = Number(picked[picked.length - 1].duration_minutes || 30);
    const startD = new Date(picked[0].starts_at);
    const endD = new Date(new Date(picked[picked.length - 1].starts_at).getTime() + lastDurMin * 60 * 1000);
    const dayStr = `${String(startD.getDate()).padStart(2, "0")}/${String(
      startD.getMonth() + 1
    ).padStart(2, "0")}`;
    const startStr = `${String(startD.getHours()).padStart(2, "0")}:${String(
      startD.getMinutes()
    ).padStart(2, "0")}`;
    const endStr = `${String(endD.getHours()).padStart(2, "0")}:${String(
      endD.getMinutes()
    ).padStart(2, "0")}`;
    const hourlyVnd = Number(expert?.hourly_rate_vnd || 0);
    const totalVnd = isFree
      ? 0
      : picked.reduce(
          (sum, s) =>
            sum +
            (s.price_vnd && s.price_vnd > 0
              ? s.price_vnd
              : Math.round((hourlyVnd * Number(s.duration_minutes || 30)) / 60)),
          0
        );
    const feeText = isFree
      ? " • Miễn phí (0đ)"
      : totalVnd > 0
        ? ` • ${totalVnd.toLocaleString("vi-VN")}đ`
        : " • Có phí";
    return {
      isFree,
      totalVnd,
      rangeText: `${dayStr} • ${startStr} – ${endStr} (${totalDurationMin} phút)${feeText}`,
    };
  }, [selectedSlotIds, openSlots, expert]);

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Hồ sơ Chuyên gia"
        subtitle={expert?.display_name || "Thông tin & Đặt lịch"}
        right={
          expert ? (
            <BouncyPressable
              onPress={() => {
                void Share.share({
                  message: `Chuyên gia ${expert.display_name || expert.title} trên Mind Trace AI — ${expert.specialization_text || "Tham vấn tâm lý"}`,
                }).catch(() => {});
              }}
              style={{
                width: 38,
                height: 38,
                borderRadius: 19,
                alignItems: "center",
                justifyContent: "center",
                backgroundColor: colors.primarySoft,
              }}
            >
              <Share2 size={17} color={colors.primary} />
            </BouncyPressable>
          ) : undefined
        }
      />

      {detailQ.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={colors.primary} />
        </View>
      ) : !expert ? (
        <View style={styles.center}>
          <Text style={{ color: colors.textMuted }}>Không tìm thấy hồ sơ chuyên gia.</Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Hero LinkedIn-style Header Card */}
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.heroCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[styles.coverBand, { backgroundColor: colors.primarySoft }]} />
              <View style={styles.heroBody}>
                <View style={styles.avatarRow}>
                  {resolveMediaUrl(expert.avatar_url) ? (
                    <Image
                      source={{ uri: resolveMediaUrl(expert.avatar_url)! }}
                      style={[styles.avatar, { borderColor: colors.surface }]}
                    />
                  ) : (
                    <View
                      style={[
                        styles.avatar,
                        {
                          backgroundColor: colors.primary,
                          borderColor: colors.surface,
                          alignItems: "center",
                          justifyContent: "center",
                        },
                      ]}
                    >
                      <Text style={styles.avatarInitial}>
                        {(expert.display_name || expert.title || "C")[0].toUpperCase()}
                      </Text>
                    </View>
                  )}
                  <View
                    style={[
                      styles.verifiedBadge,
                      { backgroundColor: colors.primarySoft },
                    ]}
                  >
                    <ShieldCheck size={14} color={colors.primary} />
                    <Text style={[styles.verifiedText, { color: colors.primary }]}>
                      Đã xác minh
                    </Text>
                  </View>
                </View>

                <Text style={[styles.name, { color: colors.text }]}>
                  {expert.display_name || expert.title}
                </Text>
                {expert.title && expert.display_name !== expert.title ? (
                  <Text style={[styles.roleTitle, { color: colors.textSecondary }]}>
                    {expert.title}
                  </Text>
                ) : null}

                <View style={styles.statsRow}>
                  <View style={[styles.statPill, { backgroundColor: colors.surfaceAlt }]}>
                    <Star size={14} color={colors.warning} fill={colors.warning} />
                    <Text style={[styles.statText, { color: colors.text }]}>
                      {reviewCount > 0 ? `${Number(ratingAvg).toFixed(1)} (${reviewCount})` : "Mới"}
                    </Text>
                  </View>
                  {expert.experience_years ? (
                    <View style={[styles.statPill, { backgroundColor: colors.surfaceAlt }]}>
                      <Clock size={14} color={colors.primary} />
                      <Text style={[styles.statText, { color: colors.text }]}>
                        {expert.experience_years} năm KN
                      </Text>
                    </View>
                  ) : null}
                  {expert.hourly_rate ? (
                    <View style={[styles.statPill, { backgroundColor: colors.accentSoft }]}>
                      <Text style={[styles.statText, { color: colors.accent }]}>
                        {expert.hourly_rate}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {Array.isArray(expert.specializations) && expert.specializations.length > 0 ? (
                  <View style={styles.tagRow}>
                    {expert.specializations.map((sp: string) => (
                      <View
                        key={sp}
                        style={[
                          styles.tag,
                          { backgroundColor: colors.primarySoft },
                        ]}
                      >
                        <Text style={[styles.tagText, { color: colors.primary }]}>{sp}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          </FadeSlideView>

          {/* Credentials */}
          <FadeSlideView delay={60}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Text style={[styles.sectionTitle, { color: colors.text }]}>
                Thông tin chuyên môn
              </Text>
              {expert.education ? (
                <View style={styles.infoRow}>
                  <GraduationCap size={16} color={colors.primary} />
                  <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                    {expert.education}
                  </Text>
                </View>
              ) : null}
              {expert.workplace ? (
                <View style={styles.infoRow}>
                  <MapPin size={16} color={colors.primary} />
                  <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                    {expert.workplace}
                  </Text>
                </View>
              ) : null}
              {expert.approach ? (
                <View style={styles.infoRow}>
                  <Briefcase size={16} color={colors.primary} />
                  <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                    Phương pháp: {expert.approach}
                  </Text>
                </View>
              ) : null}
              {expert.languages ? (
                <View style={styles.infoRow}>
                  <Languages size={16} color={colors.primary} />
                  <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                    Ngôn ngữ: {expert.languages}
                  </Text>
                </View>
              ) : null}
              {expert.license_number ? (
                <View style={styles.infoRow}>
                  <Award size={16} color={colors.primary} />
                  <Text style={[styles.infoText, { color: colors.textSecondary }]}>
                    Chứng chỉ: {expert.license_number}
                    {expert.issuing_authority ? ` • ${expert.issuing_authority}` : ""}
                  </Text>
                </View>
              ) : null}

              {expert.introduction || expert.bio ? (
                <View style={{ marginTop: 12 }}>
                  <FormattedArticleText content={expert.introduction || expert.bio} />
                </View>
              ) : null}
            </View>
          </FadeSlideView>

          {/* Booking Slots Section */}
          <FadeSlideView delay={120}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={styles.rowBetween}>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Calendar size={18} color={colors.primary} />
                  <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0 }]}>
                    Đặt lịch tham vấn (30 phút/slot)
                  </Text>
                </View>
              </View>
              <Text style={[styles.hint, { color: colors.textMuted }]}>
                Chọn thời lượng mong muốn (tự gom 2–3 khung liên tiếp) hoặc chuyển “Tùy chọn” để chọn nhiều khung liên tiếp tới 4 giờ.
              </Text>

              {/* Quick Duration Presets (1 slot = 30p, 2 slots = 60p, 3 slots = 90p, Free) */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                {(
                  [
                    { n: 1, label: "30 phút (1 khung)" },
                    { n: 2, label: "60 phút (2 khung)" },
                    { n: 3, label: "90 phút (3 khung)" },
                    { n: 0, label: "Tự chọn nhiều khung" },
                  ] as const
                ).map((p) => {
                  const active = slotCountPreset === p.n;
                  return (
                    <BouncyPressable
                      key={`dur-${p.n}`}
                      onPress={() => {
                        setSlotCountPreset(p.n);
                        setSelectedSlotIds([]);
                      }}
                      style={{
                        paddingHorizontal: 11,
                        paddingVertical: 7,
                        borderRadius: 999,
                        borderWidth: 1,
                        backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: "800",
                          color: active ? colors.primary : colors.textSecondary,
                        }}
                      >
                        {p.label}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </View>

              {/* Online / Offline toggle */}
              <View style={styles.formatRow}>
                {(["online", "offline"] as const).map((f) => {
                  const active = format === f;
                  const isOffline = f === "offline";
                  return (
                    <BouncyPressable
                      key={f}
                      onPress={() => {
                        setFormat(f);
                        setSlotFilter(f === "offline" ? "offline" : "online");
                        setSelectedSlotIds([]);
                      }}
                      style={[
                        styles.formatPill,
                        {
                          flexDirection: "row",
                          justifyContent: "center",
                          paddingHorizontal: 8,
                          gap: 5,
                          backgroundColor: active
                            ? isOffline
                              ? colors.warm
                              : colors.cool
                            : colors.surfaceAlt,
                          borderColor: active
                            ? isOffline
                              ? colors.warm
                              : colors.cool
                            : colors.border,
                        },
                      ]}
                    >
                      {isOffline ? (
                        <MapPin size={14} color={active ? "#FFFFFF" : colors.warm} />
                      ) : (
                        <Video size={14} color={active ? "#FFFFFF" : colors.cool} />
                      )}
                      <Text
                        numberOfLines={1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.78}
                        style={{
                          fontWeight: "800",
                          fontSize: fs(12),
                          flexShrink: 1,
                          color: active ? "#FFFFFF" : colors.textSecondary,
                        }}
                      >
                        {isOffline ? "Trực tiếp (Offline)" : "Trực tuyến (Online)"}
                      </Text>
                    </BouncyPressable>
                  );
                })}
              </View>
              <Text style={{ fontSize: fs(11.5), color: colors.textMuted, marginTop: -6, marginBottom: 10 }}>
                {format === "offline"
                  ? "Gặp mặt trực tiếp tại phòng khám / địa điểm chuyên gia xác nhận."
                  : "Tham vấn trực tuyến qua phòng nhắn tin 1-1 / liên kết video trên Mind Trace."}
              </Text>

              {/* Free vs Paid & Online vs Offline Notice Box */}
              <View
                style={{
                  padding: isCompact ? 11 : 13,
                  borderRadius: 15,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceAlt,
                  gap: 6,
                  marginBottom: 12,
                }}
              >
                <Text style={{ fontSize: fs(12.5), fontWeight: "900", color: colors.text }}>
                  Phân loại khung giờ Online & Offline
                </Text>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: colors.primary,
                      marginTop: 5,
                    }}
                  />
                  <Text style={{ flex: 1, fontSize: fs(11.5), color: colors.textSecondary, lineHeight: 17 }}>
                    <Text style={{ fontWeight: "800", color: colors.primary }}>
                      Online • Miễn phí 0đ ({onlineFreeSlots.length}):
                    </Text>{" "}
                    Hỗ trợ nhắn tin — xác nhận ngay lập tức, không thu phí.
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: colors.cool,
                      marginTop: 5,
                    }}
                  />
                  <Text style={{ flex: 1, fontSize: fs(11.5), color: colors.textSecondary, lineHeight: 17 }}>
                    <Text style={{ fontWeight: "800", color: colors.cool }}>
                      Online • Gọi điện có phí ({onlinePaidSlots.length}):
                    </Text>{" "}
                    Tham vấn trực tuyến — thanh toán tạm giữ Escrow an toàn.
                  </Text>
                </View>
                <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 7 }}>
                  <View
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: 4,
                      backgroundColor: colors.warm,
                      marginTop: 5,
                    }}
                  />
                  <Text style={{ flex: 1, fontSize: fs(11.5), color: colors.textSecondary, lineHeight: 17 }}>
                    <Text style={{ fontWeight: "800", color: colors.warm }}>
                      Offline • Trực tiếp có phí ({offlineSlots.length}):
                    </Text>{" "}
                    Gặp mặt trực tiếp tại phòng khám — thanh toán tạm giữ Escrow.
                  </Text>
                </View>
              </View>

              {/* Sub-Filter Pills when in Online mode */}
              {openSlots.length > 0 && format === "online" && (
                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 12 }}>
                  {(
                    [
                      { k: "online", label: `Tất cả Online (${onlineFreeSlots.length + onlinePaidSlots.length})` },
                      { k: "online_free", label: `Online 0đ (${onlineFreeSlots.length})` },
                      { k: "online_paid", label: `Online Phí (${onlinePaidSlots.length})` },
                    ] as const
                  ).map((tab) => {
                    const active = slotFilter === tab.k;
                    const tintBg = tab.k === "online_free" ? colors.primarySoft : colors.coolSoft;
                    const tintFg = tab.k === "online_free" ? colors.primary : colors.cool;
                    return (
                      <BouncyPressable
                        key={tab.k}
                        onPress={() => {
                          setSlotFilter(tab.k);
                          setFormat("online");
                        }}
                        style={{
                          paddingHorizontal: isCompact ? 8 : 10,
                          paddingVertical: 6.5,
                          borderRadius: 999,
                          borderWidth: 1,
                          backgroundColor: active ? tintBg : colors.surfaceAlt,
                          borderColor: active ? tintFg : colors.border,
                          maxWidth: "100%",
                        }}
                      >
                        <Text
                          numberOfLines={1}
                          adjustsFontSizeToFit
                          minimumFontScale={0.8}
                          style={{
                            fontSize: fs(11),
                            fontWeight: "800",
                            color: active ? tintFg : colors.textSecondary,
                          }}
                        >
                          {tab.label}
                        </Text>
                      </BouncyPressable>
                    );
                  })}
                </View>
              )}

              {groupedOnlineSlots.length === 0 && groupedOfflineSlots.length === 0 ? (
                <Text style={{ color: colors.textMuted, marginTop: 10, fontSize: fs(13) }}>
                  {openSlots.length === 0
                    ? "Hiện chưa có khung giờ trống trong 14 ngày tới."
                    : "Không có khung giờ nào thuộc nhóm lọc này."}
                </Text>
              ) : (
                <View style={{ gap: 14 }}>
                  {groupedOnlineSlots.length > 0 && (
                    <View
                      style={{
                        padding: isCompact ? 10 : 12,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: colors.cool,
                        backgroundColor: colors.surfaceAlt,
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <Video size={14} color={colors.cool} />
                        <Text style={{ fontSize: fs(12.5), fontWeight: "900", color: colors.cool }}>
                          Khung giờ Trực tuyến (Online)
                        </Text>
                      </View>
                      {groupedOnlineSlots.slice(0, 6).map((grp) => (
                        <View key={`on-${grp.dayKey}`} style={{ gap: 6 }}>
                          <Text style={{ fontSize: fs(12), fontWeight: "800", color: colors.textSecondary }}>
                            {grp.label}
                          </Text>
                          <View style={styles.slotsGrid}>
                            {grp.items.map((slot) => {
                              const picked = selectedSlotIds.includes(slot.id);
                              const isFree = slot.session_type === "CHAT_FREE";
                              const halfHourPrice =
                                slot.price_vnd && slot.price_vnd > 0
                                  ? slot.price_vnd
                                  : Math.floor(Number(expert?.hourly_rate_vnd || 0) / 2);
                              const accent = isFree ? colors.primary : colors.cool;
                              const accentSoft = isFree ? colors.primarySoft : colors.coolSoft;
                              return (
                                <BouncyPressable
                                  key={slot.id}
                                  onPress={() => toggleSlot(slot)}
                                  style={[
                                    styles.slotChip,
                                    {
                                      backgroundColor: picked ? accent : accentSoft,
                                      borderColor: accent,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontSize: fs(12.5),
                                      fontWeight: "900",
                                      color: picked ? "#FFFFFF" : accent,
                                    }}
                                  >
                                    {fmtHourMin(slot.starts_at)}
                                  </Text>
                                  <Text
                                    style={{
                                      fontSize: fs(10),
                                      fontWeight: "800",
                                      color: picked ? "rgba(255,255,255,0.92)" : accent,
                                    }}
                                  >
                                    {isFree
                                      ? "Online • 0đ"
                                      : halfHourPrice > 0
                                        ? `Online • ${Math.round(halfHourPrice / 1000)}k`
                                        : "Online • Phí"}
                                  </Text>
                                </BouncyPressable>
                              );
                            })}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}

                  {groupedOfflineSlots.length > 0 && (
                    <View
                      style={{
                        padding: isCompact ? 10 : 12,
                        borderRadius: 16,
                        borderWidth: 1,
                        borderColor: colors.warm,
                        backgroundColor: colors.surfaceAlt,
                        gap: 10,
                      }}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <MapPin size={14} color={colors.warm} />
                        <Text style={{ fontSize: fs(12.5), fontWeight: "900", color: colors.warm }}>
                          Khung giờ Trực tiếp (Offline • Có phí)
                        </Text>
                      </View>
                      {groupedOfflineSlots.slice(0, 6).map((grp) => (
                        <View key={`off-${grp.dayKey}`} style={{ gap: 6 }}>
                          <Text style={{ fontSize: fs(12), fontWeight: "800", color: colors.textSecondary }}>
                            {grp.label}
                          </Text>
                          <View style={styles.slotsGrid}>
                            {grp.items.map((slot) => {
                              const picked = selectedSlotIds.includes(slot.id);
                              const halfHourPrice =
                                slot.price_vnd && slot.price_vnd > 0
                                  ? slot.price_vnd
                                  : Math.floor(Number(expert?.hourly_rate_vnd || 0) / 2);
                              return (
                                <BouncyPressable
                                  key={slot.id}
                                  onPress={() => toggleSlot(slot)}
                                  style={[
                                    styles.slotChip,
                                    {
                                      backgroundColor: picked ? colors.warm : colors.warmSoft,
                                      borderColor: colors.warm,
                                    },
                                  ]}
                                >
                                  <Text
                                    style={{
                                      fontSize: fs(12.5),
                                      fontWeight: "900",
                                      color: picked ? "#FFFFFF" : colors.warm,
                                    }}
                                  >
                                    {fmtHourMin(slot.starts_at)}
                                  </Text>
                                  <Text
                                    style={{
                                      fontSize: fs(10),
                                      fontWeight: "800",
                                      color: picked ? "rgba(255,255,255,0.92)" : colors.warm,
                                    }}
                                  >
                                    {halfHourPrice > 0
                                      ? `Offline • ${Math.round(halfHourPrice / 1000)}k`
                                      : "Offline • Phí"}
                                  </Text>
                                </BouncyPressable>
                              );
                            })}
                          </View>
                        </View>
                      ))}
                    </View>
                  )}
                </View>
              )}

              {selectedMeta ? (
                <View
                  style={{
                    marginTop: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 10,
                    borderRadius: 14,
                    borderWidth: 1,
                    borderColor: selectedMeta.isFree ? colors.primary : colors.warm,
                    backgroundColor: selectedMeta.isFree ? colors.primarySoft : colors.warmSoft,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 8,
                        paddingVertical: 3,
                        borderRadius: 999,
                        backgroundColor:
                          format === "offline" ? colors.warmSoft : colors.coolSoft,
                      }}
                    >
                      {format === "offline" ? (
                        <MapPin size={11} color={colors.warm} />
                      ) : (
                        <Video size={11} color={colors.cool} />
                      )}
                      <Text
                        style={{
                          fontSize: fs(11),
                          fontWeight: "900",
                          color: format === "offline" ? colors.warm : colors.cool,
                        }}
                      >
                        Hình thức: {format === "offline" ? "Trực tiếp (Offline)" : "Trực tuyến (Online)"}
                      </Text>
                    </View>
                  </View>
                  <Text
                    style={{
                      fontSize: fs(12.5),
                      fontWeight: "900",
                      color: selectedMeta.isFree ? colors.primary : colors.warm,
                    }}
                  >
                    ✓ Đã chọn: {selectedMeta.rangeText}
                  </Text>
                  <Text
                    style={{
                      fontSize: fs(11.5),
                      fontWeight: "600",
                      color: colors.textSecondary,
                      lineHeight: 16.5,
                    }}
                  >
                    {selectedMeta.isFree
                      ? "Khung giờ MIỄN PHÍ (0đ • Hỗ trợ nhắn tin): xác nhận ngay lập tức, không thu phí."
                      : "Khung giờ CÓ PHÍ: tiền được tạm giữ an toàn (Escrow) và chỉ giải ngân khi cả hai bấm 'Tôi đã tham gia'."}
                  </Text>
                </View>
              ) : null}

              <TextInput
                value={reason}
                onChangeText={setReason}
                placeholder="Chủ đề bạn muốn trao đổi (không bắt buộc)..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />

              {isSelfExpert ? (
                <View
                  style={{
                    marginTop: 12,
                    padding: 13,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceAlt,
                  }}
                >
                  <Text style={{ color: colors.textMuted, fontSize: 13, fontWeight: "700", textAlign: "center" }}>
                    Đây là hồ sơ Chuyên gia của chính bạn — bạn không thể tự đặt lịch tham vấn với mình.
                  </Text>
                </View>
              ) : billingQ.data?.has_overdue_overtime ? (
                <View
                  style={{
                    marginTop: 12,
                    padding: 14,
                    borderRadius: 16,
                    backgroundColor: colors.warmSoft,
                    gap: 8,
                  }}
                >
                  <Text style={{ color: colors.warm, fontSize: 13, fontWeight: "800", lineHeight: 19 }}>
                    Tài khoản đang có công nợ quá giờ{" "}
                    {Number(billingQ.data.total_overdue_vnd || 0).toLocaleString("vi-VN")}đ. Vui lòng tất toán để đặt lịch mới.
                  </Text>
                  <BouncyPressable
                    onPress={() => router.push("/features/checkout?mode=debt" as any)}
                    style={[styles.bookBtn, { backgroundColor: colors.warm, marginTop: 0 }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 13.5 }}>
                      Đi tới trang thanh toán công nợ →
                    </Text>
                  </BouncyPressable>
                </View>
              ) : (
                <BouncyPressable
                  disabled={selectedSlotIds.length === 0 || bookMut.isPending}
                  onPress={() => bookMut.mutate()}
                  style={[
                    styles.bookBtn,
                    {
                      backgroundColor:
                        selectedSlotIds.length > 0 ? colors.primary : colors.border,
                    },
                  ]}
                >
                  {bookMut.isPending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.bookBtnText}>
                      {selectedSlotIds.length > 0
                        ? `Đặt lịch (${selectedSlotIds.length} khung giờ • ${
                            selectedSlotIds.length * 30
                          } phút)`
                        : "Chọn khung giờ để đặt lịch"}
                    </Text>
                  )}
                </BouncyPressable>
              )}
            </View>
          </FadeSlideView>

          {/* Verified Reviews & Histogram */}
          <FadeSlideView delay={180}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={[styles.rowBetween, { gap: 8 }]}>
                <Text style={[styles.sectionTitle, { color: colors.text, marginBottom: 0, flex: 1 }]} numberOfLines={1}>
                  Đánh giá đã xác thực ({reviewCount})
                </Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 0 }}>
                  <CheckCircle2 size={14} color={colors.primary} />
                  <Text style={{ fontSize: 11, color: colors.primary, fontWeight: "700" }}>
                    Chống spam
                  </Text>
                </View>
              </View>

              {reviewCount > 0 ? (
                <View style={{ marginTop: 12, gap: 6 }}>
                  {[5, 4, 3, 2, 1].map((star) => {
                    const count = Number(breakdown[String(star)] || 0);
                    const pct = reviewCount > 0 ? (count / reviewCount) * 100 : 0;
                    return (
                      <View key={star} style={styles.histRow}>
                        <Text style={[styles.histLabel, { color: colors.textSecondary }]}>
                          {star}★
                        </Text>
                        <View style={[styles.histTrack, { backgroundColor: colors.surfaceAlt }]}>
                          <View
                            style={[
                              styles.histFill,
                              { width: `${pct}%`, backgroundColor: colors.warning },
                            ]}
                          />
                        </View>
                        <Text style={[styles.histCount, { color: colors.textMuted }]}>
                          {count}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              <View style={{ marginTop: 14, gap: 10 }}>
                {reviews.length === 0 ? (
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>
                    Chưa có đánh giá nào sau buổi tham vấn hoàn tất.
                  </Text>
                ) : (
                  reviews.map((rv) => (
                    <View
                      key={rv.id}
                      style={[
                        styles.reviewCard,
                        { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                      ]}
                    >
                      <View style={[styles.rowBetween, { gap: 8 }]}>
                        <Text style={{ fontWeight: "700", color: colors.text, fontSize: 13, flex: 1 }} numberOfLines={1}>
                          {rv.author_display}
                        </Text>
                        <Text style={{ color: colors.warning, fontWeight: "800", fontSize: 13, flexShrink: 0 }}>
                          {"★".repeat(rv.rating)}
                        </Text>
                      </View>
                      {rv.comment ? (
                        <Text
                          style={{
                            color: colors.textSecondary,
                            fontSize: 13,
                            marginTop: 4,
                            lineHeight: 19,
                          }}
                        >
                          {rv.comment}
                        </Text>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            </View>
          </FadeSlideView>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, paddingBottom: 40, gap: 14 },
  heroCard: { borderRadius: 24, borderWidth: 1, overflow: "hidden" },
  coverBand: { height: 68 },
  heroBody: { paddingHorizontal: 18, paddingBottom: 18, marginTop: -36 },
  avatarRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
  },
  avatar: {
    width: 74,
    height: 74,
    borderRadius: 26,
    borderWidth: 4,
  },
  avatarInitial: { color: "#FFFFFF", fontSize: 28, fontWeight: "800" },
  verifiedBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  verifiedText: { fontSize: 12, fontWeight: "700" },
  name: { fontSize: 21, fontWeight: "800", marginTop: 10 },
  roleTitle: { fontSize: 14, marginTop: 3 },
  statsRow: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
  statPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statText: { fontSize: 12, fontWeight: "700" },
  tagRow: { flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 12 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  tagText: { fontSize: 12, fontWeight: "600" },
  card: { borderRadius: 22, borderWidth: 1, padding: 16 },
  sectionTitle: { fontSize: 16, fontWeight: "800", marginBottom: 10 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 8 },
  infoText: { flex: 1, fontSize: 13.5, lineHeight: 19 },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  hint: { fontSize: 12.5, marginTop: 6, marginBottom: 12 },
  formatRow: { flexDirection: "row", gap: 8, marginBottom: 12 },
  formatPill: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  slotsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  slotChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: "center",
    minWidth: 94,
    gap: 1,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    minHeight: 72,
    marginTop: 12,
    textAlignVertical: "top",
    fontSize: 14,
  },
  bookBtn: {
    marginTop: 12,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: "center",
  },
  bookBtnText: { color: "#FFFFFF", fontSize: 14.5, fontWeight: "800" },
  histRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  histLabel: { width: 26, fontSize: 12, fontWeight: "700" },
  histTrack: { flex: 1, height: 8, borderRadius: 999, overflow: "hidden" },
  histFill: { height: "100%", borderRadius: 999 },
  histCount: { width: 24, fontSize: 12, textAlign: "right" },
  reviewCard: { padding: 12, borderRadius: 14, borderWidth: 1 },
});
