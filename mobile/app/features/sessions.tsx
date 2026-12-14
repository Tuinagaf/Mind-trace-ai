import React, { useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileText,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Star,
  Timer,
  Video,
  Wallet,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useResponsive } from "@/utils/responsive";

const STATUS_VI: Record<string, string> = {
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
};

const PAY_VI: Record<string, string> = {
  NOT_REQUIRED: "Miễn phí (0đ)",
  PENDING_PAYMENT: "Chờ thanh toán",
  HELD_IN_ESCROW: "Đang giữ Escrow",
  RELEASED_TO_EXPERT: "Đã giải ngân",
  REFUNDED_TO_USER: "Đã hoàn tiền",
  DISPUTED: "Đang khiếu nại",
};

function fmtVnd(v?: number): string {
  const n = Number(v || 0);
  if (n <= 0) return "0 đ";
  return `${Math.round(n).toLocaleString("vi-VN")} đ`;
}

function fmtDt(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SessionsOverviewContent({
  defaultScope,
  showBack = true,
}: {
  defaultScope?: "user" | "professional";
  showBack?: boolean;
}) {
  const { colors } = useTheme();
  const { activeSpace } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const r = useResponsive();
  const params = useLocalSearchParams<{ scope?: string }>();

  const initialScope: "user" | "professional" =
    defaultScope ||
    (params.scope === "professional"
      ? "professional"
      : activeSpace === "expert"
        ? "professional"
        : "user");

  const [scope, setScope] = useState<"user" | "professional">(initialScope);
  const [filter, setFilter] = useState<"all" | "active" | "completed" | "flagged">("all");
  const [selected, setSelected] = useState<any>(null);
  const [disputeReason, setDisputeReason] = useState("");
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const overviewQ = useQuery({
    queryKey: ["mobile", "sessions-overview", scope],
    queryFn: async () => api.get<any>(`/appointments/sessions-overview?scope=${scope}&limit=60`),
  });

  const data = overviewQ.data;
  const kpis = data?.kpis;
  const items: any[] = data?.items || [];
  const isPro = (data?.scope || scope) === "professional";

  const filtered = useMemo(() => {
    if (filter === "active") {
      return items.filter((x) =>
        ["requested", "pending", "accepted", "confirmed", "in_progress"].includes(x.status)
      );
    }
    if (filter === "completed") return items.filter((x) => x.status === "completed");
    if (filter === "flagged") {
      return items.filter(
        (x) =>
          x.ended_early ||
          x.has_open_dispute ||
          Number(x.overtime_seconds || 0) > 0 ||
          x.payment_status === "DISPUTED"
      );
    }
    return items;
  }, [items, filter]);

  const handleOpenDispute = async () => {
    if (!selected || disputeReason.trim().length < 10) {
      Alert.alert("Thiếu thông tin", "Vui lòng mô tả lý do tối thiểu 10 ký tự.");
      return;
    }
    setBusy(true);
    try {
      await api.post(`/appointments/${selected.appointment_id}/disputes`, {
        dispute_type: selected.ended_early ? "SESSION_QUALITY" : "ESCROW_SETTLEMENT",
        reason: disputeReason.trim(),
      });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setDisputeOpen(false);
      setDisputeReason("");
      setSelected(null);
      await qc.invalidateQueries({ queryKey: ["mobile", "sessions-overview"] });
      showToast({
        title: "Đã gửi khiếu nại lên Quản trị viên",
        body: "Hồ sơ tranh chấp đã được ghi nhận để bảo vệ quyền lợi của bạn.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Không gửi được", e?.message || "Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      {showBack ? (
        <ScreenHeader
          title="Tổng quan phiên tham vấn"
          subtitle="Thời lượng thực tế, hình thức, Escrow & tóm tắt"
        />
      ) : (
        <View style={{ paddingHorizontal: r.hPad, paddingTop: 12, paddingBottom: 8 }}>
          <Text style={{ fontSize: r.fs(22), fontWeight: "900", color: colors.ink }}>
            Tổng quan phiên
          </Text>
          <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, marginTop: 2 }}>
            Thống kê &amp; chi tiết tất cả các buổi tham vấn của bạn
          </Text>
        </View>
      )}

      <ScrollView
        contentContainerStyle={{ padding: r.hPad, paddingBottom: 110, gap: 14 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await overviewQ.refetch();
              } finally {
                setRefreshing(false);
              }
            }}
            tintColor={colors.primary}
          />
        }
      >
        {data?.has_professional_profile && (
          <View style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            {(
              [
                { k: "user", l: "Phiên của tôi" },
                { k: "professional", l: "Vai trò Chuyên gia" },
              ] as const
            ).map((s) => (
              <Pressable
                key={s.k}
                onPress={() => setScope(s.k)}
                style={[styles.segBtn, scope === s.k && { backgroundColor: colors.card }]}
              >
                <Text
                  style={{
                    fontSize: r.fs(12.5),
                    fontWeight: "800",
                    color: scope === s.k ? colors.primary : colors.inkMuted,
                  }}
                >
                  {s.l}
                </Text>
              </Pressable>
            ))}
          </View>
        )}

        {overviewQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : (
          <FadeSlideView style={{ gap: 14 }}>
            {/* 4 KPI Cards */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Calendar size={16} color={colors.primary} />
                <Text style={{ fontSize: r.fs(20), fontWeight: "900", color: colors.ink }}>
                  {kpis?.total_sessions ?? 0}
                </Text>
                <Text style={{ fontSize: 11, color: colors.inkMuted, fontWeight: "700" }}>
                  Tổng phiên ({kpis?.completed_sessions ?? 0} xong)
                </Text>
              </View>

              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Clock size={16} color={colors.cool} />
                <Text style={{ fontSize: r.fs(20), fontWeight: "900", color: colors.ink }}>
                  {kpis?.total_actual_minutes ?? 0}p
                </Text>
                <Text style={{ fontSize: 11, color: colors.inkMuted, fontWeight: "700" }}>
                  Thực tế / {kpis?.total_booked_minutes ?? 0}p đặt
                </Text>
              </View>

              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <MapPin size={16} color={colors.warm} />
                <Text style={{ fontSize: r.fs(18), fontWeight: "900", color: colors.ink }}>
                  {kpis?.online_sessions ?? 0} / {kpis?.offline_sessions ?? 0}
                </Text>
                <Text style={{ fontSize: 11, color: colors.inkMuted, fontWeight: "700" }}>
                  Online / Offline
                </Text>
              </View>

              <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                <Wallet size={16} color={colors.primary} />
                <Text style={{ fontSize: r.fs(16), fontWeight: "900", color: colors.primary }} numberOfLines={1}>
                  {fmtVnd(isPro ? kpis?.wallet_available_vnd : kpis?.total_amount_vnd)}
                </Text>
                <Text style={{ fontSize: 11, color: colors.inkMuted, fontWeight: "700" }}>
                  {isPro ? `Giữ Escrow: ${fmtVnd(kpis?.wallet_held_vnd)}` : "Chi phí hoàn tất"}
                </Text>
              </View>
            </View>

            {/* Filter Pills */}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {(
                [
                  { k: "all", l: `Tất cả (${items.length})` },
                  { k: "active", l: "Đang diễn ra / Sắp tới" },
                  { k: "completed", l: "Hoàn tất" },
                  { k: "flagged", l: "Kết thúc sớm / Giờ dư" },
                ] as const
              ).map((f) => (
                <Pressable
                  key={f.k}
                  onPress={() => setFilter(f.k)}
                  style={[
                    styles.pill,
                    {
                      backgroundColor: filter === f.k ? colors.primary : colors.surfaceAlt,
                      borderColor: filter === f.k ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: filter === f.k ? colors.primaryForeground : colors.inkMuted,
                    }}
                  >
                    {f.l}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            {/* Session List */}
            {filtered.length === 0 ? (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, alignItems: "center", paddingVertical: 28 }]}>
                <Timer size={28} color={colors.inkMuted} />
                <Text style={{ fontSize: 14, fontWeight: "800", color: colors.ink, marginTop: 8 }}>
                  Chưa có phiên tham vấn nào
                </Text>
              </View>
            ) : (
              filtered.map((item) => {
                const isOffline = item.delivery_mode === "offline";
                const isFree = item.session_type === "CHAT_FREE";
                const isCancelled = item.status === "cancelled" || item.status === "declined";
                const schedTs = Date.parse(item.scheduled_at || "");
                const isPast =
                  item.status === "completed" ||
                  (!isCancelled && item.status !== "in_progress" && !Number.isNaN(schedTs) && schedTs < Date.now());
                const needsReview = !isPro && item.status === "completed" && !item.my_review;
                return (
                  <BouncyPressable
                    key={item.appointment_id}
                    onPress={() => {
                      setSelected(item);
                      setDisputeOpen(false);
                    }}
                    style={[
                      styles.card,
                      {
                        backgroundColor: isCancelled ? colors.dangerSoft : colors.card,
                        borderColor: isCancelled ? colors.danger : colors.border,
                        borderWidth: isCancelled ? 1.5 : 1,
                        opacity: isPast && !isCancelled ? 0.78 : 1,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                      <View style={{ flex: 1 }}>
                        <Text
                          style={{
                            fontSize: r.fs(15),
                            fontWeight: "900",
                            color: isCancelled ? colors.danger : colors.ink,
                          }}
                          numberOfLines={1}
                        >
                          {isCancelled ? `Đã hủy • ${item.peer_name}` : item.peer_name}
                        </Text>
                        <Text style={{ fontSize: 12, color: colors.inkMuted, marginTop: 2 }}>
                          {fmtDt(item.scheduled_at)} •{" "}
                          {item.session_started_at
                            ? `Thực tế ${item.actual_duration_minutes}/${item.duration_minutes_total} phút`
                            : `Gói ${item.duration_minutes_total} phút`}
                        </Text>
                      </View>
                      <View
                        style={{
                          paddingHorizontal: 9,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: isCancelled
                            ? colors.danger
                            : item.status === "in_progress"
                              ? colors.primarySoft
                              : colors.surfaceAlt,
                        }}
                      >
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "800",
                            color: isCancelled
                              ? "#FFFFFF"
                              : item.status === "in_progress"
                                ? colors.primary
                                : colors.inkMuted,
                          }}
                        >
                          {STATUS_VI[item.status] || item.status}
                        </Text>
                      </View>
                    </View>

                    {needsReview && (
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          marginTop: 6,
                          paddingHorizontal: 9,
                          paddingVertical: 5,
                          borderRadius: 10,
                          backgroundColor: colors.warmSoft,
                        }}
                      >
                        <Star size={12.5} color="#D97706" fill="#D97706" />
                        <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }}>
                          Chưa đánh giá — Nhấn xem chi tiết &amp; đánh giá chuyên gia
                        </Text>
                      </View>
                    )}

                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 8 }}>
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 4,
                          paddingHorizontal: 8,
                          paddingVertical: 3,
                          borderRadius: 999,
                          backgroundColor: isFree
                            ? colors.primarySoft
                            : isOffline
                              ? colors.warmSoft
                              : colors.coolSoft,
                        }}
                      >
                        {isOffline && !isFree ? (
                          <MapPin size={11} color={colors.warm} />
                        ) : (
                          <Video size={11} color={isFree ? colors.primary : colors.cool} />
                        )}
                        <Text
                          style={{
                            fontSize: 11,
                            fontWeight: "800",
                            color: isFree ? colors.primary : isOffline ? colors.warm : colors.cool,
                          }}
                        >
                          {isFree ? "Online • 0đ" : isOffline ? "Offline • Trực tiếp" : "Online • Có phí"}
                        </Text>
                      </View>

                      {item.ended_early && (
                        <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.warmSoft }}>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }}>
                            Kết thúc sớm
                          </Text>
                        </View>
                      )}
                      {item.has_open_dispute && (
                        <View style={{ paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, backgroundColor: colors.dangerSoft }}>
                          <Text style={{ fontSize: 11, fontWeight: "800", color: colors.danger }}>
                            Đang khiếu nại
                          </Text>
                        </View>
                      )}
                    </View>
                  </BouncyPressable>
                );
              })
            )}
          </FadeSlideView>
        )}
      </ScrollView>

      {/* Session Detail Modal */}
      <Modal
        visible={Boolean(selected)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelected(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            {selected && (
              <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12, paddingBottom: 16 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontSize: 17, fontWeight: "900", color: colors.ink, flex: 1 }}>
                    Chi tiết phiên tham vấn
                  </Text>
                  <Pressable onPress={() => setSelected(null)} style={{ padding: 6 }}>
                    <X size={20} color={colors.inkMuted} />
                  </Pressable>
                </View>

                <Text style={{ fontSize: 15.5, fontWeight: "800", color: colors.ink }}>
                  {selected.peer_name}
                </Text>
                <Text style={{ fontSize: 12.5, color: colors.inkMuted }}>
                  {selected.delivery_mode === "offline"
                    ? "Offline • Gặp trực tiếp (Tính giờ trực tiếp)"
                    : selected.session_type === "CHAT_FREE"
                      ? "Online • Nhắn tin hỗ trợ 0đ"
                      : "Online • Tham vấn trực tuyến"}{" "}
                  • {fmtVnd(selected.price_vnd)} • {PAY_VI[selected.payment_status] || selected.payment_status}
                </Text>

                {selected.location_text ? (
                  <View style={[styles.infoBox, { backgroundColor: colors.surfaceAlt }]}>
                    <Text style={{ fontSize: 12.5, color: colors.ink, fontWeight: "700" }}>
                      {selected.delivery_mode === "offline" ? "Địa điểm gặp mặt: " : "Phòng / Link: "}
                      {selected.location_text}
                    </Text>
                  </View>
                ) : null}

                {selected.ended_early && (
                  <View style={[styles.infoBox, { backgroundColor: colors.warmSoft }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                      <AlertTriangle size={15} color={colors.warm} />
                      <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.warm, flex: 1 }}>
                        Phiên kết thúc sớm ({selected.actual_duration_minutes}/{selected.duration_minutes_total} phút)
                      </Text>
                    </View>
                    <Text style={{ fontSize: 12, color: colors.ink, marginTop: 4 }}>
                      Nếu bạn không đồng thuận việc ngắt phiên sớm, hãy bấm Khiếu nại bên dưới để Admin xem xét hoàn tiền.
                    </Text>
                  </View>
                )}

                <View style={[styles.infoBox, { backgroundColor: colors.surfaceAlt, gap: 4 }]}>
                  <Text style={{ fontSize: 12, color: colors.inkMuted }}>
                    • Giờ đặt: <Text style={{ color: colors.ink, fontWeight: "700" }}>{fmtDt(selected.scheduled_at)}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.inkMuted }}>
                    • Check-in khách: <Text style={{ color: colors.ink, fontWeight: "700" }}>{fmtDt(selected.user_checked_in_at)}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.inkMuted }}>
                    • Check-in chuyên gia: <Text style={{ color: colors.ink, fontWeight: "700" }}>{fmtDt(selected.expert_checked_in_at)}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.inkMuted }}>
                    • Bắt đầu thực tế: <Text style={{ color: colors.ink, fontWeight: "700" }}>{fmtDt(selected.session_started_at)}</Text>
                  </Text>
                  <Text style={{ fontSize: 12, color: colors.inkMuted }}>
                    • Kết thúc thực tế: <Text style={{ color: colors.ink, fontWeight: "700" }}>{fmtDt(selected.session_ended_at)}</Text>
                  </Text>
                </View>

                {(selected.summary_shareable || selected.follow_up_plan) && (
                  <View style={[styles.infoBox, { backgroundColor: colors.primarySoft, gap: 4 }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                      <FileText size={14} color={colors.primary} />
                      <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                        Tóm tắt &amp; Kế hoạch theo dõi
                      </Text>
                    </View>
                    {selected.summary_shareable ? (
                      <Text style={{ fontSize: 12.5, color: colors.ink }}>{selected.summary_shareable}</Text>
                    ) : null}
                    {selected.follow_up_plan ? (
                      <Text style={{ fontSize: 12, color: colors.inkMuted }}>
                        Kế hoạch tiếp theo: {selected.follow_up_plan}
                      </Text>
                    ) : null}
                  </View>
                )}

                {selected.my_review && (
                  <View style={[styles.infoBox, { backgroundColor: colors.surfaceAlt, flexDirection: "row", alignItems: "center", gap: 6 }]}>
                    <Star size={15} color={colors.warm} />
                    <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.ink, flex: 1 }}>
                      Đánh giá: {selected.my_review.rating}/5 sao
                      {selected.my_review.comment ? ` — “${selected.my_review.comment}”` : ""}
                    </Text>
                  </View>
                )}

                <BouncyPressable
                  onPress={() => {
                    const aptId = selected.appointment_id;
                    setSelected(null);
                    router.push(`/consultation/${aptId}` as any);
                  }}
                  style={[styles.btn, { backgroundColor: colors.primary }]}
                >
                  <MessageSquare size={16} color="#FFFFFF" />
                  <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 13.5 }}>
                    Mở phòng chat &amp; Điều khiển phiên →
                  </Text>
                </BouncyPressable>

                {selected.session_type !== "CHAT_FREE" && (
                  <BouncyPressable
                    onPress={() => {
                      const aptId = selected.appointment_id;
                      setSelected(null);
                      router.push(`/features/checkout?appointmentId=${aptId}` as any);
                    }}
                    style={[styles.btn, { backgroundColor: colors.surfaceAlt }]}
                  >
                    <ShieldCheck size={16} color={colors.ink} />
                    <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 13 }}>
                      Sổ cái Escrow &amp; Thanh toán
                    </Text>
                  </BouncyPressable>
                )}

                {selected.session_type !== "CHAT_FREE" &&
                  !selected.has_open_dispute &&
                  ["accepted", "in_progress", "completed"].includes(selected.status) && (
                    !disputeOpen ? (
                      <BouncyPressable
                        onPress={() => setDisputeOpen(true)}
                        style={[styles.btn, { backgroundColor: colors.warmSoft }]}
                      >
                        <AlertTriangle size={16} color={colors.warm} />
                        <Text style={{ color: colors.warm, fontWeight: "800", fontSize: 13 }}>
                          Khiếu nại kết thúc sớm / Hoàn tiền
                        </Text>
                      </BouncyPressable>
                    ) : (
                      <View style={{ gap: 8 }}>
                        <TextInput
                          value={disputeReason}
                          onChangeText={setDisputeReason}
                          multiline
                          placeholder="Mô tả lý do khiếu nại (tối thiểu 10 ký tự)..."
                          placeholderTextColor={colors.inkMuted}
                          style={{
                            minHeight: 74,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: colors.border,
                            backgroundColor: colors.surfaceAlt,
                            padding: 10,
                            fontSize: 13,
                            color: colors.ink,
                            textAlignVertical: "top",
                          }}
                        />
                        <BouncyPressable
                          disabled={busy}
                          onPress={() => void handleOpenDispute()}
                          style={[styles.btn, { backgroundColor: colors.danger }]}
                        >
                          <CheckCircle2 size={16} color="#FFFFFF" />
                          <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 13 }}>
                            {busy ? "Đang gửi..." : "Gửi khiếu nại lên Admin"}
                          </Text>
                        </BouncyPressable>
                      </View>
                    )
                  )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

export default function SessionsOverviewScreen() {
  return <SessionsOverviewContent showBack />;
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  segment: {
    flexDirection: "row",
    borderRadius: 14,
    borderWidth: 1,
    padding: 3,
  },
  segBtn: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 8,
    borderRadius: 11,
  },
  kpiCard: {
    width: "48%",
    borderRadius: 16,
    borderWidth: 1,
    padding: 13,
    gap: 5,
  },
  pill: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.48)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    maxHeight: "86%",
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    padding: 18,
  },
  infoBox: {
    borderRadius: 14,
    padding: 12,
  },
  btn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
  },
});
