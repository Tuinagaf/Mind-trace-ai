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
import { useLocalSearchParams, useRouter } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  MapPin,
  QrCode,
  ShieldCheck,
  Video,
  Wallet,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useResponsive } from "@/utils/responsive";

function getSessionTypeVi(sessionType?: string, format?: string): string {
  if (sessionType === "CHAT_FREE") return "Hỗ trợ nhắn tin (Miễn phí 0đ)";
  if (sessionType === "CALL_PAID") return "Gọi điện tham vấn (Có phí)";
  if (format === "offline") return "Tham vấn trực tiếp Offline (Có phí)";
  if (format === "online") return "Tham vấn trực tuyến Online (Có phí)";
  return "Tham vấn 1-1 (Có phí)";
}

const PAYMENT_STATUS_VI: Record<string, string> = {
  NOT_REQUIRED: "Miễn phí (0đ)",
  PENDING_PAYMENT: "Chờ thanh toán",
  HELD_IN_ESCROW: "Đang tạm giữ an toàn (Escrow)",
  RELEASED_TO_EXPERT: "Đã giải ngân cho chuyên gia",
  REFUNDED_TO_USER: "Đã hoàn tiền cho người dùng",
  DISPUTED: "Đang đóng băng (Tranh chấp)",
};

function fmtVnd(n?: number | null): string {
  return `${Math.round(Number(n || 0)).toLocaleString("vi-VN")} VNĐ`;
}

