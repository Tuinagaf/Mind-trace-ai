import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  Modal,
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
  MapPin,
  MessageSquare,
  PlayCircle,
  ShieldCheck,
  StopCircle,
  Timer,
  Video,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useResponsive } from "@/utils/responsive";

function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}

function fmtVnd(n?: number | null): string {
  return `${Math.round(Number(n || 0)).toLocaleString("vi-VN")} VNĐ`;
}

export default function LiveSessionScreen() {
  const params = useLocalSearchParams<{ appointmentId?: string }>();
  const appointmentId = params.appointmentId || "";

  const { colors } = useTheme();
  const r = useResponsive();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [isAppActive, setIsAppActive] = useState(true);
  const [timeUpModalOpen, setTimeUpModalOpen] = useState(false);
  const [timeUpDismissed, setTimeUpDismissed] = useState(false);
  const [customAmount, setCustomAmount] = useState("");

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setIsAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  const sessionQ = useQuery({
    queryKey: ["mobile", "session-live", appointmentId],
    enabled: Boolean(appointmentId),
    refetchInterval: isAppActive && Boolean(appointmentId) ? 6000 : false,
    queryFn: () => api.get<any>(`/appointments/${appointmentId}/session`),
  });

  const snap = sessionQ.data;
  const snapReceivedAtMs = sessionQ.dataUpdatedAt || Date.now();

  useEffect(() => {
    if (snap?.overtime_quote?.suggested_amount_vnd && !customAmount) {
      setCustomAmount(String(snap.overtime_quote.suggested_amount_vnd));
    }
  }, [snap?.overtime_quote?.suggested_amount_vnd]);

  // Smooth 1s local UI ticker synced to server_now_utc
  useEffect(() => {
    if (!snap?.is_started || snap?.is_ended) return;
    const id = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [snap?.is_started, snap?.is_ended]);

  // 20s server-authoritative heartbeat while ONLINE session is live (skip for Offline in-person meetings)
  useEffect(() => {
    if (
      !appointmentId ||
      !snap?.is_started ||
      snap?.is_ended ||
      snap?.delivery_mode === "offline" ||
      !isAppActive
    ) {
      return;
    }
    const id = setInterval(() => {
      void api
        .post<any>(`/appointments/${appointmentId}/session/heartbeat`, {})
        .then((next) => {
          qc.setQueryData(["mobile", "session-live", appointmentId], next);
        })
        .catch(() => {});
    }, 20000);
    return () => clearInterval(id);
  }, [appointmentId, snap?.is_started, snap?.is_ended, snap?.delivery_mode, isAppActive, qc]);

  const liveClock = (() => {
    if (!snap) return { elapsed: 0, remaining: 0, overtime: 0, isTimeUp: false };
    const deltaSec =
      snap.is_started && !snap.is_ended
        ? Math.max(0, Math.floor((nowTickMs - snapReceivedAtMs) / 1000))
        : 0;
    const elapsed = Number(snap.elapsed_seconds || 0) + deltaSec;
    const dur = Number(snap.duration_seconds || 1800);
    const remaining = Math.max(0, dur - elapsed);
    const overtime = Math.max(Number(snap.overtime_seconds || 0), Math.max(0, elapsed - dur));
    return { elapsed, remaining, overtime, isTimeUp: Boolean(snap.is_started && remaining === 0) };
  })();

  useEffect(() => {
    if (liveClock.isTimeUp && !snap?.is_ended && !timeUpDismissed) {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {});
      setTimeUpModalOpen(true);
    }
  }, [liveClock.isTimeUp, snap?.is_ended, timeUpDismissed]);

  const handleStart = async () => {
    if (!appointmentId) return;
    setBusy(true);
    try {
      const next = await api.post<any>(`/appointments/${appointmentId}/session/start`, {});
      qc.setQueryData(["mobile", "session-live", appointmentId], next);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast({
        title: next?.both_joined
          ? "Phiên tham vấn đã bắt đầu!"
          : "Đã xác nhận bạn sẵn sàng!",
        body: next?.both_joined
          ? "Đồng hồ đang chạy và Escrow đã giải ngân an toàn."
          : "Đồng hồ sẽ tự động chạy khi bên còn lại cũng bấm Bắt đầu.",
        variant: "success",
      });
      void qc.invalidateQueries({ queryKey: ["mobile", "escrow", appointmentId] });
      void qc.invalidateQueries({ queryKey: ["pro-appointments"] });
      void qc.invalidateQueries({ queryKey: ["my-appointments"] });
    } catch (e: any) {
      Alert.alert("Chưa thể bắt đầu", e?.message || "Vui lòng kiểm tra trạng thái thanh toán.");
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    if (!appointmentId) return;
    setBusy(true);
    try {
      const next = await api.post<any>(`/appointments/${appointmentId}/session/end`, {});
      qc.setQueryData(["mobile", "session-live", appointmentId], next);
      if (next?.overtime_quote?.suggested_amount_vnd) {
        setCustomAmount(String(next.overtime_quote.suggested_amount_vnd));
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast({
        title: "Đã kết thúc phiên tham vấn",
        body: "Thời lượng thực tế đã được chốt trên máy chủ.",
        variant: "success",
      });
      void qc.invalidateQueries({ queryKey: ["pro-appointments"] });
      void qc.invalidateQueries({ queryKey: ["my-appointments"] });
    } catch (e: any) {
      Alert.alert("Không thể kết thúc", e?.message || "Vui lòng thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const handleDecideOvertime = async (action: "CHARGE" | "WAIVE") => {
    if (!appointmentId) return;
    setBusy(true);
    try {
      const parsed = Number((customAmount || "").replace(/[^\d]/g, ""));
      const next = await api.post<any>(`/appointments/${appointmentId}/overtime/decide`, {
        action,
        ...(action === "CHARGE" && parsed > 0 ? { final_amount_vnd: parsed } : {}),
      });
      qc.setQueryData(["mobile", "session-live", appointmentId], next);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      showToast({
        title:
          action === "CHARGE"
            ? "Đã phát hành hóa đơn quá giờ"
            : "Đã xác nhận không tính phí dư",
        body:
          action === "CHARGE"
            ? "Người dùng sẽ nhận được thông báo thanh toán ngay."
            : "Phiên đóng lại ở trạng thái COMPLETED_NO_OVERTIME.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Không thể chốt phí", e?.message || "Vui lòng kiểm tra lại số tiền.");
    } finally {
      setBusy(false);
    }
  };

  const alreadyJoinedByMe =
    (snap?.viewer_role === "user" && Boolean(snap?.user_joined_session_at)) ||
    (snap?.viewer_role === "professional" && Boolean(snap?.expert_joined_session_at));

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScreenHeader
        title="Phiên tham vấn & Đồng hồ"
        subtitle={
          snap?.delivery_mode === "offline"
            ? "Offline • Gặp trực tiếp (Tính giờ 2 phía)"
            : "Online • Đồng bộ chuẩn UTC"
        }
      />

      <ScrollView
        contentContainerStyle={{ padding: r.hPad, paddingBottom: 42, gap: 14 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={async () => {
              setRefreshing(true);
              try {
                await sessionQ.refetch();
              } finally {
                setRefreshing(false);
              }
            }}
            tintColor={colors.primary}
          />
        }
      >
        {sessionQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : !snap ? (
          <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border, padding: r.cardPad }]}>
            <Text style={{ fontSize: r.fs(14.5), fontWeight: "800", color: colors.ink }}>
              Không tìm thấy dữ liệu phiên tham vấn
            </Text>
          </View>
        ) : (
          <FadeSlideView>
            <View style={{ gap: 14 }}>
              {/* Explicit Offline vs Online Format Banner */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor:
                      snap.delivery_mode === "offline" ? colors.warmSoft : colors.coolSoft,
                    borderColor:
                      snap.delivery_mode === "offline" ? colors.warm : colors.cool,
                    padding: 13,
                    gap: 4,
                  },
                ]}
              >
                <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  {snap.delivery_mode === "offline" ? (
                    <MapPin size={15} color={colors.warm} />
                  ) : (
                    <Video size={15} color={colors.cool} />
                  )}
                  <Text
                    style={{
                      fontSize: r.fs(13),
                      fontWeight: "900",
                      color: snap.delivery_mode === "offline" ? colors.warm : colors.cool,
                      flex: 1,
                    }}
                  >
                    {snap.delivery_mode === "offline"
                      ? "Tham vấn trực tiếp (Offline — Không phụ thuộc kết nối mạng)"
                      : "Tham vấn trực tuyến (Online — Có tự động giữ giờ)"}
                  </Text>
                </View>
                {snap.location_text ? (
                  <Text style={{ fontSize: r.fs(12), color: colors.ink, fontWeight: "700" }}>
                    {snap.delivery_mode === "offline" ? "Địa điểm gặp mặt: " : "Phòng / Link: "}
                    {snap.location_text}
                  </Text>
                ) : null}
              </View>

              {/* Main Clock Card */}
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.card,
                    borderColor: liveClock.isTimeUp ? colors.warm : colors.primary,
                    borderWidth: 1.5,
                    padding: r.cardPad,
                    alignItems: "center",
                  },
                ]}
              >
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 6,
                    paddingHorizontal: 12,
                    paddingVertical: 5,
                    borderRadius: 999,
                    backgroundColor: liveClock.isTimeUp ? colors.warmSoft : colors.primarySoft,
                  }}
                >
                  <Timer size={14} color={liveClock.isTimeUp ? colors.warm : colors.primary} />
                  <Text
                    style={{
                      fontSize: r.fs(11.5),
                      fontWeight: "900",
                      color: liveClock.isTimeUp ? colors.warm : colors.primary,
                    }}
                  >
                    {snap.connection_state === "ACTIVE"
                      ? liveClock.isTimeUp
                        ? "ĐANG TÍNH THỜI GIAN PHÁT SINH"
                        : snap.delivery_mode === "offline"
                          ? "ĐANG GẶP TRỰC TIẾP (OFFLINE)"
                          : "PHIÊN ĐANG DIỄN RA"
                      : snap.connection_state === "WAITING_PEER"
                      ? "ĐANG CHỜ ĐỐI PHƯƠNG XÁC NHẬN"
                      : snap.connection_state === "RECONNECTING"
                      ? "TẠM MẤT KẾT NỐI • ĐANG GIỮ GIỜ"
                      : snap.connection_state === "EXPIRED"
                      ? "ĐÃ QUÁ GIỜ MỞ PHIÊN"
                      : snap.connection_state === "ENDED"
                      ? "PHIÊN ĐÃ KẾT THÚC / ĐÓNG"
                      : snap.start_block_code === "TOO_EARLY"
                      ? "CHƯA ĐẾN GIỜ MỞ PHIÊN"
                      : "SẴN SÀNG BẮT ĐẦU"}
                  </Text>
                </View>

                <Text
                  style={{
                    fontSize: r.isCompact ? 42 : 48,
                    fontWeight: "900",
                    color: liveClock.isTimeUp ? colors.warm : colors.primary,
                    marginTop: 10,
                    fontVariant: ["tabular-nums"],
                  }}
                >
                  {liveClock.isTimeUp
                    ? `+${formatMmSs(liveClock.overtime)}`
                    : formatMmSs(liveClock.remaining)}
                </Text>

                <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, textAlign: "center" }}>
                  Gói tiêu chuẩn: {snap.duration_minutes} phút • Đã trôi qua:{" "}
                  {formatMmSs(liveClock.elapsed)}
                </Text>

                {/* 2-Way Join Status */}
                <View style={{ flexDirection: "row", gap: 8, width: "100%", marginTop: 10 }}>
                  <View
                    style={{
                      flex: 1,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceAlt,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
                      NGƯỜI DÙNG
                    </Text>
                    <Text
                      style={{
                        fontSize: r.fs(12.5),
                        fontWeight: "800",
                        color: snap.user_joined_session_at ? colors.primary : colors.ink,
                        marginTop: 2,
                      }}
                    >
                      {snap.user_joined_session_at ? "✓ Đã vào phiên" : "Chưa bấm"}
                    </Text>
                  </View>
                  <View
                    style={{
                      flex: 1,
                      padding: 10,
                      borderRadius: 12,
                      backgroundColor: colors.surfaceAlt,
                    }}
                  >
                    <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
                      CHUYÊN GIA
                    </Text>
                    <Text
                      style={{
                        fontSize: r.fs(12.5),
                        fontWeight: "800",
                        color: snap.expert_joined_session_at ? colors.primary : colors.ink,
                        marginTop: 2,
                      }}
                    >
                      {snap.expert_joined_session_at ? "✓ Đã vào phiên" : "Chưa bấm"}
                    </Text>
                  </View>
                </View>

                {/* Explicit Blocked / Expired / No-Show Notice */}
                {snap.start_blocked_reason &&
                  snap.start_block_code !== "TOO_EARLY" &&
                  snap.start_block_code !== "PENDING_PAYMENT" && (
                    <View
                      style={{
                        width: "100%",
                        marginTop: 10,
                        padding: 12,
                        borderRadius: 14,
                        backgroundColor: colors.warmSoft,
                        borderWidth: 1,
                        borderColor: colors.warm,
                        flexDirection: "row",
                        alignItems: "flex-start",
                        gap: 8,
                      }}
                    >
                      <AlertTriangle size={16} color={colors.warm} style={{ marginTop: 1 }} />
                      <Text style={{ flex: 1, fontSize: r.fs(12.5), fontWeight: "700", color: colors.ink, lineHeight: 18 }}>
                        {snap.start_blocked_reason}
                      </Text>
                    </View>
                  )}

                {/* Action Buttons */}
                {!snap.is_ended && (
                  <View style={{ width: "100%", gap: 10, marginTop: 12 }}>
                    {!snap.both_joined &&
                      snap.start_block_code !== "WINDOW_EXPIRED" &&
                      snap.start_block_code !== "NO_SHOW" && (
                        <BouncyPressable
                          disabled={busy || alreadyJoinedByMe || snap.can_start_now === false}
                          onPress={() => void handleStart()}
                          style={[
                            styles.btn,
                            {
                              backgroundColor:
                                alreadyJoinedByMe || snap.can_start_now === false
                                  ? colors.surfaceAlt
                                  : colors.primary,
                            },
                          ]}
                        >
                          <PlayCircle
                            size={18}
                            color={
                              alreadyJoinedByMe || snap.can_start_now === false
                                ? colors.inkMuted
                                : "#FFFFFF"
                            }
                          />
                          <Text
                            style={{
                              color:
                                alreadyJoinedByMe || snap.can_start_now === false
                                  ? colors.inkMuted
                                  : "#FFFFFF",
                              fontWeight: "900",
                              fontSize: r.fs(13.5),
                              flexShrink: 1,
                              textAlign: "center",
                            }}
                          >
                            {alreadyJoinedByMe
                              ? "Đã xác nhận — Đang chờ bên còn lại"
                              : snap.can_start_now === false
                                ? snap.start_block_code === "TOO_EARLY" && snap.start_window_opens_at
                                  ? `Chưa đến giờ (Mở lúc ${new Date(snap.start_window_opens_at).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })})`
                                  : snap.start_blocked_reason || "Chưa thể mở phiên lúc này"
                                : "Xác nhận tham gia & Bắt đầu phiên"}
                          </Text>
                        </BouncyPressable>
                      )}

                    {snap.is_started && (
                      <BouncyPressable
                        disabled={busy}
                        onPress={() => void handleEnd()}
                        style={[
                          styles.btn,
                          {
                            backgroundColor: colors.dangerSoft,
                            borderWidth: 1,
                            borderColor: colors.danger,
                          },
                        ]}
                      >
                        <StopCircle size={18} color={colors.danger} />
                        <Text
                          style={{
                            color: colors.danger,
                            fontWeight: "900",
                            fontSize: r.fs(14),
                          }}
                        >
                          Kết thúc phiên & Chốt thời gian
                        </Text>
                      </BouncyPressable>
                    )}

                    <BouncyPressable
                      onPress={() => router.push(`/consultation/${appointmentId}` as any)}
                      style={[
                        styles.btn,
                        {
                          backgroundColor: colors.coolSoft,
                        },
                      ]}
                    >
                      <MessageSquare size={17} color={colors.cool} />
                      <Text
                        style={{
                          color: colors.cool,
                          fontWeight: "800",
                          fontSize: r.fs(13.5),
                        }}
                      >
                        Mở phòng nhắn tin 1-1
                      </Text>
                    </BouncyPressable>
                  </View>
                )}
              </View>

              {/* Expert Overtime Billing Panel */}
              {snap.viewer_role === "professional" &&
                snap.is_ended &&
                snap.overtime_status === "PENDING_EXPERT_DECISION" && (
                  <View
                    style={[
                      styles.card,
                      {
                        backgroundColor: colors.card,
                        borderColor: colors.warm,
                        borderWidth: 1.5,
                        padding: r.cardPad,
                      },
                    ]}
                  >
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                      <Clock size={18} color={colors.warm} />
                      <Text style={{ fontSize: r.fs(14.5), fontWeight: "900", color: colors.ink, flex: 1 }}>
                        Chốt phí quá giờ ({formatMmSs(snap.overtime_seconds)})
                      </Text>
                    </View>
                    <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, lineHeight: 18 }}>
                      Miễn phí {snap.overtime_quote?.grace_minutes ?? 3} phút ân hạn đầu tiên, sau đó làm tròn lên mỗi block{" "}
                      {snap.overtime_quote?.block_minutes ?? 5} phút →{" "}
                      <Text style={{ fontWeight: "800", color: colors.ink }}>
                        {snap.overtime_quote?.billable_minutes ?? 0} phút tính phí
                      </Text>
                      . Mức gợi ý chuẩn:{" "}
                      <Text style={{ fontWeight: "900", color: colors.primary }}>
                        {fmtVnd(snap.overtime_quote?.suggested_amount_vnd)}
                      </Text>
                      .
                    </Text>

                    <TextInput
                      value={customAmount}
                      onChangeText={setCustomAmount}
                      keyboardType="number-pad"
                      placeholder="Nhập số tiền thực thu (VNĐ)..."
                      placeholderTextColor={colors.inkMuted}
                      style={[
                        styles.input,
                        {
                          backgroundColor: colors.surfaceAlt,
                          color: colors.ink,
                          borderColor: colors.border,
                        },
                      ]}
                    />

                    <View style={{ gap: 8 }}>
                      <BouncyPressable
                        disabled={busy}
                        onPress={() => void handleDecideOvertime("CHARGE")}
                        style={[styles.btn, { backgroundColor: colors.primary }]}
                      >
                        <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: r.fs(14) }}>
                          Tính thêm tiền
                        </Text>
                      </BouncyPressable>
                      <BouncyPressable
                        disabled={busy}
                        onPress={() => void handleDecideOvertime("WAIVE")}
                        style={[
                          styles.btn,
                          {
                            backgroundColor: colors.surfaceAlt,
                            borderWidth: 1,
                            borderColor: colors.border,
                          },
                        ]}
                      >
                        <Text style={{ color: colors.ink, fontWeight: "800", fontSize: r.fs(13.5) }}>
                          Không tính phí phát sinh
                        </Text>
                      </BouncyPressable>
                    </View>
                  </View>
                )}

              {/* Overtime Invoice Status Box */}
              {snap.overtime_invoice && (
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border, padding: r.cardPad },
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <ShieldCheck size={18} color={colors.primary} />
                    <Text style={{ fontSize: r.fs(14), fontWeight: "900", color: colors.ink }}>
                      Hóa đơn phí quá giờ
                    </Text>
                  </View>
                  <Text style={{ fontSize: r.fs(13), color: colors.inkMuted }}>
                    {snap.overtime_invoice.billable_minutes} phút •{" "}
                    <Text style={{ fontWeight: "900", color: colors.primary }}>
                      {fmtVnd(snap.overtime_invoice.final_amount_vnd)}
                    </Text>{" "}
                    • Trạng thái:{" "}
                    {({
                      UNPAID_OVERTIME: "Chưa thanh toán",
                      PAID: "Đã thanh toán",
                      WAIVED: "Đã miễn giảm",
                    } as Record<string, string>)[snap.overtime_invoice.status] || snap.overtime_invoice.status}
                  </Text>
                  {snap.viewer_role === "user" &&
                    snap.overtime_invoice.status === "UNPAID_OVERTIME" && (
                      <BouncyPressable
                        onPress={() => router.push("/features/checkout?mode=debt" as any)}
                        style={[styles.btn, { backgroundColor: colors.primary }]}
                      >
                        <Text
                          style={{
                            color: "#FFFFFF",
                            fontWeight: "900",
                            fontSize: r.fs(13.5),
                            flexShrink: 1,
                            textAlign: "center",
                          }}
                        >
                          Thanh toán ngay để mở khóa đặt lịch →
                        </Text>
                      </BouncyPressable>
                    )}
                </View>
              )}

              {snap.is_ended && snap.overtime_status === "COMPLETED_NO_OVERTIME" && (
                <View
                  style={[
                    styles.card,
                    {
                      backgroundColor: colors.primarySoft,
                      borderColor: colors.primary,
                      padding: r.cardPad,
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 10,
                    },
                  ]}
                >
                  <CheckCircle2 size={20} color={colors.primary} />
                  <Text style={{ flex: 1, fontSize: r.fs(13), fontWeight: "700", color: colors.ink }}>
                    Phiên tham vấn đã hoàn tất trọn vẹn — không phát sinh công nợ quá giờ.
                  </Text>
                </View>
              )}
            </View>
          </FadeSlideView>
        )}
      </ScrollView>

      {/* Time-Up Alert Modal */}
      <Modal
        visible={timeUpModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => {
          setTimeUpModalOpen(false);
          setTimeUpDismissed(true);
        }}
      >
        <View style={styles.modalBg}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
              <AlertTriangle size={22} color={colors.warm} />
              <Text style={{ fontSize: r.fs(16), fontWeight: "900", color: colors.ink, flex: 1 }}>
                Thời gian đặt lịch đã hết
              </Text>
            </View>
            <Text style={{ fontSize: r.fs(13.5), color: colors.inkMuted, lineHeight: 20 }}>
              Từ thời điểm này hệ thống sẽ bắt đầu ghi nhận thời gian phát sinh (miễn phí{" "}
              {snap?.overtime_quote?.grace_minutes ?? 3} phút ân hạn đầu tiên, sau đó làm tròn theo mỗi block{" "}
              {snap?.overtime_quote?.block_minutes ?? 5} phút).
            </Text>
            <BouncyPressable
              onPress={() => {
                setTimeUpModalOpen(false);
                setTimeUpDismissed(true);
              }}
              style={[styles.btn, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: r.fs(14) }}>
                Tôi đã hiểu
              </Text>
            </BouncyPressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    gap: 10,
  },
  btn: {
    minHeight: 48,
    borderRadius: 15,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    paddingHorizontal: 14,
  },
  input: {
    minHeight: 46,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 14,
    fontWeight: "700",
  },
  modalBg: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
    padding: 20,
  },
  modalCard: {
    width: "100%",
    maxWidth: 380,
    borderRadius: 22,
    padding: 20,
    gap: 14,
  },
});
