import React, { useCallback, useEffect, useState } from "react";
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
import {
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  MessageSquare,
  Search,
  ShieldCheck,
  Star,
  Video,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";
import { AuthImage } from "@/components/AuthImage";

export default function ExpertsAndAppointmentsScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const [tab, setTab] = useState<"directory" | "appointments">("directory");
  const [sort, setSort] = useState<"fit" | "rating" | "price">("rating");
  const [topic, setTopic] = useState("");
  const [experts, setExperts] = useState<any[]>([]);
  const [appointments, setAppointments] = useState<any[]>([]);
  const [aptFilter, setAptFilter] = useState<"all" | "active" | "completed">("all");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // Per-appointment review state
  const [ratingMap, setRatingMap] = useState<Record<string, number>>({});
  const [commentMap, setCommentMap] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadDirectory = useCallback(async () => {
    const qs = new URLSearchParams({ sort, limit: "30", offset: "0" });
    if (topic.trim()) qs.set("topic", topic.trim());
    const rows = await api.get<any[]>(`/experts?${qs.toString()}`);
    setExperts(Array.isArray(rows) ? rows : []);
  }, [sort, topic]);

  const loadAppointments = useCallback(async () => {
    const rows = await api.get<any[]>("/appointments?limit=30&offset=0");
    setAppointments(Array.isArray(rows) ? rows : []);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      await Promise.allSettled([loadDirectory(), loadAppointments()]);
    } finally {
      setLoading(false);
    }
  }, [loadDirectory, loadAppointments]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.allSettled([loadDirectory(), loadAppointments()]);
    setRefreshing(false);
  };

  const handleConfirmShare = async (aptId: string, agreed: boolean) => {
    setBusyId(aptId);
    try {
      await api.post(`/appointments/${aptId}/confirm-share`, { agreed });
      showToast({
        title: agreed ? "Đã bật chia sẻ tóm tắt!" : "Đã tắt chia sẻ tóm tắt",
        body: agreed
          ? "Chuyên gia hiện đã có thể đọc chỉ số và tóm tắt hồ sơ của bạn."
          : "Quyền xem hồ sơ của chuyên gia đã được thu hồi.",
        variant: "success",
      });
      await loadAppointments();
    } catch (err: any) {
      showToast({ title: "Lỗi cập nhật", body: err?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setBusyId(null);
    }
  };

  const handleSubmitReview = async (apt: any) => {
    const rating = ratingMap[apt.id] ?? apt.my_review?.rating ?? 5;
    const comment = (commentMap[apt.id] ?? apt.my_review?.comment ?? "").trim();
    setBusyId(apt.id);
    try {
      const resp = await api.post<any>(`/appointments/${apt.id}/review`, {
        rating,
        comment: comment || undefined,
        is_anonymous: false,
      });
      showToast({
        title: "Cảm ơn bạn đã đánh giá!",
        body:
          resp?.review?.moderation_status === "flagged"
            ? "Đánh giá đang được kiểm duyệt chống spam trước khi hiển thị."
            : "Đánh giá xác thực của bạn đã được hiển thị trên trang chuyên gia.",
        variant: "success",
      });
      await Promise.allSettled([loadAppointments(), loadDirectory()]);
    } catch (err: any) {
      showToast({ title: "Không thể gửi đánh giá", body: err?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setBusyId(null);
    }
  };

  const shownAppointments = appointments.filter((a) => {
    if (aptFilter === "active")
      return a.status === "requested" || a.status === "accepted" || a.status === "in_progress";
    if (aptFilter === "completed") return a.status === "completed";
    return true;
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <View style={styles.header}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={[styles.title, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
            Chuyên gia &amp; Tham vấn
          </Text>
          <BouncyPressable
            onPress={() => router.push("/features/sessions?scope=user" as any)}
            style={{
              flexDirection: "row",
              alignItems: "center",
              gap: 5,
              paddingHorizontal: 11,
              paddingVertical: 6,
              borderRadius: 999,
              backgroundColor: colors.primarySoft,
            }}
          >
            <Clock size={13} color={colors.primary} />
            <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
              Tổng quan phiên
            </Text>
          </BouncyPressable>
        </View>
        <View
          style={[
            styles.segment,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          <Pressable
            onPress={() => setTab("directory")}
            style={[styles.segBtn, tab === "directory" && { backgroundColor: colors.card }]}
          >
            <Text
              style={[
                styles.segText,
                { color: tab === "directory" ? colors.primary : colors.inkMuted },
              ]}
            >
              Tìm chuyên gia
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setTab("appointments")}
            style={[styles.segBtn, tab === "appointments" && { backgroundColor: colors.card }]}
          >
            <Text
              style={[
                styles.segText,
                { color: tab === "appointments" ? colors.primary : colors.inkMuted },
              ]}
            >
              Lịch hẹn ({appointments.length})
            </Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} />
        }
      >
        {loading ? (
          <ActivityIndicator style={{ marginTop: 40 }} color={colors.primary} />
        ) : tab === "directory" ? (
          <FadeSlideView style={{ gap: 14 }}>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <Search size={16} color={colors.inkMuted} />
              <TextInput
                value={topic}
                onChangeText={setTopic}
                onSubmitEditing={() => void loadDirectory()}
                placeholder="Tìm theo chuyên môn: CBT, giấc ngủ, lo âu..."
                placeholderTextColor={colors.inkMuted}
                style={{ flex: 1, fontSize: 13.5, color: colors.ink }}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
            >
              {(
                [
                  { k: "rating", l: "Đánh giá cao nhất" },
                  { k: "fit", l: "Phù hợp nhất" },
                  { k: "price", l: "Giá thấp → cao" },
                ] as const
              ).map((s) => (
                <Pressable
                  key={s.k}
                  onPress={() => setSort(s.k)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: sort === s.k ? colors.primary : colors.surfaceAlt,
                      borderColor: sort === s.k ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: sort === s.k ? colors.primaryForeground : colors.inkMuted,
                    }}
                  >
                    {s.l}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {experts.map((ex) => {
              const specs: string[] = Array.isArray(ex.specializations) ? ex.specializations : [];
              const priceText =
                Number(ex.hourly_rate_vnd || 0) > 0
                  ? `${Number(ex.hourly_rate_vnd).toLocaleString("vi-VN")}đ/giờ`
                  : ex.hourly_rate || "Liên hệ";
              return (
                <BouncyPressable
                  key={ex.id}
                  onPress={() => router.push(`/expert/${ex.id}` as any)}
                  style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={styles.expertTop}>
                    {ex.avatar_url ? (
                      <AuthImage uri={ex.avatar_url} style={styles.avatar} />
                    ) : (
                      <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
                        <Text style={{ fontSize: 17, fontWeight: "900", color: colors.primary }}>
                          {(ex.display_name || ex.title || "C").charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}
                    <View style={{ flex: 1, minWidth: 0 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <Text style={[styles.expertName, { color: colors.ink, flexShrink: 1 }]} numberOfLines={1}>
                          {ex.display_name || ex.title}
                        </Text>
                        <ShieldCheck size={14} color={colors.primary} />
                      </View>
                      {ex.title && ex.title !== ex.display_name ? (
                        <Text style={{ fontSize: 12, fontWeight: "600", color: colors.primary }} numberOfLines={1}>
                          {ex.title}
                        </Text>
                      ) : null}
                      <View style={[styles.starRow, { flexWrap: "wrap" }]}>
                        <Star size={13} color="#D99B38" fill="#D99B38" />
                        <Text style={{ fontSize: 12, fontWeight: "800", color: colors.ink }}>
                          {(ex.reviews_count ?? 0) > 0
                            ? `${Number(ex.rating || 0).toFixed(1)} (${ex.reviews_count})`
                            : "Chuyên gia mới"}
                        </Text>
                        {ex.experience_years ? (
                          <Text style={{ fontSize: 11.5, color: colors.inkMuted }}>
                            • {ex.experience_years} năm KN
                          </Text>
                        ) : null}
                      </View>
                    </View>
                  </View>

                  {ex.bio ? (
                    <Text style={{ fontSize: 12.5, color: colors.inkMuted, lineHeight: 19 }} numberOfLines={2}>
                      {ex.bio}
                    </Text>
                  ) : null}

                  {specs.length > 0 && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {specs.slice(0, 3).map((sp, i) => (
                        <View
                          key={`esp-${i}`}
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 4,
                            borderRadius: 999,
                            backgroundColor: colors.surfaceAlt,
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                            {sp}
                          </Text>
                        </View>
                      ))}
                    </View>
                  )}

                  {Array.isArray(ex.open_slots) && ex.open_slots.length > 0 && (
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: colors.primarySoft,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                          {ex.open_slots.filter((s: any) => s.session_type === "CHAT_FREE").length} miễn phí (0đ)
                        </Text>
                      </View>
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: colors.warmSoft,
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }}>
                          {ex.open_slots.filter((s: any) => s.session_type !== "CHAT_FREE").length} có phí
                        </Text>
                      </View>
                    </View>
                  )}

                  <View style={[styles.expertFooter, { gap: 8 }]}>
                    <Text
                      style={{ fontSize: 13.5, fontWeight: "900", color: colors.ink, flex: 1 }}
                      numberOfLines={1}
                    >
                      {priceText}
                    </Text>
                    <View style={[styles.slotPill, { backgroundColor: colors.primarySoft, flexShrink: 0 }]}>
                      <Calendar size={13} color={colors.primary} />
                      <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
                        {ex.open_slots?.length || 0} khung trống →
                      </Text>
                    </View>
                  </View>
                </BouncyPressable>
              );
            })}
          </FadeSlideView>
        ) : (
          <FadeSlideView style={{ gap: 12 }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 8, paddingVertical: 2 }}
            >
              {(
                [
                  { k: "all", l: `Tất cả (${appointments.length})` },
                  { k: "active", l: "Đang diễn ra" },
                  { k: "completed", l: "Hoàn tất & Đánh giá" },
                ] as const
              ).map((f) => (
                <Pressable
                  key={f.k}
                  onPress={() => setAptFilter(f.k)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: aptFilter === f.k ? colors.primary : colors.surfaceAlt,
                      borderColor: aptFilter === f.k ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: aptFilter === f.k ? colors.primaryForeground : colors.inkMuted,
                    }}
                  >
                    {f.l}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {shownAppointments.map((apt) => {
              const isFreeChat = apt.session_type === "CHAT_FREE";
              const isInProgress = apt.status === "in_progress";
              const isCancelled = apt.status === "cancelled" || apt.status === "declined";
              const isPendingPayment = !isFreeChat && apt.payment_status === "PENDING_PAYMENT";
              const canShare = ["requested", "accepted", "in_progress", "completed"].includes(apt.status);
              const isCompleted = apt.status === "completed";
              const schedTs = Date.parse(apt.scheduled_at || apt.scheduled_time || "");
              const isPast =
                isCompleted || (!isCancelled && !isInProgress && !Number.isNaN(schedTs) && schedTs < Date.now());
              const chosenStars = ratingMap[apt.id] ?? apt.my_review?.rating ?? 5;
              const chosenComment = commentMap[apt.id] ?? apt.my_review?.comment ?? "";

              return (
                <View
                  key={apt.id}
                  style={[
                    styles.card,
                    {
                      backgroundColor: isCancelled ? colors.dangerSoft : colors.card,
                      borderColor: isCancelled ? colors.danger : colors.border,
                      borderWidth: isCancelled ? 1.5 : 1,
                      opacity: isPast && !isCancelled ? 0.8 : 1,
                    },
                  ]}
                >
                  {isCancelled && (
                    <View
                      style={{
                        paddingHorizontal: 10,
                        paddingVertical: 8,
                        borderRadius: 12,
                        backgroundColor: "rgba(220,38,38,0.12)",
                        gap: 3,
                      }}
                    >
                      <Text style={{ fontSize: 12, fontWeight: "900", color: colors.danger }}>
                        {apt.cancelled_by_role === "professional"
                          ? "Chuyên gia đã hủy lịch hẹn này"
                          : "Lịch hẹn đã bị hủy"}
                      </Text>
                      {(apt.cancellation_reason || apt.decline_reason) ? (
                        <Text style={{ fontSize: 12, color: colors.ink, lineHeight: 17 }}>
                          Lý do: {apt.cancellation_reason || apt.decline_reason}
                        </Text>
                      ) : null}
                    </View>
                  )}

                  {isCompleted && !apt.my_review && (
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 6,
                        paddingHorizontal: 10,
                        paddingVertical: 7,
                        borderRadius: 12,
                        backgroundColor: colors.warmSoft,
                      }}
                    >
                      <Star size={14} color="#D97706" fill="#D97706" />
                      <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.warm, flex: 1 }}>
                        Buổi hẹn đã hoàn tất — Hãy đánh giá chuyên gia bên dưới nhé!
                      </Text>
                    </View>
                  )}

                  <View style={styles.expertFooter}>
                    <Text
                      style={{
                        fontSize: 15,
                        fontWeight: "800",
                        color: isCancelled ? colors.danger : colors.ink,
                        flex: 1,
                      }}
                    >
                      {apt.professional_title}
                    </Text>
                    <View
                      style={[
                        styles.statusChip,
                        {
                          backgroundColor: isCancelled
                            ? colors.danger
                            : isCompleted
                              ? colors.primarySoft
                              : colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "800",
                          color: isCancelled
                            ? "#FFFFFF"
                            : isCompleted
                              ? colors.primary
                              : colors.inkMuted,
                        }}
                      >
                        {({
                          requested: "Chờ xác nhận",
                          pending: "Chờ xác nhận",
                          accepted: "Đã xác nhận",
                          confirmed: "Đã xác nhận",
                          in_progress: "Đang diễn ra",
                          completed: "Đã hoàn tất",
                          cancelled: "Đã hủy",
                          declined: "Từ chối",
                          expired_no_show: "Hết hạn không tham gia",
                          user_no_show: "Khách vắng mặt",
                          expert_no_show: "Chuyên gia vắng mặt",
                        } as Record<string, string>)[apt.status] || apt.status}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 9,
                        paddingVertical: 4,
                        borderRadius: 999,
                        backgroundColor:
                          apt.session_type === "CHAT_FREE"
                            ? colors.primarySoft
                            : apt.format === "offline"
                              ? colors.warmSoft
                              : colors.coolSoft,
                      }}
                    >
                      {apt.format === "offline" && apt.session_type !== "CHAT_FREE" ? (
                        <MapPin size={12} color={colors.warm} />
                      ) : (
                        <Video
                          size={12}
                          color={apt.session_type === "CHAT_FREE" ? colors.primary : colors.cool}
                        />
                      )}
                      <Text
                        style={{
                          fontSize: 11,
                          fontWeight: "900",
                          color:
                            apt.session_type === "CHAT_FREE"
                              ? colors.primary
                              : apt.format === "offline"
                                ? colors.warm
                                : colors.cool,
                        }}
                      >
                        {apt.session_type === "CHAT_FREE"
                          ? "Online • Miễn phí 0đ"
                          : apt.format === "offline"
                            ? "Offline • Trực tiếp có phí"
                            : "Online • Tham vấn có phí"}
                      </Text>
                    </View>
                  </View>

                  <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                    <Clock size={14} color={colors.primary} />
                    <Text style={{ fontSize: 12.5, color: colors.inkMuted, flex: 1 }}>
                      {new Date(apt.scheduled_at || apt.scheduled_time).toLocaleString("vi-VN")}
                    </Text>
                  </View>

                  {apt.location_text ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      {apt.format === "offline" ? (
                        <MapPin size={13.5} color={colors.warm} />
                      ) : (
                        <Video size={13.5} color={colors.cool} />
                      )}
                      <Text style={{ fontSize: 12, color: colors.ink, flex: 1 }} numberOfLines={2}>
                        {apt.format === "offline" ? "Địa điểm: " : "Phòng / Link: "}
                        {apt.location_text}
                      </Text>
                    </View>
                  ) : null}

                  {canShare && (
                    <View style={[styles.shareBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        {apt.agreed_share && <CheckCircle2 size={15} color={colors.primary} />}
                        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.ink, flex: 1 }}>
                          {apt.agreed_share
                            ? "Đã chia sẻ hồ sơ tóm tắt với chuyên gia"
                            : "Chưa chia sẻ hồ sơ tóm tắt"}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        <BouncyPressable
                          onPress={() => void handleConfirmShare(apt.id, true)}
                          disabled={busyId === apt.id}
                          style={[
                            styles.smallBtn,
                            { backgroundColor: apt.agreed_share ? colors.primary : colors.primarySoft },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "800",
                              color: apt.agreed_share ? colors.primaryForeground : colors.primary,
                            }}
                          >
                            Đồng ý chia sẻ
                          </Text>
                        </BouncyPressable>
                        <BouncyPressable
                          onPress={() => void handleConfirmShare(apt.id, false)}
                          disabled={busyId === apt.id}
                          style={[styles.smallBtn, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.inkMuted }}>
                            Thu hồi
                          </Text>
                        </BouncyPressable>
                      </View>
                    </View>
                  )}

                  {["requested", "accepted", "in_progress", "completed"].includes(apt.status) && (
                    <View style={{ gap: 8 }}>
                      {/* Paid Sessions: Primary CTA -> Pay Escrow or Enter Live Session/Escrow */}
                      {!isFreeChat && (isPendingPayment || apt.status === "accepted" || isInProgress) && (
                        <BouncyPressable
                          onPress={() =>
                            router.push(
                              (isInProgress
                                ? `/features/session-live?appointmentId=${apt.id}`
                                : `/features/checkout?appointmentId=${apt.id}`) as any
                            )
                          }
                          style={[
                            styles.chatRoomBtn,
                            {
                              backgroundColor: colors.primary,
                            },
                          ]}
                        >
                          <ShieldCheck size={15} color="#FFFFFF" />
                          <Text
                            style={{
                              fontSize: 12.5,
                              fontWeight: "800",
                              flexShrink: 1,
                              textAlign: "center",
                              color: "#FFFFFF",
                            }}
                          >
                            {isPendingPayment
                              ? "Thanh toán tạm giữ Escrow ngay →"
                              : isInProgress
                                ? "Vào phiên đang diễn ra →"
                                : "Vào phiên & Đồng hồ Escrow →"}
                          </Text>
                        </BouncyPressable>
                      )}

                      {/* Direct 1-1 Consultation Chat Room (Primary CTA for CHAT_FREE) */}
                      <BouncyPressable
                        onPress={() => router.push(`/consultation/${apt.id}` as any)}
                        style={[
                          styles.chatRoomBtn,
                          {
                            backgroundColor:
                              isFreeChat && !isCompleted ? colors.primary : colors.coolSoft,
                          },
                        ]}
                      >
                        <MessageSquare
                          size={15}
                          color={isFreeChat && !isCompleted ? "#FFFFFF" : colors.cool}
                        />
                        <Text
                          style={{
                            fontSize: 12.5,
                            fontWeight: "800",
                            color: isFreeChat && !isCompleted ? "#FFFFFF" : colors.cool,
                            flexShrink: 1,
                            textAlign: "center",
                          }}
                        >
                          {isCompleted
                            ? "Xem lại lịch sử chat với chuyên gia"
                            : "Mở phòng nhắn tin 1-1 với chuyên gia →"}
                        </Text>
                      </BouncyPressable>

                      {!isFreeChat && isCompleted && (
                        <BouncyPressable
                          onPress={() => router.push(`/features/checkout?appointmentId=${apt.id}` as any)}
                          style={[styles.chatRoomBtn, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <ShieldCheck size={15} color={colors.inkMuted} />
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: "700",
                              color: colors.inkMuted,
                              flexShrink: 1,
                              textAlign: "center",
                            }}
                          >
                            Chi tiết Escrow &amp; Hóa đơn
                          </Text>
                        </BouncyPressable>
                      )}
                    </View>
                  )}

                  {isCompleted && (
                    <View style={[styles.reviewBox, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                        <ShieldCheck size={15} color={colors.primary} />
                        <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.ink }}>
                          {apt.my_review ? "Đánh giá xác thực của bạn" : "Đánh giá buổi tham vấn"}
                        </Text>
                      </View>
                      <View style={{ flexDirection: "row", gap: 8 }}>
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Pressable
                            key={s}
                            onPress={() => setRatingMap((prev) => ({ ...prev, [apt.id]: s }))}
                          >
                            <Star
                              size={24}
                              color={s <= chosenStars ? "#D99B38" : colors.border}
                              fill={s <= chosenStars ? "#D99B38" : "transparent"}
                            />
                          </Pressable>
                        ))}
                      </View>
                      <TextInput
                        value={chosenComment}
                        onChangeText={(txt) =>
                          setCommentMap((prev) => ({ ...prev, [apt.id]: txt }))
                        }
                        placeholder="Nhận xét về chuyên gia sau buổi tham vấn..."
                        placeholderTextColor={colors.inkMuted}
                        style={[
                          styles.reviewInput,
                          { backgroundColor: colors.card, borderColor: colors.border, color: colors.ink },
                        ]}
                      />
                      <BouncyPressable
                        onPress={() => void handleSubmitReview(apt)}
                        disabled={busyId === apt.id}
                        style={[styles.smallBtn, { backgroundColor: colors.primary, alignSelf: "flex-start" }]}
                      >
                        <Text style={{ color: colors.primaryForeground, fontSize: 12.5, fontWeight: "800" }}>
                          {apt.my_review ? "Cập nhật đánh giá" : "Gửi đánh giá 1–5★"}
                        </Text>
                      </BouncyPressable>
                    </View>
                  )}
                </View>
              );
            })}
          </FadeSlideView>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, gap: 12 },
  title: { fontSize: 25, fontWeight: "900", letterSpacing: -0.4 },
  segment: { flexDirection: "row", padding: 4, borderRadius: 999, borderWidth: 1 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: "center" },
  segText: { fontSize: 13, fontWeight: "800" },
  scroll: { paddingHorizontal: 18, paddingBottom: 136 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
  },
  pill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  card: { borderRadius: 22, padding: 16, borderWidth: 1, gap: 10 },
  expertTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  expertName: { fontSize: 15.5, fontWeight: "800" },
  starRow: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 },
  expertFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  slotPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  statusChip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  shareBox: { padding: 12, borderRadius: 16, borderWidth: 1, gap: 8 },
  smallBtn: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 999 },
  chatRoomBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
  },
  reviewBox: { padding: 12, borderRadius: 16, borderWidth: 1, gap: 10 },
  reviewInput: {
    minHeight: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
  },
});