function fmtTime(iso?: string | null): string {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("vi-VN", {
      hour: "2-digit",
      minute: "2-digit",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
}

export default function CheckoutEscrowScreen() {
  const params = useLocalSearchParams<{ appointmentId?: string; mode?: string }>();
  const appointmentId = params.appointmentId || "";
  const isDebtMode = params.mode === "debt" || !appointmentId;

  const { colors } = useTheme();
  const r = useResponsive();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [payMethod, setPayMethod] = useState<"VIETQR_DEMO" | "DEMO_WALLET" | "CARD_DEMO">("VIETQR_DEMO");
  const [busy, setBusy] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeType, setDisputeType] = useState("CHECKIN_NO_SHOW");
  const [disputeReason, setDisputeReason] = useState("");

  const billingQ = useQuery({
    queryKey: ["mobile", "billing", "status"],
    queryFn: () => api.get<any>("/appointments/billing/status"),
  });

  const escrowQ = useQuery({
    queryKey: ["mobile", "escrow", appointmentId],
    enabled: Boolean(appointmentId && !isDebtMode),
    queryFn: () => api.get<any>(`/appointments/${appointmentId}/escrow`),
  });

  const refreshAll = async () => {
    setManualRefreshing(true);
    try {
      await Promise.all([
        billingQ.refetch(),
        appointmentId && !isDebtMode ? escrowQ.refetch() : Promise.resolve(),
      ]);
    } finally {
      setManualRefreshing(false);
    }
  };

  const handlePayEscrow = async () => {
    if (!appointmentId) return;
    setBusy(true);
    try {
      await api.post(`/appointments/${appointmentId}/pay`, { payment_method: payMethod });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Promise.all([
        escrowQ.refetch(),
        billingQ.refetch(),
        qc.invalidateQueries({ queryKey: ["my-appointments"] }),
      ]);
      showToast({
        title: "Đã tạm giữ tiền an toàn (Escrow)!",
        body: "Tiền sẽ chỉ giải ngân khi cả bạn và chuyên gia bấm 'Tôi đã tham gia'.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Thanh toán thất bại", e?.message || "Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const handleCheckIn = async () => {
    if (!appointmentId) return;
    setBusy(true);
    try {
      const updated = await api.post<any>(`/appointments/${appointmentId}/check-in`, {});
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Promise.all([
        escrowQ.refetch(),
        qc.invalidateQueries({ queryKey: ["my-appointments"] }),
        qc.invalidateQueries({ queryKey: ["pro-appointments"] }),
        qc.invalidateQueries({ queryKey: ["pro-wallet"] }),
      ]);
      showToast({
        title: updated?.both_checked_in
          ? "Đã xác nhận đủ 2 phía & giải ngân!"
          : "Đã ghi nhận bạn tham gia!",
        body: updated?.both_checked_in
          ? "Khoản tiền Escrow đã được chuyển an toàn cho chuyên gia."
          : "Hệ thống đang chờ bên còn lại bấm 'Tôi đã tham gia'.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Chưa thể xác nhận", e?.message || "Chưa đến cửa sổ Check-in.");
    } finally {
      setBusy(false);
    }
  };

  const handlePayOvertime = async (invoiceId: string) => {
    setBusy(true);
    try {
      await api.post(`/appointments/overtime/${invoiceId}/pay`, { payment_method: payMethod });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await Promise.all([
        billingQ.refetch(),
        qc.invalidateQueries({ queryKey: ["mobile", "billing"] }),
      ]);
      showToast({
        title: "Đã tất toán phí quá giờ!",
        body: "Quyền đặt lịch mới của bạn đã được mở khóa ngay lập tức.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Lỗi thanh toán", e?.message || "Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDispute = async () => {
    if (!appointmentId || disputeReason.trim().length < 10) {
      Alert.alert("Thiếu thông tin", "Vui lòng mô tả lý do tối thiểu 10 ký tự.");
      return;
    }
    setBusy(true);
    try {
      await api.post(`/appointments/${appointmentId}/disputes`, {
        dispute_type: disputeType,
        reason: disputeReason.trim(),
      });
      setDisputeOpen(false);
      setDisputeReason("");
      await escrowQ.refetch();
      showToast({
        title: "Đã gửi khiếu nại lên Quản trị viên",
        body: "Khoản tiền Escrow (nếu đang giữ) đã được tạm đóng băng để xem xét.",
        variant: "info",
      });
    } catch (e: any) {
      Alert.alert("Không gửi được khiếu nại", e?.message || "Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const billing = billingQ.data;
  const detail = escrowQ.data;
  const unpaidInvoices: any[] = billing?.unpaid_invoices || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScreenHeader
        title={isDebtMode ? "Thanh toán Công nợ" : "Thanh toán & Escrow"}
        subtitle="Giữ tiền an toàn & Xác nhận tham gia 2 phía"
      />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: r.hPad, paddingBottom: 40, gap: 14 }}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={manualRefreshing}
            onRefresh={() => void refreshAll()}
            tintColor={colors.primary}
          />
        }
      >
        {/* Overdue Debt Banner / List */}
        {unpaidInvoices.length > 0 && (
          <FadeSlideView>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.card, borderColor: colors.warm, borderWidth: 1.5, padding: r.cardPad },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <AlertTriangle size={18} color={colors.warm} />
                <Text style={{ fontSize: r.fs(15), fontWeight: "900", color: colors.ink, flex: 1 }}>
                  Công nợ quá giờ: {fmtVnd(billing?.total_overdue_vnd)}
                </Text>
              </View>
              <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, lineHeight: 18 }}>
                Tất toán khoản phí phát sinh để mở khóa đặt lịch hẹn mới.
              </Text>
              {unpaidInvoices.map((inv) => (
                <View
                  key={inv.id}
                  style={{
                    padding: 12,
                    borderRadius: 14,
                    backgroundColor: colors.surfaceAlt,
                    gap: 8,
                  }}
                >
                  <Text style={{ fontSize: r.fs(13.5), fontWeight: "800", color: colors.ink }}>
                    Phí phát sinh ({inv.billable_minutes} phút) — {fmtVnd(inv.final_amount_vnd)}
                  </Text>
                  <BouncyPressable
                    disabled={busy}
                    onPress={() => void handlePayOvertime(inv.id)}
                    style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: r.fs(13.5) }}>
                      Thanh toán ngay ({fmtVnd(inv.final_amount_vnd)})
                    </Text>
                  </BouncyPressable>
                </View>
              ))}
            </View>
          </FadeSlideView>
        )}

        {isDebtMode && unpaidInvoices.length === 0 && !billingQ.isLoading && (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, alignItems: "center", padding: 24 }]}>
            <CheckCircle2 size={32} color={colors.primary} />
            <Text style={{ fontSize: 15.5, fontWeight: "800", color: colors.ink, marginTop: 6 }}>
              Tài khoản không có công nợ quá giờ
            </Text>
            <BouncyPressable
              onPress={() => router.back()}
              style={[styles.primaryBtn, { backgroundColor: colors.primary, marginTop: 10, paddingHorizontal: 20 }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 }}>Quay lại đặt lịch</Text>
            </BouncyPressable>
          </View>
        )}

        {/* Appointment Escrow Detail */}
        {!isDebtMode && escrowQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : detail ? (
          <>
            {/* Summary Card */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: r.cardPad }]}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                <View
                  style={[
                    styles.pill,
                    {
                      backgroundColor:
                        detail.session_type === "CHAT_FREE"
                          ? colors.primarySoft
                          : detail.format === "offline"
                            ? colors.warmSoft
                            : colors.coolSoft,
                    },
                  ]}
                >
                  {detail.format === "offline" && detail.session_type !== "CHAT_FREE" ? (
                    <MapPin size={12} color={colors.warm} />
                  ) : (
                    <Video
                      size={12}
                      color={detail.session_type === "CHAT_FREE" ? colors.primary : colors.cool}
                    />
                  )}
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "900",
                      color:
                        detail.session_type === "CHAT_FREE"
                          ? colors.primary
                          : detail.format === "offline"
                            ? colors.warm
                            : colors.cool,
                    }}
                  >
                    {getSessionTypeVi(detail.session_type, detail.format)}
                  </Text>
                </View>
              </View>

              <Text style={{ fontSize: r.fs(17.5), fontWeight: "900", color: colors.ink }}>
                {detail.professional_title}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                <Clock size={14} color={colors.inkMuted} />
                <Text style={{ fontSize: r.fs(13), color: colors.inkMuted, flex: 1 }}>
                  {fmtTime(detail.scheduled_at)} • {detail.duration_minutes_total || 30} phút
                </Text>
              </View>

              {/* Prominent Online vs Offline Guidance Box */}
              <View
                style={{
                  padding: 11,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: detail.format === "offline" ? colors.warm : colors.cool,
                  backgroundColor: detail.format === "offline" ? colors.warmSoft : colors.coolSoft,
                  gap: 4,
                }}
              >
                <Text
                  style={{
                    fontSize: r.fs(12.5),
                    fontWeight: "900",
                    color: detail.format === "offline" ? colors.warm : colors.cool,
                  }}
                >
                  {detail.format === "offline"
                    ? "Hình thức: Gặp mặt trực tiếp (Offline)"
                    : "Hình thức: Tham vấn trực tuyến (Online)"}
                </Text>
                <Text style={{ fontSize: r.fs(11.5), color: colors.ink, lineHeight: 17 }}>
                  {detail.format === "offline"
                    ? "Buổi tham vấn diễn ra gặp mặt trực tiếp tại phòng khám / địa điểm chuyên gia xác nhận."
                    : "Buổi tham vấn diễn ra trực tuyến qua phòng nhắn tin 1-1 / liên kết trực tuyến trên Mind Trace."}
                </Text>
                {detail.location_text ? (
                  <Text style={{ fontSize: r.fs(11.5), fontWeight: "800", color: colors.ink }}>
                    {detail.format === "offline" ? "Địa điểm: " : "Phòng / Link: "}
                    {detail.location_text}
                  </Text>
                ) : null}
              </View>

              <View
                style={{
                  padding: 12,
                  borderRadius: 16,
                  backgroundColor: colors.surfaceAlt,
                  flexDirection: "row",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                }}
              >
                <View>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>CHI PHÍ</Text>
                  <Text style={{ fontSize: r.fs(19), fontWeight: "900", color: colors.primary }}>
                    {detail.price_vnd === 0 ? "Miễn phí (0đ)" : fmtVnd(detail.price_vnd)}
                  </Text>
                </View>
                <View style={[styles.pill, { backgroundColor: colors.card, borderWidth: 1, borderColor: colors.border }]}>
                  <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.ink }}>
                    {PAYMENT_STATUS_VI[detail.payment_status] || detail.payment_status}
                  </Text>
                </View>
              </View>
            </View>

            {/* Step 1: Checkout if PENDING_PAYMENT */}
            {detail.payment_status === "PENDING_PAYMENT" && detail.viewer_role === "user" && (
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.primary, borderWidth: 1.5, padding: r.cardPad },
                ]}
              >
                <Text style={{ fontSize: r.fs(15), fontWeight: "900", color: colors.ink }}>
                  Thanh toán tạm giữ Escrow (Demo)
                </Text>
                <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, lineHeight: 18 }}>
                  Tiền được hệ thống tạm giữ an toàn (HELD_IN_ESCROW) và chỉ giải ngân khi cả hai xác nhận tham gia.
                </Text>

                <View style={{ gap: 8 }}>
                  {(
                    [
                      { k: "VIETQR_DEMO", label: "VietQR (Mô phỏng)", icon: QrCode },
                      { k: "DEMO_WALLET", label: "Ví Mind Trace (Demo)", icon: Wallet },
                      { k: "CARD_DEMO", label: "Thẻ nội địa / Visa (Demo)", icon: CreditCard },
                    ] as const
                  ).map((m) => {
                    const Icon = m.icon;
                    const active = payMethod === m.k;
                    return (
                      <BouncyPressable
                        key={m.k}
                        onPress={() => {
                          void Haptics.selectionAsync();
                          setPayMethod(m.k);
                        }}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 10,
                          padding: 12,
                          borderRadius: 14,
                          borderWidth: 1.5,
                          borderColor: active ? colors.primary : colors.border,
                          backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                        }}
                      >
                        <Icon size={17} color={active ? colors.primary : colors.inkMuted} />
                        <Text style={{ fontSize: r.fs(13.5), fontWeight: "800", color: active ? colors.primary : colors.ink }}>
                          {m.label}
                        </Text>
                      </BouncyPressable>
                    );
                  })}
                </View>

                <BouncyPressable
                  disabled={busy}
                  onPress={() => void handlePayEscrow()}
                  style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                >
                  {busy ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: r.fs(14) }}>
                      Xác nhận thanh toán {fmtVnd(detail.price_vnd)}
                    </Text>
                  )}
                </BouncyPressable>
              </View>
            )}

            {/* Step 2: 2-Way Check-In ("Tôi đã tham gia") */}
            <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: r.cardPad }]}>
              <Text style={{ fontSize: r.fs(15), fontWeight: "900", color: colors.ink }}>
                Xác nhận tham gia 2 phía (Check-in)
              </Text>
              <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, lineHeight: 18 }}>
                Cửa sổ mở từ {fmtTime(detail.checkin_window?.opens_at)} đến {fmtTime(detail.checkin_window?.closes_at)}.
              </Text>

              <View style={{ gap: 8 }}>
                <View style={{ padding: 11, borderRadius: 13, backgroundColor: colors.surfaceAlt }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>NGƯỜI DÙNG</Text>
                  <Text style={{ fontSize: r.fs(13), fontWeight: "800", color: detail.user_checked_in_at ? colors.primary : colors.ink, marginTop: 2 }}>
                    {detail.user_checked_in_at ? `✓ Đã xác nhận (${fmtTime(detail.user_checked_in_at)})` : "Chưa bấm xác nhận"}
                  </Text>
                </View>
                <View style={{ padding: 11, borderRadius: 13, backgroundColor: colors.surfaceAlt }}>
                  <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>CHUYÊN GIA</Text>
                  <Text style={{ fontSize: r.fs(13), fontWeight: "800", color: detail.expert_checked_in_at ? colors.primary : colors.ink, marginTop: 2 }}>
                    {detail.expert_checked_in_at ? `✓ Đã xác nhận (${fmtTime(detail.expert_checked_in_at)})` : "Chưa bấm xác nhận"}
                  </Text>
                </View>
              </View>

              <BouncyPressable
                disabled={
                  busy ||
                  Boolean(detail.checkin_window?.already_checked_in) ||
                  !detail.checkin_window?.can_checkin_now
                }
                onPress={() => void handleCheckIn()}
                style={[
                  styles.primaryBtn,
                  {
                    backgroundColor:
                      detail.checkin_window?.already_checked_in || !detail.checkin_window?.can_checkin_now
                        ? colors.surfaceAlt
                        : colors.primary,
                  },
                ]}
              >
                <CheckCircle2
                  size={17}
                  color={
                    detail.checkin_window?.already_checked_in || !detail.checkin_window?.can_checkin_now
                      ? colors.inkMuted
                      : "#FFFFFF"
                  }
                />
                <Text
                  style={{
                    color:
                      detail.checkin_window?.already_checked_in || !detail.checkin_window?.can_checkin_now
                        ? colors.inkMuted
                        : "#FFFFFF",
                    fontWeight: "900",
                    fontSize: r.fs(14),
                  }}
                >
                  {detail.checkin_window?.already_checked_in
                    ? "Bạn đã xác nhận tham gia ✓"
                    : detail.checkin_window?.can_checkin_now
                    ? "Tôi đã tham gia"
                    : "Chưa đến cửa sổ Check-in"}
                </Text>
              </BouncyPressable>

              <BouncyPressable
                onPress={() =>
                  router.push(`/features/session-live?appointmentId=${detail.appointment_id}` as any)
                }
                style={[styles.primaryBtn, { backgroundColor: colors.cool }]}
              >
                <Clock size={17} color="#FFFFFF" />
                <Text style={{ fontSize: r.fs(13.5), fontWeight: "900", color: "#FFFFFF", flexShrink: 1, textAlign: "center" }}>
                  Vào phiên trực tiếp &amp; Đồng hồ đếm giờ →
                </Text>
              </BouncyPressable>

              <BouncyPressable
                onPress={() => setDisputeOpen(true)}
                style={[styles.secondaryBtn, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}
              >
                <Text style={{ fontSize: r.fs(13), fontWeight: "800", color: colors.ink }}>
                  Gửi khiếu nại / Tranh chấp Escrow
                </Text>
              </BouncyPressable>
            </View>

            {/* Ledger History */}
            {(detail.transactions || []).length > 0 && (
              <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: r.cardPad }]}>
                <Text style={{ fontSize: r.fs(14.5), fontWeight: "900", color: colors.ink }}>
                  Lịch sử sổ cái Escrow
                </Text>
                {(detail.transactions || []).map((tx: any) => (
                  <View
                    key={tx.id}
                    style={{
                      padding: 11,
                      borderRadius: 13,
                      backgroundColor: colors.surfaceAlt,
                      gap: 3,
                    }}
                  >
                    <View style={{ flexDirection: "row", justifyContent: "space-between", gap: 8 }}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: colors.ink, flex: 1 }}>
                        {({
                          ESCROW_HOLD: "Tạm giữ Escrow",
                          ESCROW_RELEASE: "Giải ngân chuyên gia",
                          ESCROW_REFUND: "Hoàn tiền khách hàng",
                          OVERTIME_PAYMENT: "Thanh toán phí quá giờ",
                          DISPUTE_SPLIT: "Phân chia tranh chấp",
                        } as Record<string, string>)[tx.tx_type] || tx.tx_type}
                      </Text>
                      <Text style={{ fontSize: 12.5, fontWeight: "900", color: colors.primary, flexShrink: 0 }}>
                        {fmtVnd(tx.amount_vnd)}
                      </Text>
                    </View>
                    {tx.note ? <Text style={{ fontSize: 11.5, color: colors.inkMuted }}>{tx.note}</Text> : null}
                  </View>
                ))}
              </View>
            )}
          </>
        ) : null}
      </ScrollView>

      {/* Open Dispute Modal */}
      <Modal visible={disputeOpen} transparent animationType="slide" onRequestClose={() => setDisputeOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          style={styles.backdrop}
        >
          <View style={[styles.sheet, { backgroundColor: colors.card, padding: r.isCompact ? 16 : 20, maxHeight: "88%" }]}>
            <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: 12 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <Text style={{ fontSize: r.fs(17), fontWeight: "900", color: colors.ink, flex: 1 }}>
                  Mở khiếu nại tranh chấp
                </Text>
                <Pressable onPress={() => setDisputeOpen(false)}>
                  <X size={20} color={colors.inkMuted} />
                </Pressable>
              </View>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                {[
                  { k: "CHECKIN_NO_SHOW", l: "Check-in / Vắng mặt" },
                  { k: "ESCROW_SETTLEMENT", l: "Hoàn / Giữ tiền" },
                  { k: "OVERTIME_DISPUTE", l: "Phí quá giờ" },
                ].map((opt) => (
                  <BouncyPressable
                    key={opt.k}
                    onPress={() => setDisputeType(opt.k)}
                    style={[
                      styles.pill,
                      { backgroundColor: disputeType === opt.k ? colors.primary : colors.surfaceAlt },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "800", color: disputeType === opt.k ? "#FFFFFF" : colors.ink }}>
                      {opt.l}
                    </Text>
                  </BouncyPressable>
                ))}
              </View>
              <TextInput
                value={disputeReason}
                onChangeText={setDisputeReason}
                multiline
                placeholder="Mô tả sự cố (tối thiểu 10 ký tự)..."
                placeholderTextColor={colors.inkMuted}
                style={{
                  minHeight: 90,
                  borderRadius: 14,
                  borderWidth: 1,
                  borderColor: colors.border,
                  backgroundColor: colors.surfaceAlt,
                  color: colors.ink,
                  padding: 12,
                  textAlignVertical: "top",
                }}
              />
              <BouncyPressable
                disabled={busy}
                onPress={() => void handleSubmitDispute()}
                style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 14 }}>Gửi lên Quản trị viên</Text>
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
  card: {
    borderRadius: 22,
    borderWidth: 1,
    gap: 11,
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderRadius: 15,
  },
  secondaryBtn: {
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(10,18,16,0.58)",
    justifyContent: "flex-end",
  },
  sheet: {
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    gap: 12,
  },
});
