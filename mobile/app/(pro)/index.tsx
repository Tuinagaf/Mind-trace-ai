import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  FileEdit,
  MapPin,
  MessageSquare,
  Video,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";

const STATUS_META: Record<string, { label: string; tone: "sun" | "primary" | "muted" | "danger" }> = {
  requested: { label: "Chờ duyệt", tone: "sun" },
  pending: { label: "Chờ duyệt", tone: "sun" },
  accepted: { label: "Đã xác nhận", tone: "primary" },
  confirmed: { label: "Đã xác nhận", tone: "primary" },
  in_progress: { label: "Đang diễn ra", tone: "primary" },
  completed: { label: "Hoàn tất", tone: "muted" },
  cancelled: { label: "Đã hủy", tone: "danger" },
  declined: { label: "Từ chối", tone: "danger" },
  expired_no_show: { label: "Hết hạn không tham gia", tone: "danger" },
  user_no_show: { label: "Khách vắng mặt", tone: "danger" },
  expert_no_show: { label: "Chuyên gia vắng mặt", tone: "danger" },
};

export default function ProAgendaScreen() {
  const { colors } = useTheme();
  const { user, setSpace } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast, unreadCount } = useToast();

  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [noteAppt, setNoteAppt] = useState<any>(null);
  const [summaryShareable, setSummaryShareable] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [followUp, setFollowUp] = useState("");
  const [cancelAppt, setCancelAppt] = useState<any>(null);
  const [cancelReason, setCancelReason] = useState("");

  const apptsQ = useQuery({
    queryKey: ["pro-appointments"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/appointments?limit=100");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const statsQ = useQuery({
    queryKey: ["pro-stats"],
    queryFn: async () => api.get<any>("/professionals/me/stats"),
  });

  const walletQ = useQuery({
    queryKey: ["pro-wallet"],
    queryFn: async () => {
      try {
        return await api.get<any>("/professionals/me/wallet");
      } catch {
        return null;
      }
    },
  });

  const actionMut = useMutation({
    mutationFn: async ({
      id,
      action,
      reason,
    }: {
      id: string;
      action: "accept" | "decline" | "complete" | "cancel";
      reason?: string;
    }) => {
      const body =
        action === "accept"
          ? { location_text: "Phòng tham vấn trực tuyến Mind Trace" }
          : action === "decline"
          ? { reason: "Khung giờ này hiện không phù hợp, vui lòng chọn khung giờ khác." }
          : action === "cancel"
          ? { reason: (reason || "").trim() }
          : {};
      return api.post(`/professionals/me/appointments/${id}/${action}`, body);
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["pro-appointments"] });
      qc.invalidateQueries({ queryKey: ["pro-stats"] });
      if (vars.action === "cancel") {
        setCancelAppt(null);
        setCancelReason("");
      }
      showToast({
        title:
          vars.action === "accept"
            ? "Đã xác nhận lịch hẹn"
            : vars.action === "complete"
            ? "Đã hoàn tất buổi tham vấn"
            : vars.action === "cancel"
            ? "Đã hủy lịch & thông báo tới khách hàng"
            : "Đã cập nhật trạng thái lịch",
        variant: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể cập nhật lịch hẹn."),
  });

  const saveNotesMut = useMutation({
    mutationFn: async () =>
      api.post(`/professionals/me/appointments/${noteAppt.id}/notes`, {
        summary_shareable: summaryShareable.trim() || undefined,
        private_notes: privateNotes.trim() || undefined,
        follow_up_plan: followUp.trim() || undefined,
      }),
    onSuccess: () => {
      setNoteAppt(null);
      qc.invalidateQueries({ queryKey: ["pro-appointments"] });
      showToast({ title: "Đã lưu tóm tắt & ghi chú mã hóa", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không lưu được ghi chú."),
  });

  const openNotesModal = async (appt: any) => {
    setNoteAppt(appt);
    setSummaryShareable("");
    setPrivateNotes("");
    setFollowUp("");
    try {
      const res = await api.get<any>(`/professionals/me/appointments/${appt.id}/notes`);
      if (res) {
        setSummaryShareable(res.summary_shareable || "");
        setPrivateNotes(res.private_notes || "");
        setFollowUp(res.follow_up_plan || "");
      }
    } catch {
      // ignore
    }
  };

  const allAppts: any[] = apptsQ.data || [];
  const pendingCount =
    statsQ.data?.pending_appointments ??
    allAppts.filter((a) => ["requested", "pending"].includes(a.status)).length;
  const confirmedCount =
    statsQ.data?.confirmed_appointments ??
    allAppts.filter((a) => ["confirmed", "accepted"].includes(a.status)).length;
  const completedCount =
    statsQ.data?.completed_appointments ??
    allAppts.filter((a) => a.status === "completed").length;

  const filtered = allAppts.filter((a) => {
    if (filter === "active")
      return ["requested", "pending", "accepted", "confirmed", "in_progress"].includes(a.status);
    if (filter === "completed") return a.status === "completed";
    return true;
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            onRefresh={async () => {
              setManualRefreshing(true);
              try {
                await Promise.all([apptsQ.refetch(), statsQ.refetch(), walletQ.refetch()]);
              } finally {
                setManualRefreshing(false);
              }
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Clean Pro Header */}
        <View style={styles.topHeader}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={[styles.roleLabel, { color: colors.primary }]}>
              CỔNG CHUYÊN GIA
            </Text>
            <Text style={[styles.heading, { color: colors.ink }]} numberOfLines={1}>
              {user?.fullName || "Chuyên gia"}
            </Text>
          </View>

          <BouncyPressable
            onPress={() => {
              setSpace("user");
              router.replace("/(user)");
            }}
            style={[styles.switchPill, { backgroundColor: colors.primarySoft }]}
          >
            <ArrowLeftRight size={14} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 12 }}>
              Người dùng
            </Text>
          </BouncyPressable>

          <BouncyPressable
            onPress={() => router.push("/features/notifications")}
            style={[styles.bellBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Bell size={18} color={colors.ink} />
            {unreadCount > 0 ? (
              <View style={[styles.bellDot, { backgroundColor: colors.danger }]}>
                <Text style={styles.bellDotText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            ) : null}
          </BouncyPressable>
        </View>

        {/* 3-Card Clinical KPI Strip */}
        <FadeSlideView>
          <View style={styles.kpiRow}>
            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={[styles.kpiDot, { backgroundColor: colors.sunSoft }]}>
                <Clock size={15} color={colors.sun} />
              </View>
              <Text style={[styles.kpiVal, { color: colors.ink }]}>{pendingCount}</Text>
              <Text style={[styles.kpiLbl, { color: colors.inkMuted }]}>Chờ duyệt</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={[styles.kpiDot, { backgroundColor: colors.primarySoft }]}>
                <Calendar size={15} color={colors.primary} />
              </View>
              <Text style={[styles.kpiVal, { color: colors.primary }]}>{confirmedCount}</Text>
              <Text style={[styles.kpiLbl, { color: colors.inkMuted }]}>Đã xác nhận</Text>
            </View>
            <View style={[styles.kpiCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={[styles.kpiDot, { backgroundColor: colors.coolSoft }]}>
                <CheckCircle2 size={15} color={colors.cool} />
              </View>
              <Text style={[styles.kpiVal, { color: colors.ink }]}>{completedCount}</Text>
              <Text style={[styles.kpiLbl, { color: colors.inkMuted }]}>Hoàn tất</Text>
            </View>
          </View>
        </FadeSlideView>

        {/* Evenly Spaced Segment Control */}
        <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
          {(
            [
              { k: "active", label: "Sắp tới" },
              { k: "completed", label: "Hoàn tất" },
              { k: "all", label: "Tất cả" },
            ] as const
          ).map((s) => {
            const active = filter === s.k;
            return (
              <BouncyPressable
                key={s.k}
                onPress={() => setFilter(s.k)}
                style={[styles.segBtn, active && { backgroundColor: colors.card }]}
              >
                <Text
                  style={{
                    fontWeight: active ? "800" : "600",
                    fontSize: 13,
                    color: active ? colors.primary : colors.inkMuted,
                  }}
                >
                  {s.label}
                </Text>
              </BouncyPressable>
            );
          })}
        </View>

        {/* Executive Performance & Revenue Analytics Card */}
        {statsQ.data && (
          <FadeSlideView delay={30}>
            <View
              style={{
                padding: 14,
                borderRadius: 20,
                backgroundColor: colors.card,
                borderWidth: 1,
                borderColor: colors.border,
                gap: 10,
              }}
            >
              <Text style={{ fontSize: 12, fontWeight: "900", color: colors.ink }}>
                TỔNG QUAN HIỆU SUẤT & DOANH THU
              </Text>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <View
                  style={{
                    flex: 1,
                    minWidth: "46%",
                    padding: 10,
                    borderRadius: 13,
                    backgroundColor: colors.primarySoft,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.primary }}>
                    Tổng doanh thu
                  </Text>
                  <Text
                    style={{ fontSize: 15, fontWeight: "900", color: colors.primary, marginTop: 2 }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {Number(statsQ.data.total_revenue_vnd || 0).toLocaleString("vi-VN")}đ
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.inkMuted, marginTop: 1 }}>
                    Tháng này: {Number(statsQ.data.month_revenue_vnd || 0).toLocaleString("vi-VN")}đ
                  </Text>
                </View>

                <View
                  style={{
                    flex: 1,
                    minWidth: "46%",
                    padding: 10,
                    borderRadius: 13,
                    backgroundColor: colors.coolSoft,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.cool }}>
                    Khách quay lại
                  </Text>
                  <Text style={{ fontSize: 15, fontWeight: "900", color: colors.cool, marginTop: 2 }}>
                    {Number(statsQ.data.returning_client_rate_pct || 0)}%
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.inkMuted, marginTop: 1 }}>
                    {statsQ.data.returning_clients_count || 0}/{statsQ.data.total_clients || 0} khách (≥2 buổi)
                  </Text>
                </View>

                <View
                  style={{
                    flex: 1,
                    minWidth: "46%",
                    padding: 10,
                    borderRadius: 13,
                    backgroundColor: colors.surfaceAlt,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
                    Giờ đã tham vấn
                  </Text>
                  <Text style={{ fontSize: 14.5, fontWeight: "900", color: colors.ink, marginTop: 2 }}>
                    {Number(statsQ.data.total_hours_completed || 0)} giờ
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.inkMuted, marginTop: 1 }}>
                    Hoàn thành: {Math.round(Number(statsQ.data.completion_rate || 0) * 100)}%
                  </Text>
                </View>

                <View
                  style={{
                    flex: 1,
                    minWidth: "46%",
                    padding: 10,
                    borderRadius: 13,
                    backgroundColor: colors.sunSoft,
                  }}
                >
                  <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.sun }}>
                    Đánh giá xác thực
                  </Text>
                  <Text style={{ fontSize: 14.5, fontWeight: "900", color: colors.ink, marginTop: 2 }}>
                    {Number(statsQ.data.reviews_count || 0) > 0
                      ? `${Number(statsQ.data.avg_rating || 0).toFixed(1)} ★`
                      : "Chưa có"}
                  </Text>
                  <Text style={{ fontSize: 10, color: colors.inkMuted, marginTop: 1 }}>
                    {Number(statsQ.data.reviews_count || 0)} đánh giá
                  </Text>
                </View>
              </View>
            </View>
          </FadeSlideView>
        )}

        {/* Pro Escrow Wallet Summary */}
        {walletQ.data && (
          <View
            style={{
              padding: 14,
              borderRadius: 18,
              backgroundColor: colors.card,
              borderWidth: 1,
              borderColor: colors.primary,
              gap: 6,
            }}
          >
            <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
              VÍ CHUYÊN GIA (ESCROW)
            </Text>
            <View style={{ flexDirection: "row", gap: 10 }}>
              <View style={{ flex: 1, padding: 10, borderRadius: 12, backgroundColor: colors.primarySoft }}>
                <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.primary }}>Khả dụng</Text>
                <Text style={{ fontSize: 15, fontWeight: "900", color: colors.primary, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
                  {Number(walletQ.data.wallet_available_vnd || 0).toLocaleString("vi-VN")}đ
                </Text>
              </View>
              <View style={{ flex: 1, padding: 10, borderRadius: 12, backgroundColor: colors.surfaceAlt }}>
                <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>Đang giữ Escrow</Text>
                <Text style={{ fontSize: 15, fontWeight: "900", color: colors.ink, marginTop: 2 }} numberOfLines={1} adjustsFontSizeToFit>
                  {Number(walletQ.data.wallet_held_vnd || 0).toLocaleString("vi-VN")}đ
                </Text>
              </View>
            </View>
          </View>
        )}

        {/* Timeline Agenda Cards */}
        {apptsQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : filtered.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>
              <Calendar size={26} color={colors.primary} />
            </View>
            <Text style={{ fontSize: 15.5, fontWeight: "800", color: colors.ink }}>
              Chưa có lịch hẹn nào
            </Text>
            <Text style={{ fontSize: 13, color: colors.inkMuted, textAlign: "center", lineHeight: 19 }}>
              Hãy mở thêm khung giờ rảnh trong tab “Lịch rảnh” để khách hàng có thể đặt lịch cùng bạn.
            </Text>
            <BouncyPressable
              onPress={() => router.push("/(pro)/availability")}
              style={[styles.emptyCta, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
                Mở Lịch rảnh ngay →
              </Text>
            </BouncyPressable>
          </View>
        ) : (
          filtered.map((a: any, idx: number) => {
            const whenIso = a.starts_at || a.scheduled_at || a.scheduled_time;
            const parsedDate = whenIso ? new Date(whenIso) : null;
            const d = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : null;
            const meta = STATUS_META[a.status] || { label: a.status, tone: "muted" };
            const pillBg =
              meta.tone === "sun"
                ? colors.sunSoft
                : meta.tone === "primary"
                ? colors.primarySoft
                : meta.tone === "danger"
                ? colors.dangerSoft
                : colors.surfaceAlt;
            const pillFg =
              meta.tone === "sun"
                ? colors.sun
                : meta.tone === "primary"
                ? colors.primary
                : meta.tone === "danger"
                ? colors.danger
                : colors.inkMuted;

            return (
              <FadeSlideView key={a.id} delay={Math.min(idx * 35, 180)}>
                <View style={[styles.agendaCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={styles.agendaTop}>
                    {/* Date Badge Tile */}
                    <View style={[styles.dateTile, { backgroundColor: colors.primarySoft }]}>
                      <Text style={{ fontSize: 18, fontWeight: "900", color: colors.primary }}>
                        {d ? String(d.getDate()).padStart(2, "0") : "--"}
                      </Text>
                      <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                        {d ? `TH${d.getMonth() + 1}` : ""}
                      </Text>
                    </View>

                    <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
                      <View style={styles.rowBetween}>
                        <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 15.5, flex: 1 }} numberOfLines={1}>
                          {a.user_display_name || a.client_name || "Khách hàng"}
                        </Text>
                        <View style={[styles.statusBadge, { backgroundColor: pillBg }]}>
                          <Text style={{ color: pillFg, fontWeight: "800", fontSize: 11 }}>
                            {meta.label}
                          </Text>
                        </View>
                      </View>

                      <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Clock size={12.5} color={colors.inkMuted} />
                          <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.textSecondary }}>
                            {d
                              ? d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })
                              : a.scheduled_time || "—"}
                          </Text>
                        </View>
                        <View
                          style={{
                            flexDirection: "row",
                            alignItems: "center",
                            gap: 4,
                            paddingHorizontal: 8,
                            paddingVertical: 3,
                            borderRadius: 999,
                            backgroundColor:
                              a.session_type === "CHAT_FREE"
                                ? colors.primarySoft
                                : a.format === "offline"
                                  ? colors.warmSoft
                                  : colors.coolSoft,
                          }}
                        >
                          {a.format === "offline" && a.session_type !== "CHAT_FREE" ? (
                            <MapPin size={11.5} color={colors.warm} />
                          ) : (
                            <Video
                              size={11.5}
                              color={a.session_type === "CHAT_FREE" ? colors.primary : colors.cool}
                            />
                          )}
                          <Text
                            style={{
                              fontSize: 10.5,
                              fontWeight: "900",
                              color:
                                a.session_type === "CHAT_FREE"
                                  ? colors.primary
                                  : a.format === "offline"
                                    ? colors.warm
                                    : colors.cool,
                            }}
                          >
                            {a.session_type === "CHAT_FREE"
                              ? "Online • Miễn phí 0đ"
                              : a.format === "offline"
                                ? a.price_total && Number(a.price_total) > 0
                                  ? `Offline • ${Number(a.price_total).toLocaleString("vi-VN")}đ`
                                  : "Offline • Trực tiếp có phí"
                                : a.price_total && Number(a.price_total) > 0
                                  ? `Online • ${Number(a.price_total).toLocaleString("vi-VN")}đ`
                                  : "Online • Tham vấn có phí"}
                          </Text>
                        </View>
                        {a.payment_status && a.payment_status !== "NOT_REQUIRED" && (
                          <View
                            style={{
                              paddingHorizontal: 8,
                              paddingVertical: 3,
                              borderRadius: 999,
                              backgroundColor: colors.surfaceAlt,
                            }}
                          >
                            <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
                              {a.payment_status === "HELD_IN_ESCROW"
                                ? "Đang giữ Escrow"
                                : a.payment_status === "RELEASED_TO_EXPERT"
                                  ? "Đã giải ngân"
                                  : a.payment_status === "PENDING_PAYMENT"
                                    ? "Chờ thanh toán"
                                    : a.payment_status === "REFUNDED_TO_USER"
                                      ? "Đã hoàn tiền"
                                      : a.payment_status}
                            </Text>
                          </View>
                        )}
                      </View>

                      {a.location_text ? (
                        <Text
                          style={{ fontSize: 11.5, color: colors.inkMuted, marginTop: 2 }}
                          numberOfLines={2}
                        >
                          {a.format === "offline" ? "Địa điểm: " : "Phòng / Link: "}
                          {a.location_text}
                        </Text>
                      ) : null}
                    </View>
                  </View>

                  {a.reason_topic ? (
                    <View style={[styles.topicBox, { backgroundColor: colors.surfaceAlt }]}>
                      <Text style={{ color: colors.textSecondary, fontSize: 13, lineHeight: 19 }}>
                        Chủ đề: “{a.reason_topic}”
                      </Text>
                    </View>
                  ) : null}

                  {(() => {
                    const isFreeChat = a.session_type === "CHAT_FREE";
                    const isPaid = !isFreeChat;
                    const isLiveOrAccepted = ["confirmed", "accepted", "in_progress"].includes(a.status);
                    const isInProgress = a.status === "in_progress";
                    const isPendingPayment = isPaid && a.payment_status === "PENDING_PAYMENT";
                    const isLegacyManualComplete =
                      isPaid &&
                      ["confirmed", "accepted"].includes(a.status) &&
                      (!a.payment_status || a.payment_status === "NOT_REQUIRED");

                    return (
                      <View style={styles.actionsWrap}>
                        {["requested", "pending"].includes(a.status) && (
                          <>
                            <BouncyPressable
                              onPress={() => actionMut.mutate({ id: a.id, action: "accept" })}
                              style={[styles.actBtn, { flex: 1, backgroundColor: colors.primary }]}
                            >
                              <Check size={15} color="#FFFFFF" />
                              <Text style={styles.actBtnWhite}>Xác nhận</Text>
                            </BouncyPressable>
                            <BouncyPressable
                              onPress={() => actionMut.mutate({ id: a.id, action: "decline" })}
                              style={[styles.actBtn, { flex: 1, backgroundColor: colors.dangerSoft }]}
                            >
                              <X size={15} color={colors.danger} />
                              <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 12.5 }}>
                                Từ chối
                              </Text>
                            </BouncyPressable>
                          </>
                        )}

                        {/* Paid Active Sessions: Single Clear CTA to Session/Escrow Control */}
                        {isPaid && isLiveOrAccepted && (
                          <BouncyPressable
                            onPress={() =>
                              router.push(
                                (isPendingPayment
                                  ? `/features/checkout?appointmentId=${a.id}`
                                  : `/features/session-live?appointmentId=${a.id}`) as any
                              )
                            }
                            style={[styles.actBtn, { backgroundColor: colors.primary }]}
                          >
                            <Clock size={15} color="#FFFFFF" />
                            <Text style={styles.actBtnWhite}>
                              {isPendingPayment
                                ? "Trạng thái Escrow →"
                                : isInProgress
                                  ? "Phiên đang diễn ra →"
                                  : "Vào phiên & Đồng hồ →"}
                            </Text>
                          </BouncyPressable>
                        )}

                        {isLegacyManualComplete && (
                          <BouncyPressable
                            onPress={() => actionMut.mutate({ id: a.id, action: "complete" })}
                            style={[styles.actBtn, { backgroundColor: colors.warmSoft }]}
                          >
                            <CheckCircle2 size={15} color={colors.warm} />
                            <Text style={{ color: colors.warm, fontWeight: "800", fontSize: 12 }}>
                              Hoàn tất
                            </Text>
                          </BouncyPressable>
                        )}

                        {/* Unified 1-1 Chat (Primary CTA for CHAT_FREE) & Notes */}
                        {["confirmed", "accepted", "in_progress", "completed"].includes(a.status) && (
                          <>
                            <BouncyPressable
                              onPress={() => router.push(`/consultation/${a.id}` as any)}
                              style={[
                                styles.actBtn,
                                {
                                  backgroundColor:
                                    isFreeChat && isLiveOrAccepted
                                      ? colors.primary
                                      : colors.primarySoft,
                                },
                              ]}
                            >
                              <MessageSquare
                                size={15}
                                color={isFreeChat && isLiveOrAccepted ? "#FFFFFF" : colors.primary}
                              />
                              <Text
                                style={{
                                  color: isFreeChat && isLiveOrAccepted ? "#FFFFFF" : colors.primary,
                                  fontWeight: "800",
                                  fontSize: 12.5,
                                }}
                              >
                                {isFreeChat && isLiveOrAccepted
                                  ? "Mở phòng Chat 1-1 →"
                                  : a.status === "completed"
                                    ? "Lịch sử Chat"
                                    : "Chat 1-1"}
                              </Text>
                            </BouncyPressable>

                            <BouncyPressable
                              onPress={() => void openNotesModal(a)}
                              style={[styles.actBtn, { backgroundColor: colors.surfaceAlt }]}
                            >
                              <FileEdit size={15} color={colors.ink} />
                              <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 12.5 }}>
                                Ghi chú
                              </Text>
                            </BouncyPressable>
                          </>
                        )}

                        {["requested", "pending", "accepted", "confirmed"].includes(a.status) && (
                          <BouncyPressable
                            onPress={() => {
                              setCancelAppt(a);
                              setCancelReason("");
                            }}
                            style={[styles.actBtn, { backgroundColor: colors.dangerSoft }]}
                          >
                            <X size={15} color={colors.danger} />
                            <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 12.5 }}>
                              Hủy lịch (12h)
                            </Text>
                          </BouncyPressable>
                        )}
                      </View>
                    );
                  })()}
                </View>
              </FadeSlideView>
            );
          })
        )}
      </ScrollView>

      {/* Appointment Cancel Modal (12h notice + AI-graded reason) */}
      <Modal visible={Boolean(cancelAppt)} animationType="slide" transparent onRequestClose={() => setCancelAppt(null)}>
        <KeyboardAvoidingView
          style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View
            style={{
              backgroundColor: colors.card,
              borderTopLeftRadius: 24,
              borderTopRightRadius: 24,
              padding: 20,
              gap: 12,
            }}
          >
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ fontSize: 16, fontWeight: "900", color: colors.danger }}>
                Hủy lịch hẹn với khách hàng
              </Text>
              <Pressable onPress={() => setCancelAppt(null)}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>
            <Text style={{ fontSize: 12.5, color: colors.inkMuted, lineHeight: 18 }}>
              Lưu ý: Chuyên gia cần hủy trước giờ hẹn tối thiểu 12 giờ và nêu rõ lý do (tối thiểu 10 ký tự). AI sẽ kiểm định chất lượng lý do hủy để đảm bảo quyền lợi khách hàng.
            </Text>
            <TextInput
              value={cancelReason}
              onChangeText={setCancelReason}
              multiline
              numberOfLines={3}
              placeholder="Nhập lý do hủy lịch rõ ràng để thông báo tới khách hàng..."
              placeholderTextColor={colors.inkMuted}
              style={{
                minHeight: 84,
                borderRadius: 14,
                borderWidth: 1.5,
                borderColor: colors.danger,
                backgroundColor: colors.surfaceAlt,
                padding: 12,
                color: colors.ink,
                fontSize: 13.5,
                textAlignVertical: "top",
              }}
            />
            <View style={{ flexDirection: "row", gap: 10 }}>
              <BouncyPressable
                onPress={() => setCancelAppt(null)}
                style={[styles.actBtn, { flex: 1, backgroundColor: colors.surfaceAlt, justifyContent: "center" }]}
              >
                <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 13.5 }}>Giữ lịch</Text>
              </BouncyPressable>
              <BouncyPressable
                disabled={actionMut.isPending}
                onPress={() => {
                  if (cancelReason.trim().length < 10) {
                    Alert.alert("Thiếu lý do", "Vui lòng nhập lý do hủy rõ ràng (tối thiểu 10 ký tự).");
                    return;
                  }
                  actionMut.mutate({ id: cancelAppt.id, action: "cancel", reason: cancelReason.trim() });
                }}
                style={[styles.actBtn, { flex: 1, backgroundColor: colors.danger, justifyContent: "center" }]}
              >
                {actionMut.isPending ? (
                  <ActivityIndicator color="#FFFFFF" size="small" />
                ) : (
                  <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 }}>Xác nhận hủy</Text>
                )}
              </BouncyPressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Appointment Notes Modal */}
      <Modal visible={Boolean(noteAppt)} animationType="slide" transparent onRequestClose={() => setNoteAppt(null)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.modalBackdrop}
        >
          <View style={[styles.modalCard, { backgroundColor: colors.card, maxHeight: "88%" }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
              <View style={styles.rowBetween}>
                <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]}>
                  Tóm tắt & Ghi chú buổi hẹn
                </Text>
                <Pressable onPress={() => setNoteAppt(null)}>
                  <X size={22} color={colors.inkMuted} />
                </Pressable>
              </View>

              <Text style={[styles.lbl, { color: colors.inkMuted }]}>
                Tóm tắt chia sẻ cho khách hàng
              </Text>
              <TextInput
                value={summaryShareable}
                onChangeText={setSummaryShareable}
                placeholder="Khách hàng có thể xem lại phần tóm tắt này..."
                placeholderTextColor={colors.inkMuted}
                multiline
                style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />

              <Text style={[styles.lbl, { color: colors.inkMuted }]}>
                Ghi chú lâm sàng riêng tư (Mã hóa)
              </Text>
              <TextInput
                value={privateNotes}
                onChangeText={setPrivateNotes}
                placeholder="Chỉ mình bạn xem được ghi chú này..."
                placeholderTextColor={colors.inkMuted}
                multiline
                style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />

              <Text style={[styles.lbl, { color: colors.inkMuted }]}>Đề xuất theo dõi</Text>
              <TextInput
                value={followUp}
                onChangeText={setFollowUp}
                placeholder="VD: Duy trì bài thở 4-4-6 mỗi tối..."
                placeholderTextColor={colors.inkMuted}
                style={[styles.input, { minHeight: 46, backgroundColor: colors.surfaceAlt, color: colors.ink }]}
              />

              <BouncyPressable
                disabled={saveNotesMut.isPending}
                onPress={() => saveNotesMut.mutate()}
                style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              >
                {saveNotesMut.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>
                    Lưu ghi chú buổi tham vấn
                  </Text>
                )}
              </BouncyPressable>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 136, gap: 14 },
  topHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
  roleLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  heading: { fontSize: 22, fontWeight: "900", marginTop: 1 },
  switchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 9,
    borderRadius: 999,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bellDot: {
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
  bellDotText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  kpiRow: { flexDirection: "row", gap: 10 },
  kpiCard: {
    flex: 1,
    paddingVertical: 14,
    paddingHorizontal: 8,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    gap: 4,
  },
  kpiDot: { width: 32, height: 32, borderRadius: 12, alignItems: "center", justifyContent: "center" },
  kpiVal: { fontSize: 22, fontWeight: "900" },
  kpiLbl: { fontSize: 11.5, fontWeight: "700" },
  segRow: { flexDirection: "row", padding: 4, borderRadius: 18, gap: 4 },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 14, alignItems: "center" },
  emptyCard: {
    padding: 24,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: "center",
    gap: 10,
    marginTop: 6,
  },
  emptyIcon: { width: 56, height: 56, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  emptyCta: { paddingHorizontal: 18, paddingVertical: 11, borderRadius: 14, marginTop: 4 },
  agendaCard: { padding: 15, borderRadius: 22, borderWidth: 1, gap: 11 },
  agendaTop: { flexDirection: "row", alignItems: "center", gap: 12 },
  dateTile: {
    width: 50,
    height: 54,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  topicBox: { padding: 11, borderRadius: 14 },
  actionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  actBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 5,
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 14,
  },
  actBtnWhite: { color: "#FFFFFF", fontWeight: "800", fontSize: 12.5 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32, gap: 10 },
  modalTitle: { fontSize: 18, fontWeight: "900" },
  lbl: { fontSize: 12.5, fontWeight: "700", marginTop: 2 },
  input: {
    borderRadius: 14,
    padding: 12,
    minHeight: 74,
    textAlignVertical: "top",
    fontSize: 14,
  },
  saveBtn: { height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center", marginTop: 6 },
});
