import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Clock,
  FileText,
  Image as ImageIcon,
  Info,
  Lock,
  MapPin,
  PauseCircle,
  PlayCircle,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
  StopCircle,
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
import { BouncyPressable } from "@/components/MotionPrimitives";
import { AuthImage } from "@/components/AuthImage";
import { PickedUploadFile, pickMediaFromLibrary } from "@/utils/mediaPicker";

type ChatMsg = {
  id: string;
  sender_role?: "user" | "professional" | string;
  sender_display_name?: string;
  sender_user_id?: string;
  content: string;
  message_type?: string;
  media_url?: string | null;
  attachment?: any;
  created_at?: string;
};

function formatConsultDay(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const same = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (same(d, now)) return "Hôm nay";
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (same(d, y)) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

export default function ConsultationChatScreen() {
  const { id, peerName: paramPeerName, peerRole: paramPeerRole } = useLocalSearchParams<{
    id: string;
    peerName?: string;
    peerRole?: string;
  }>();
  const router = useRouter();
  const { colors, mode } = useTheme();
  const { user, activeSpace } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const listRef = useRef<FlatList>(null);

  const [text, setText] = useState("");
  const [showSummary, setShowSummary] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTab, setShareTab] = useState<"posts" | "exercises">("exercises");
  const [isAppActive, setIsAppActive] = useState(true);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  useEffect(() => {
    const idInt = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(idInt);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setIsAppActive(s === "active"));
    return () => sub.remove();
  }, []);

  // Fetch room metadata so header ALWAYS shows real Expert/Client name & exact viewer role!
  const roomsQ = useQuery({
    queryKey: ["consultation-chat-rooms"],
    queryFn: async () => {
      const res = await api.get<any>("/consultation-chat/rooms?limit=50");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const shareableQ = useQuery({
    queryKey: ["social-shareable-items"],
    enabled: shareOpen,
    queryFn: async () => api.get<any>("/social/shareable-items"),
  });

  const roomMeta = useMemo(() => {
    const rows: any[] = roomsQ.data || [];
    return (
      rows.find(
        (r) =>
          r.appointment_id === id ||
          r.room_id === id ||
          r.active_appointment_id === id ||
          (Array.isArray(r.appointment_ids) && r.appointment_ids.includes(id))
      ) || null
    );
  }, [roomsQ.data, id]);

  const peerDisplayName =
    roomMeta?.peer_display_name ||
    paramPeerName ||
    (activeSpace === "expert" ? "Khách hàng" : "Chuyên gia Tham vấn");

  const viewerRole: "user" | "professional" =
    roomMeta?.peer_role === "user" || paramPeerRole === "user"
      ? "professional"
      : roomMeta?.peer_role === "professional" || paramPeerRole === "professional"
      ? "user"
      : activeSpace === "expert"
      ? "professional"
      : "user";

  const resolvedAptId = roomMeta?.active_appointment_id || roomMeta?.appointment_id || id;

  const msgsQ = useQuery({
    queryKey: ["consultation-messages", resolvedAptId],
    enabled: Boolean(resolvedAptId),
    staleTime: 2500,
    placeholderData: (prev) => prev,
    refetchInterval: isAppActive && Boolean(resolvedAptId) ? 3500 : false,
    queryFn: async () => api.get<any>(`/consultation-chat/rooms/${resolvedAptId}/messages?limit=100&offset=0&tail=true`),
  });

  const summaryQ = useQuery({
    queryKey: ["consultation-summary", id],
    enabled: Boolean(id),
    queryFn: async () => {
      try {
        return await api.get<any>(`/appointments/${id}/summary`);
      } catch {
        return null;
      }
    },
  });

  const sendMut = useMutation({
    mutationFn: async (payload: {
      content: string;
      message_type?: string;
      attachment?: Record<string, any>;
    }) =>
      api.post(`/appointments/${resolvedAptId}/messages`, {
        content: payload.content,
        message_type: payload.message_type || "text",
        attachment: payload.attachment,
      }),
    onMutate: async (payload) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setText("");
      setShareOpen(false);
      await qc.cancelQueries({ queryKey: ["consultation-messages", resolvedAptId] });
      const prev = qc.getQueryData<any>(["consultation-messages", resolvedAptId]);
      const optMsg: any = {
        id: `opt-${Date.now()}`,
        sender_role: viewerRole,
        sender_user_id: user?.id,
        content: payload.content,
        message_type: payload.message_type || "text",
        attachment: payload.attachment || null,
        created_at: new Date().toISOString(),
        _optimistic: true,
      };
      if (Array.isArray(prev)) {
        qc.setQueryData(["consultation-messages", resolvedAptId], [...prev, optMsg]);
      } else if (prev && Array.isArray(prev.items)) {
        qc.setQueryData(["consultation-messages", resolvedAptId], { ...prev, items: [...prev.items, optMsg] });
      }
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 40);
      return { prev };
    },
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ["consultation-messages", resolvedAptId] });
      void qc.invalidateQueries({ queryKey: ["consultation-chat-rooms"] });
    },
    onError: (e: any, _v, ctx: any) => {
      if (ctx?.prev) qc.setQueryData(["consultation-messages", resolvedAptId], ctx.prev);
      Alert.alert("Không gửi được", e?.message || "Phòng chat có thể đã đóng.");
    },
  });

  const mediaMut = useMutation({
    mutationFn: async (file: PickedUploadFile) => {
      const fd = new FormData();
      fd.append("file", {
        uri: file.uri,
        name: file.name,
        type: file.type,
      } as any);
      fd.append("caption", text.trim());
      return api.postForm(`/appointments/${resolvedAptId}/messages/media`, fd);
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["consultation-messages", resolvedAptId] });
      showToast({ title: "Đã gửi hình ảnh / video!", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi gửi ảnh/video", e?.message || "Vui lòng thử lại."),
  });

  const pickMedia = async () => {
    const file = await pickMediaFromLibrary();
    if (file) {
      mediaMut.mutate(file);
    }
  };

  const finishMut = useMutation({
    mutationFn: async () => api.post<any>(`/consultation-chat/rooms/${resolvedAptId}/finish-session`, {}),
    onSuccess: (res: any) => {
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void qc.invalidateQueries({ queryKey: ["consultation-chat-rooms"] });
      void qc.invalidateQueries({ queryKey: ["consultation-messages", id] });
      showToast({
        title: "Đã tạm dừng phiên nhắn tin",
        body: res?.banner_message || "Lịch sử trò chuyện được giữ nguyên cho lần đặt lịch tiếp theo.",
        variant: "success",
      });
    },
    onError: (e: any) => Alert.alert("Không thể kết thúc phiên", e?.message || "Vui lòng thử lại."),
  });

  const payload = msgsQ.data;
  const messages: ChatMsg[] = Array.isArray(payload)
    ? payload
    : payload?.items || payload?.messages || [];

  const isPausedBetween = roomMeta?.thread_status === "PAUSED_BETWEEN_SESSIONS";
  const readOnly = Boolean(
    isPausedBetween ||
      roomMeta?.can_send === false ||
      roomMeta?.appointment_status === "completed" ||
      roomMeta?.appointment_status === "cancelled" ||
      payload?.read_only
  );

  const targetAptId = roomMeta?.appointment_id || id;
  const [sessionBusy, setSessionBusy] = useState(false);
  const [disputeModalOpen, setDisputeModalOpen] = useState(false);
  const [disputeReason, setDisputeReason] = useState("");
  const [offlineLocModalOpen, setOfflineLocModalOpen] = useState(false);
  const [offlineLocText, setOfflineLocText] = useState("");

  const sessionQ = useQuery({
    queryKey: ["consultation-session", targetAptId],
    enabled: Boolean(targetAptId),
    refetchInterval: isAppActive && Boolean(targetAptId) ? 6000 : false,
    queryFn: async () => {
      try {
        return await api.get<any>(`/appointments/${targetAptId}/session`);
      } catch {
        return null;
      }
    },
  });

  const liveSession = sessionQ.data || roomMeta?.session_timer || null;
  const sessionReceivedAtMs = sessionQ.dataUpdatedAt || roomsQ.dataUpdatedAt || Date.now();

  // 20s heartbeat ONLY for live ONLINE sessions while chatting (never for Offline in-person meetings)
  useEffect(() => {
    if (
      !targetAptId ||
      !isAppActive ||
      !liveSession?.is_started ||
      liveSession?.is_ended ||
      liveSession?.delivery_mode === "offline"
    ) {
      return;
    }
    const timer = setInterval(() => {
      void api
        .post<any>(`/appointments/${targetAptId}/session/heartbeat`, {})
        .then((next) => qc.setQueryData(["consultation-session", targetAptId], next))
        .catch(() => {});
    }, 20000);
    return () => clearInterval(timer);
  }, [targetAptId, isAppActive, liveSession?.is_started, liveSession?.is_ended, liveSession?.delivery_mode, qc]);

  const refreshAllSessionData = async () => {
    await Promise.allSettled([
      qc.invalidateQueries({ queryKey: ["consultation-chat-rooms"] }),
      qc.invalidateQueries({ queryKey: ["consultation-session", targetAptId] }),
      qc.invalidateQueries({ queryKey: ["consultation-messages", id] }),
      qc.invalidateQueries({ queryKey: ["my-appointments"] }),
      qc.invalidateQueries({ queryKey: ["pro-appointments"] }),
    ]);
  };

  const handleInChatAccept = async (locOverride?: string) => {
    if (!targetAptId || sessionBusy) return;
    const isOffline =
      liveSession?.delivery_mode === "offline" ||
      roomMeta?.delivery_mode === "offline" ||
      roomMeta?.format === "offline";
    const loc = (locOverride ?? roomMeta?.location_text ?? "").trim();
    if (isOffline && !loc) {
      setOfflineLocText("");
      setOfflineLocModalOpen(true);
      return;
    }
    setSessionBusy(true);
    try {
      await api.post(`/professionals/me/appointments/${targetAptId}/accept`, {
        location_text: loc || "Phòng tham vấn trực tuyến Mind Trace",
      });
      setOfflineLocModalOpen(false);
      await refreshAllSessionData();
      showToast({ title: "Đã chấp nhận lịch hẹn!", variant: "success" });
    } catch (e: any) {
      Alert.alert("Không thể chấp nhận", e?.message || "Vui lòng thử lại.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatDecline = async () => {
    if (!targetAptId || sessionBusy) return;
    setSessionBusy(true);
    try {
      await api.post(`/professionals/me/appointments/${targetAptId}/decline`, {
        reason: "Khung giờ này hiện không phù hợp, vui lòng chọn khung giờ khác.",
      });
      await refreshAllSessionData();
      showToast({ title: "Đã từ chối lịch hẹn", variant: "info" });
    } catch (e: any) {
      Alert.alert("Không thể từ chối", e?.message || "Vui lòng thử lại.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatPay = async () => {
    if (!targetAptId || sessionBusy) return;
    setSessionBusy(true);
    try {
      await api.post(`/appointments/${targetAptId}/pay`, { payment_method: "BANK_QR_ADMIN" });
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refreshAllSessionData();
      showToast({
        title: "Đã tạm giữ Escrow thành công!",
        body: "Khi đến giờ hẹn, cả hai bấm 'Xác nhận tham gia & Bắt đầu phiên' ngay trong phòng chat.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Thanh toán thất bại", e?.message || "Vui lòng thử lại.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatStart = async () => {
    if (!targetAptId || sessionBusy) return;
    setSessionBusy(true);
    try {
      const next = await api.post<any>(`/appointments/${targetAptId}/session/start`, {});
      qc.setQueryData(["consultation-session", targetAptId], next);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refreshAllSessionData();
      showToast({
        title: next?.both_joined ? "Phiên tham vấn đã bắt đầu!" : "Đã xác nhận sẵn sàng!",
        body: next?.both_joined
          ? "Đồng hồ đang chạy và Escrow đã giải ngân an toàn."
          : "Đang chờ bên còn lại bấm xác nhận để bắt đầu tính giờ.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Chưa thể bắt đầu phiên", e?.message || "Chưa đến giờ mở phiên tham vấn.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatEnd = async () => {
    if (!targetAptId || sessionBusy) return;
    setSessionBusy(true);
    try {
      const next = await api.post<any>(`/appointments/${targetAptId}/session/end`, {});
      qc.setQueryData(["consultation-session", targetAptId], next);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await refreshAllSessionData();
      showToast({
        title: next?.ended_early ? "Phiên đã kết thúc sớm" : "Đã kết thúc phiên tham vấn",
        body: "Toàn bộ thời lượng thực tế đã lưu tại Tổng quan phiên.",
        variant: "info",
      });
    } catch (e: any) {
      Alert.alert("Không thể kết thúc", e?.message || "Vui lòng thử lại.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatDispute = async () => {
    if (!targetAptId || disputeReason.trim().length < 10) {
      Alert.alert("Thiếu thông tin", "Vui lòng mô tả lý do tối thiểu 10 ký tự.");
      return;
    }
    setSessionBusy(true);
    try {
      await api.post(`/appointments/${targetAptId}/disputes`, {
        dispute_type: "SESSION_QUALITY",
        reason: disputeReason.trim(),
      });
      setDisputeModalOpen(false);
      setDisputeReason("");
      await refreshAllSessionData();
      showToast({
        title: "Đã gửi khiếu nại lên Quản trị viên",
        body: "Hệ thống đã ghi nhận hồ sơ để xem xét bảo vệ quyền lợi của bạn.",
        variant: "success",
      });
    } catch (e: any) {
      Alert.alert("Không gửi được", e?.message || "Vui lòng thử lại.");
    } finally {
      setSessionBusy(false);
    }
  };

  const timerPill = useMemo(() => {
    const t = liveSession;
    if (!t || t.is_ended) return null;
    if (!t.is_started && t.session_type !== "CHAT_FREE") return null;
    const delta = Math.max(0, Math.floor((nowTickMs - sessionReceivedAtMs) / 1000));
    const elapsed = Number(t.elapsed_seconds || 0) + (t.is_started || t.is_time_up ? delta : 0);
    const dur = Number(t.duration_seconds || 1800);
    const rem = Math.max(0, dur - elapsed);
    const ot = Math.max(Number(t.overtime_seconds || 0), Math.max(0, elapsed - dur));
    const fmt = (sec: number) =>
      `${String(Math.floor(sec / 60)).padStart(2, "0")}:${String(sec % 60).padStart(2, "0")}`;
    return {
      isTimeUp: rem === 0 && (t.is_started || t.is_time_up),
      remaining: rem,
      label: rem === 0 && (t.is_started || t.is_time_up) ? `Quá giờ +${fmt(ot)}` : `Còn ${fmt(rem)}`,
    };
  }, [liveSession, nowTickMs, sessionReceivedAtMs]);

  const sharePosts: any[] = shareableQ.data?.posts || [];
  const shareExercises: any[] = shareableQ.data?.exercises || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <ScreenHeader
        title={peerDisplayName}
        subtitle={
          readOnly
            ? "Buổi tham vấn đã kết thúc • Chế độ chỉ đọc"
            : roomMeta?.scheduled_time
            ? `Tham vấn 1-1 • ${new Date(roomMeta.scheduled_time).toLocaleString("vi-VN", {
                day: "2-digit",
                month: "2-digit",
                hour: "2-digit",
                minute: "2-digit",
              })}`
            : "Phòng Tham vấn 1-1 • Mã hóa riêng tư"
        }
        right={
          summaryQ.data?.summary_shareable ? (
            <BouncyPressable
              onPress={() => setShowSummary((v) => !v)}
              style={[styles.sumBtn, { backgroundColor: colors.primarySoft }]}
            >
              <FileText size={16} color={colors.primary} />
            </BouncyPressable>
          ) : null
        }
      />

      {showSummary && summaryQ.data?.summary_shareable ? (
        <View
          style={[
            styles.summaryBanner,
            { backgroundColor: colors.primarySoft, borderColor: colors.primary },
          ]}
        >
          <Text style={[styles.summaryTitle, { color: colors.primary }]}>
            Tóm tắt buổi tham vấn từ Chuyên gia
          </Text>
          <Text style={[styles.summaryBody, { color: colors.ink }]}>
            {summaryQ.data.summary_shareable}
          </Text>
        </View>
      ) : null}

      {/* Embedded In-Chat Session Control Dock */}
      {(roomMeta || liveSession) && (() => {
        const resolvedSessionType = liveSession?.session_type || roomMeta?.session_type || "";
        const isFreeChat = resolvedSessionType === "CHAT_FREE";
        const isPaid = Boolean(resolvedSessionType && resolvedSessionType !== "CHAT_FREE");
        const isOffline =
          liveSession?.delivery_mode === "offline" ||
          roomMeta?.delivery_mode === "offline" ||
          roomMeta?.format === "offline";
        const isPendingPay = isPaid && roomMeta?.payment_status === "PENDING_PAYMENT";
        const canStartNow = liveSession?.can_start_now ?? roomMeta?.can_start_now ?? false;
        const canFinishChatNow =
          liveSession?.can_finish_chat_now ?? roomMeta?.can_finish_chat_now ?? canStartNow;
        const startBlockCode = liveSession?.start_block_code ?? roomMeta?.start_block_code ?? null;
        const startBlockedReason =
          liveSession?.start_blocked_reason ?? roomMeta?.start_blocked_reason ?? null;
        const opensAt = liveSession?.start_window_opens_at ?? roomMeta?.start_window_opens_at;
        const alreadyJoinedByMe =
          viewerRole === "professional"
            ? Boolean(liveSession?.expert_joined_session_at)
            : Boolean(liveSession?.user_joined_session_at);
        const isLiveStarted = Boolean(liveSession?.is_started && !liveSession?.is_ended);
        const isTerminalNoShow =
          roomMeta?.appointment_status === "expired_no_show" ||
          roomMeta?.appointment_status === "user_no_show" ||
          roomMeta?.appointment_status === "expert_no_show";
        const isEnded = Boolean(
          liveSession?.is_ended || roomMeta?.appointment_status === "completed" || isTerminalNoShow
        );
        const endedEarly = Boolean(liveSession?.ended_early || roomMeta?.ended_early);
        const showExpertFinish = viewerRole === "professional" && !readOnly && isFreeChat;

        return (
          <View
            style={{
              gap: 8,
              paddingHorizontal: 14,
              paddingVertical: 10,
              backgroundColor: isPendingPay ? colors.warmSoft : colors.card,
              borderBottomWidth: 1,
              borderBottomColor: colors.border,
            }}
          >
            {/* Row 1: Delivery Mode + Live Timer + Overview Link */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 6 }}>
                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 4,
                    paddingHorizontal: 9,
                    paddingVertical: 4,
                    borderRadius: 999,
                    backgroundColor: isFreeChat
                      ? colors.primarySoft
                      : isOffline
                        ? colors.warmSoft
                        : colors.coolSoft,
                  }}
                >
                  {isOffline && !isFreeChat ? (
                    <MapPin size={12} color={colors.warm} />
                  ) : (
                    <Video size={12} color={isFreeChat ? colors.primary : colors.cool} />
                  )}
                  <Text
                    style={{
                      fontSize: 11,
                      fontWeight: "800",
                      color: isFreeChat ? colors.primary : isOffline ? colors.warm : colors.cool,
                    }}
                  >
                    {isFreeChat
                      ? "Online • Miễn phí 0đ"
                      : isOffline
                        ? "Offline • Gặp trực tiếp"
                        : "Online • Có phí"}
                  </Text>
                </View>

                {timerPill && (
                  <View
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 9,
                      paddingVertical: 4,
                      borderRadius: 999,
                      backgroundColor: timerPill.isTimeUp ? colors.warmSoft : colors.primarySoft,
                    }}
                  >
                    <Timer size={12} color={timerPill.isTimeUp ? colors.warm : colors.primary} />
                    <Text
                      style={{
                        fontSize: 11.5,
                        fontWeight: "900",
                        color: timerPill.isTimeUp ? colors.warm : colors.primary,
                      }}
                    >
                      {timerPill.label}
                    </Text>
                  </View>
                )}
              </View>

              <BouncyPressable
                onPress={() => router.push("/features/sessions" as any)}
                style={{ flexDirection: "row", alignItems: "center", gap: 4 }}
              >
                <ShieldCheck size={13} color={colors.primary} />
                <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
                  Tổng quan phiên →
                </Text>
              </BouncyPressable>
            </View>

            {roomMeta?.location_text ? (
              <Text style={{ fontSize: 11.5, color: colors.inkMuted }} numberOfLines={1}>
                {isOffline ? "Địa điểm: " : "Phòng: "}
                {roomMeta.location_text}
              </Text>
            ) : null}

            {startBlockedReason &&
              (startBlockCode === "WINDOW_EXPIRED" || startBlockCode === "NO_SHOW") ? (
              <View
                style={{
                  flexDirection: "row",
                  alignItems: "flex-start",
                  gap: 6,
                  paddingHorizontal: 10,
                  paddingVertical: 8,
                  borderRadius: 12,
                  backgroundColor: colors.warmSoft,
                  borderWidth: 1,
                  borderColor: colors.warm,
                }}
              >
                <AlertTriangle size={14} color={colors.warm} style={{ marginTop: 1 }} />
                <Text style={{ flex: 1, fontSize: 11.5, fontWeight: "700", color: colors.ink, lineHeight: 16 }}>
                  {startBlockedReason}
                </Text>
              </View>
            ) : null}

            {/* Row 2: Contextual In-Chat Controls */}
            <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              {/* Expert Accept / Decline requested appointment directly in chat */}
              {viewerRole === "professional" && roomMeta?.appointment_status === "requested" && (
                <>
                  <BouncyPressable
                    disabled={sessionBusy}
                    onPress={() => void handleInChatAccept()}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 12,
                      paddingVertical: 7,
                      borderRadius: 999,
                      backgroundColor: colors.primary,
                    }}
                  >
                    <CheckCircle2 size={13} color="#FFFFFF" />
                    <Text style={{ fontSize: 12, fontWeight: "800", color: "#FFFFFF" }}>
                      Chấp nhận lịch
                    </Text>
                  </BouncyPressable>
                  <BouncyPressable
                    disabled={sessionBusy}
                    onPress={() => void handleInChatDecline()}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 5,
                      paddingHorizontal: 11,
                      paddingVertical: 7,
                      borderRadius: 999,
                      backgroundColor: colors.dangerSoft,
                    }}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "800", color: colors.danger }}>
                      Từ chối
                    </Text>
                  </BouncyPressable>
                </>
              )}

              {/* User Pending Payment -> 1-tap Pay Escrow inside chat */}
              {isPendingPay && viewerRole === "user" && roomMeta?.appointment_status !== "cancelled" && (
                <BouncyPressable
                  disabled={sessionBusy}
                  onPress={() => void handleInChatPay()}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 12,
                    paddingVertical: 7,
                    borderRadius: 999,
                    backgroundColor: colors.primary,
                  }}
                >
                  <Wallet size={13} color="#FFFFFF" />
                  <Text style={{ fontSize: 12, fontWeight: "800", color: "#FFFFFF" }}>
                    {sessionBusy ? "Đang xử lý..." : "Thanh toán Escrow ngay"}
                  </Text>
                </BouncyPressable>
              )}

              {/* Paid Active Session: Inline 2-Way Start (Time-Window Guarded) & End */}
              {isPaid && !isPendingPay && !isEnded && roomMeta?.appointment_status !== "cancelled" && roomMeta?.appointment_status !== "declined" && (
                <>
                  {!isLiveStarted ? (
                    startBlockCode === "WINDOW_EXPIRED" || startBlockCode === "NO_SHOW" ? null : (
                      <BouncyPressable
                        disabled={sessionBusy || alreadyJoinedByMe || !canStartNow}
                        onPress={() => void handleInChatStart()}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          gap: 5,
                          paddingHorizontal: 12,
                          paddingVertical: 7,
                          borderRadius: 999,
                          backgroundColor:
                            alreadyJoinedByMe || !canStartNow ? colors.surfaceAlt : colors.primary,
                        }}
                      >
                        <PlayCircle
                          size={13}
                          color={alreadyJoinedByMe || !canStartNow ? colors.inkMuted : "#FFFFFF"}
                        />
                        <Text
                          style={{
                            fontSize: 12,
                            fontWeight: "800",
                            color: alreadyJoinedByMe || !canStartNow ? colors.inkMuted : "#FFFFFF",
                          }}
                        >
                          {alreadyJoinedByMe
                            ? "Đã xác nhận — Chờ đối phương"
                            : !canStartNow
                              ? startBlockCode === "TOO_EARLY" && opensAt
                                ? `Mở lúc ${new Date(opensAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`
                                : startBlockedReason || "Chưa thể mở phiên"
                              : "Xác nhận tham gia & Bắt đầu"}
                        </Text>
                      </BouncyPressable>
                    )
                  ) : (
                    <BouncyPressable
                      disabled={sessionBusy}
                      onPress={() =>
                        Alert.alert(
                          "Kết thúc phiên tham vấn?",
                          timerPill && !timerPill.isTimeUp
                            ? "Phiên vẫn chưa hết thời lượng gói đặt. Nếu kết thúc sớm, hệ thống sẽ ghi nhận 'Kết thúc sớm' và cho phép người dùng phản hồi/khiếu nại."
                            : "Xác nhận kết thúc phiên và chốt thời lượng thực tế?",
                          [
                            { text: "Tiếp tục phiên", style: "cancel" },
                            { text: "Kết thúc phiên", style: "destructive", onPress: () => void handleInChatEnd() },
                          ]
                        )
                      }
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 12,
                        paddingVertical: 7,
                        borderRadius: 999,
                        backgroundColor: colors.dangerSoft,
                      }}
                    >
                      <StopCircle size={13} color={colors.danger} />
                      <Text style={{ fontSize: 12, fontWeight: "800", color: colors.danger }}>
                        Kết thúc phiên
                      </Text>
                    </BouncyPressable>
                  )}

                  <BouncyPressable
                    onPress={() => router.push(`/features/session-live?appointmentId=${targetAptId}` as any)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 10,
                      paddingVertical: 7,
                      borderRadius: 999,
                      backgroundColor: colors.surfaceAlt,
                      borderWidth: 1,
                      borderColor: colors.border,
                    }}
                  >
                    <Clock size={12} color={colors.ink} />
                    <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.ink }}>
                      Đồng hồ lớn
                    </Text>
                  </BouncyPressable>
                </>
              )}

              {/* Free Chat Expert Finish (Time-Window Guarded ONLY against TOO_EARLY) */}
              {showExpertFinish && (
                <BouncyPressable
                  disabled={finishMut.isPending || !canFinishChatNow}
                  onPress={() =>
                    Alert.alert(
                      "Kết thúc phiên nhắn tin?",
                      "Phòng chat sẽ tạm dừng (PAUSED_BETWEEN_SESSIONS) và giữ nguyên 100% lịch sử cho lần đặt lịch tiếp theo.",
                      [
                        { text: "Hủy", style: "cancel" },
                        { text: "Xác nhận", onPress: () => finishMut.mutate() },
                      ]
                    )
                  }
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    paddingHorizontal: 11,
                    paddingVertical: 6,
                    borderRadius: 999,
                    backgroundColor: colors.surfaceAlt,
                    borderWidth: 1,
                    borderColor: colors.border,
                    opacity: !canFinishChatNow ? 0.55 : 1,
                  }}
                >
                  <PauseCircle size={14} color={colors.primary} />
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.ink }}>
                    {finishMut.isPending
                      ? "Đang chốt..."
                      : !canFinishChatNow
                        ? "Chưa đến giờ lịch"
                        : "Đã nhắn tin xong lịch này"}
                  </Text>
                </BouncyPressable>
              )}

              {/* Post-End / Early-End Fair Recourse for User */}
              {isPaid && viewerRole === "user" && isEnded && (
                <>
                  <BouncyPressable
                    onPress={() => router.push("/features/sessions" as any)}
                    style={{
                      flexDirection: "row",
                      alignItems: "center",
                      gap: 4,
                      paddingHorizontal: 11,
                      paddingVertical: 6,
                      borderRadius: 999,
                      backgroundColor: colors.primary,
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: "800", color: "#FFFFFF" }}>
                      Chi tiết &amp; Đánh giá
                    </Text>
                  </BouncyPressable>
                  {!roomMeta?.has_open_dispute && (
                    <BouncyPressable
                      onPress={() => setDisputeModalOpen(true)}
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 4,
                        paddingHorizontal: 10,
                        paddingVertical: 6,
                        borderRadius: 999,
                        backgroundColor: colors.warmSoft,
                      }}
                    >
                      <AlertTriangle size={12} color={colors.warm} />
                      <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.warm }}>
                        {endedEarly ? "Khiếu nại kết thúc sớm" : "Khiếu nại"}
                      </Text>
                    </BouncyPressable>
                  )}
                </>
              )}
            </View>
          </View>
        );
      })()}

      <KeyboardAvoidingView
        style={{ flex: 1, backgroundColor: mode === "dark" ? "#0F1815" : "#EEF4F1" }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {msgsQ.isLoading && messages.length === 0 ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item, idx) => item.id || `cmsg-${idx}`}
            keyboardDismissMode="interactive"
            contentContainerStyle={styles.list}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
                  <Lock size={24} color={colors.primary} />
                </View>
                <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 15, marginTop: 10 }}>
                  Phòng tham vấn riêng tư 1-1
                </Text>
                <Text style={{ color: colors.inkMuted, marginTop: 6, textAlign: "center", lineHeight: 20, fontSize: 13 }}>
                  Cuộc trò chuyện cùng {peerDisplayName} được mã hóa bảo mật. Bạn có thể gửi tin nhắn, ảnh/video hoặc chia sẻ bài viết, bài tập thư giãn.
                </Text>
              </View>
            }
            renderItem={({ item, index }) => {
              const prev = index > 0 ? messages[index - 1] : null;
              const curDay = formatConsultDay(item.created_at);
              const prevDay = formatConsultDay(prev?.created_at);
              const showDay = Boolean(curDay && curDay !== prevDay);
              const isSystem =
                item.sender_role === "system" || item.message_type === "system_notice";
              if (isSystem) {
                return (
                  <View style={{ alignItems: "center", marginVertical: 6 }}>
                    <View
                      style={{
                        maxWidth: "92%",
                        flexDirection: "row",
                        alignItems: "flex-start",
                        gap: 7,
                        paddingHorizontal: 12,
                        paddingVertical: 9,
                        borderRadius: 14,
                        backgroundColor: colors.card,
                        borderWidth: 1,
                        borderColor: colors.border,
                      }}
                    >
                      <Info size={14} color={colors.primary} style={{ marginTop: 2 }} />
                      <Text
                        style={{
                          flex: 1,
                          fontSize: 12.5,
                          lineHeight: 18,
                          color: colors.inkMuted,
                          fontWeight: "600",
                        }}
                      >
                        {item.content}
                      </Text>
                    </View>
                  </View>
                );
              }
              const mine = item.sender_role
                ? item.sender_role === viewerRole
                : item.sender_user_id === user?.id;
              const isShare =
                item.message_type === "share_post" ||
                item.message_type === "share_exercise" ||
                item.message_type === "share_expert";

              const bubbleBody = (
                <>
                  {item.media_url ? (
                    <AuthImage uri={item.media_url} style={styles.msgImage} />
                  ) : null}

                  {isShare && item.attachment ? (
                    <BouncyPressable
                      onPress={() => {
                        if (item.message_type === "share_post" && item.attachment?.post_id) {
                          router.push(
                            `/features/community-post?id=${item.attachment.post_id}` as any
                          );
                        } else if (item.message_type === "share_expert") {
                          router.push("/(user)/experts" as any);
                        } else if (item.message_type === "share_exercise") {
                          const exId =
                            item.attachment?.exercise_id ||
                            item.attachment?.id ||
                            item.attachment?.title ||
                            "";
                          router.push(
                            `/(user)/explore?segment=wellness&exerciseId=${encodeURIComponent(
                              exId
                            )}` as any
                          );
                        }
                      }}
                      style={[
                        styles.shareCard,
                        {
                          backgroundColor: mine
                            ? "rgba(255,255,255,0.18)"
                            : colors.primarySoft,
                        },
                      ]}
                    >
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                        {item.message_type === "share_post" ? (
                          <BookOpen size={13} color={mine ? "#FFFFFF" : colors.primary} />
                        ) : (
                          <Sparkles size={13} color={mine ? "#FFFFFF" : colors.warm} />
                        )}
                        <Text
                          style={{
                            fontSize: 10.5,
                            fontWeight: "800",
                            color: mine ? "rgba(255,255,255,0.9)" : colors.primary,
                          }}
                        >
                          {item.message_type === "share_post"
                            ? "BÀI VIẾT ĐƯỢC CHIA SẺ"
                            : item.message_type === "share_expert"
                            ? "CHUYÊN GIA THAM VẤN"
                            : "BÀI TẬP CHĂM SÓC"}
                        </Text>
                      </View>
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontWeight: "800",
                          color: mine ? "#FFFFFF" : colors.ink,
                          marginTop: 3,
                        }}
                        numberOfLines={2}
                      >
                        {item.attachment.full_name ||
                          item.attachment.title ||
                          "Nội dung được chia sẻ"}
                      </Text>
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: "700",
                          color: mine ? "rgba(255,255,255,0.85)" : colors.primary,
                          marginTop: 4,
                        }}
                      >
                        Chạm để mở ngay →
                      </Text>
                    </BouncyPressable>
                  ) : null}

                  {item.content ? (
                    <Text
                      style={{
                        color: mine ? "#FFFFFF" : colors.ink,
                        fontSize: 14.5,
                        lineHeight: 20.5,
                      }}
                    >
                      {item.content}
                    </Text>
                  ) : null}
                  {item.created_at ? (
                    <Text
                      style={{
                        color: mine ? "rgba(255,255,255,0.78)" : colors.inkMuted,
                        fontSize: 10,
                        marginTop: 4,
                        textAlign: "right",
                      }}
                    >
                      {new Date(item.created_at).toLocaleTimeString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {mine ? ((item as any)._optimistic ? " • Đang gửi" : " ✓✓") : ""}
                    </Text>
                  ) : null}
                </>
              );

              return (
                <View style={{ gap: 8 }}>
                  {showDay && (
                    <View style={{ alignItems: "center", marginVertical: 4 }}>
                      <View
                        style={{
                          paddingHorizontal: 11,
                          paddingVertical: 4,
                          borderRadius: 999,
                          backgroundColor: mode === "dark" ? "rgba(255,255,255,0.08)" : "rgba(30,45,40,0.08)",
                        }}
                      >
                        <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                          {curDay}
                        </Text>
                      </View>
                    </View>
                  )}
                  <View style={[styles.msgCol, mine ? { alignItems: "flex-end" } : { alignItems: "flex-start" }]}>
                    {!mine && item.sender_display_name ? (
                      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted, marginBottom: 3, marginLeft: 4 }}>
                        {item.sender_display_name}
                      </Text>
                    ) : null}
                    {mine ? (
                      <LinearGradient
                        colors={mode === "dark" ? ["#378772", "#266354"] : ["#2D6E5E", "#3D8A76"]}
                        start={{ x: 0, y: 0 }}
                        end={{ x: 1, y: 1 }}
                        style={[
                          styles.bubble,
                          {
                            borderColor: "transparent",
                            borderBottomRightRadius: 6,
                            shadowColor: "#1B4D3E",
                            shadowOpacity: 0.16,
                            shadowRadius: 8,
                            shadowOffset: { width: 0, height: 3 },
                            elevation: 2,
                          },
                        ]}
                      >
                        {bubbleBody}
                      </LinearGradient>
                    ) : (
                      <View
                        style={[
                          styles.bubble,
                          {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                            borderBottomLeftRadius: 6,
                            shadowColor: "#000",
                            shadowOpacity: 0.05,
                            shadowRadius: 6,
                            shadowOffset: { width: 0, height: 2 },
                            elevation: 1,
                          },
                        ]}
                      >
                        {bubbleBody}
                      </View>
                    )}
                  </View>
                </View>
              );
            }}
          />
        )}

        {readOnly ? (
          <View
            style={[
              styles.readOnlyBar,
              {
                backgroundColor: colors.surfaceAlt,
                borderTopColor: colors.border,
                flexDirection: "column",
                alignItems: "stretch",
                gap: 8,
              },
            ]}
          >
            <View style={{ flexDirection: "row", alignItems: "flex-start", gap: 8 }}>
              <Lock size={15} color={colors.primary} style={{ marginTop: 2 }} />
              <Text style={{ flex: 1, color: colors.ink, fontSize: 12.5, lineHeight: 18, fontWeight: "600" }}>
                {roomMeta?.paused_banner ||
                  "Phiên tư vấn đã kết thúc. Toàn bộ lịch sử trò chuyện được giữ nguyên cho lần đặt lịch tiếp theo."}
              </Text>
            </View>
            {viewerRole === "user" && (
              <BouncyPressable
                onPress={() => router.push("/(user)/experts" as any)}
                style={{
                  minHeight: 40,
                  borderRadius: 12,
                  backgroundColor: colors.primary,
                  alignItems: "center",
                  justifyContent: "center",
                  paddingHorizontal: 12,
                }}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
                  Đặt lịch mới với chuyên gia →
                </Text>
              </BouncyPressable>
            )}
          </View>
        ) : (
          <View
            style={[
              styles.composer,
              { backgroundColor: colors.card, borderTopColor: colors.border },
            ]}
          >
            <BouncyPressable
              onPress={() => void pickMedia()}
              disabled={mediaMut.isPending}
              style={[styles.iconBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              {mediaMut.isPending ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <ImageIcon size={19} color={colors.primary} />
              )}
            </BouncyPressable>
            <BouncyPressable
              onPress={() => setShareOpen(true)}
              style={[styles.iconBtn, { backgroundColor: colors.warmSoft }]}
            >
              <Share2 size={18} color={colors.warm} />
            </BouncyPressable>
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder="Nhắn tin riêng tư..."
              placeholderTextColor={colors.inkMuted}
              multiline
              style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
            />
            <BouncyPressable
              disabled={!text.trim() || sendMut.isPending}
              onPress={() => sendMut.mutate({ content: text.trim(), message_type: "text" })}
              style={[
                styles.sendBtn,
                { backgroundColor: text.trim() ? colors.primary : colors.border },
              ]}
            >
              <Send size={18} color="#FFFFFF" />
            </BouncyPressable>
          </View>
        )}
      </KeyboardAvoidingView>

      {/* Share Post or Exercise Modal (matches Friend Chat!) */}
      <Modal
        visible={shareOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setShareOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>
                Chia sẻ với {peerDisplayName}
              </Text>
              <Pressable onPress={() => setShareOpen(false)} hitSlop={10}>
                <X size={21} color={colors.inkMuted} />
              </Pressable>
            </View>

            <View style={{ flexDirection: "row", gap: 8 }}>
              <BouncyPressable
                onPress={() => setShareTab("exercises")}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor:
                      shareTab === "exercises" ? colors.primary : colors.surfaceAlt,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: shareTab === "exercises" ? "#FFFFFF" : colors.inkMuted,
                  }}
                >
                  Bài tập ({shareExercises.length})
                </Text>
              </BouncyPressable>
              <BouncyPressable
                onPress={() => setShareTab("posts")}
                style={[
                  styles.tabChip,
                  {
                    backgroundColor:
                      shareTab === "posts" ? colors.primary : colors.surfaceAlt,
                  },
                ]}
              >
                <Text
                  numberOfLines={1}
                  adjustsFontSizeToFit
                  minimumFontScale={0.82}
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: shareTab === "posts" ? "#FFFFFF" : colors.inkMuted,
                  }}
                >
                  Bài viết ({sharePosts.length})
                </Text>
              </BouncyPressable>
            </View>

            {shareableQ.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 24 }} />
            ) : (
              <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }}>
                {shareTab === "exercises" ? (
                  shareExercises.length === 0 ? (
                    <Text style={{ color: colors.inkMuted, textAlign: "center", paddingVertical: 18 }}>
                      Chưa có bài tập để chia sẻ.
                    </Text>
                  ) : (
                    shareExercises.map((ex: any, i: number) => (
                      <BouncyPressable
                        key={`cex-${ex.id || i}`}
                        disabled={sendMut.isPending}
                        onPress={() =>
                          sendMut.mutate({
                            content: `Chia sẻ bài tập: ${ex.title}`,
                            message_type: "share_exercise",
                            attachment: {
                              exercise_id: ex.id,
                              title: ex.title,
                              category: ex.category,
                              duration_minutes: ex.duration_minutes,
                            },
                          })
                        }
                        style={[styles.sharePickRow, { backgroundColor: colors.surfaceAlt }]}
                      >
                        <View style={{ flex: 1 }}>
                          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 13.5 }} numberOfLines={2}>
                            {ex.title}
                          </Text>
                          <Text style={{ fontSize: 11.5, color: colors.inkMuted, marginTop: 2 }}>
                            {ex.category || "Chăm sóc"} • {ex.duration_minutes || 5} phút
                          </Text>
                        </View>
                        <Text style={{ fontWeight: "800", color: colors.primary, fontSize: 12.5 }}>
                          Gửi →
                        </Text>
                      </BouncyPressable>
                    ))
                  )
                ) : sharePosts.length === 0 ? (
                  <Text style={{ color: colors.inkMuted, textAlign: "center", paddingVertical: 18 }}>
                    Chưa có bài viết cộng đồng nào để chia sẻ.
                  </Text>
                ) : (
                  sharePosts.map((p: any, i: number) => (
                    <BouncyPressable
                      key={`cpost-${p.id || i}`}
                      disabled={sendMut.isPending}
                      onPress={() =>
                        sendMut.mutate({
                          content: `Chia sẻ bài viết: ${p.title || "Bài viết cộng đồng"}`,
                          message_type: "share_post",
                          attachment: {
                            post_id: p.id,
                            title: p.title || p.excerpt || "Bài viết cộng đồng",
                            topic_code: p.topic_code,
                          },
                        })
                      }
                      style={[styles.sharePickRow, { backgroundColor: colors.surfaceAlt }]}
                    >
                      <View style={{ flex: 1 }}>
                        <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 13.5 }} numberOfLines={2}>
                          {p.title || p.excerpt || "Bài viết cộng đồng"}
                        </Text>
                        <Text style={{ fontSize: 11.5, color: colors.inkMuted, marginTop: 2 }}>
                          #{p.topic_code || "talk"}
                        </Text>
                      </View>
                      <Text style={{ fontWeight: "800", color: colors.primary, fontSize: 12.5 }}>
                        Gửi →
                      </Text>
                    </BouncyPressable>
                  ))
                )}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* In-Chat Offline Address Input Modal (when Expert accepts Offline booking) */}
      <Modal
        visible={offlineLocModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setOfflineLocModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>
                Nhập địa điểm gặp mặt (Offline)
              </Text>
              <Pressable onPress={() => setOfflineLocModalOpen(false)}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>
            <TextInput
              value={offlineLocText}
              onChangeText={setOfflineLocText}
              placeholder="Ví dụ: Phòng 201, 123 Nguyễn Huệ, Q.1"
              placeholderTextColor={colors.inkMuted}
              style={{
                borderRadius: 14,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
                padding: 12,
                fontSize: 13.5,
                color: colors.ink,
              }}
            />
            <BouncyPressable
              disabled={sessionBusy || !offlineLocText.trim()}
              onPress={() => void handleInChatAccept(offlineLocText)}
              style={{
                paddingVertical: 12,
                borderRadius: 14,
                alignItems: "center",
                backgroundColor: colors.primary,
              }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 14 }}>
                {sessionBusy ? "Đang xác nhận..." : "Xác nhận chấp nhận lịch"}
              </Text>
            </BouncyPressable>
          </View>
        </View>
      </Modal>

      {/* In-Chat Dispute Modal (Fair User Recourse for Early Termination / Quality Issue) */}
      <Modal
        visible={disputeModalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDisputeModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>
                Khiếu nại phiên tham vấn
              </Text>
              <Pressable onPress={() => setDisputeModalOpen(false)}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>
            <Text style={{ fontSize: 12.5, color: colors.inkMuted }}>
              Mô tả chi tiết lý do (ví dụ: chuyên gia tự ý kết thúc phiên sớm khi chưa hết giờ) để Quản trị viên xem xét hoàn tiền hoặc phân xử công bằng.
            </Text>
            <TextInput
              value={disputeReason}
              onChangeText={setDisputeReason}
              multiline
              placeholder="Tối thiểu 10 ký tự..."
              placeholderTextColor={colors.inkMuted}
              style={{
                minHeight: 80,
                borderRadius: 14,
                borderWidth: 1,
                borderColor: colors.border,
                backgroundColor: colors.surfaceAlt,
                padding: 12,
                fontSize: 13.5,
                color: colors.ink,
                textAlignVertical: "top",
              }}
            />
            <BouncyPressable
              disabled={sessionBusy || disputeReason.trim().length < 10}
              onPress={() => void handleInChatDispute()}
              style={{
                paddingVertical: 12,
                borderRadius: 14,
                alignItems: "center",
                backgroundColor: colors.danger,
              }}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 14 }}>
                {sessionBusy ? "Đang gửi..." : "Gửi khiếu nại lên Admin"}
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
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  sumBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryBanner: { margin: 12, padding: 14, borderRadius: 16, borderWidth: 1 },
  summaryTitle: { fontSize: 13, fontWeight: "800", marginBottom: 4 },
  summaryBody: { fontSize: 13.5, lineHeight: 20 },
  list: { padding: 14, gap: 10 },
  emptyWrap: { alignItems: "center", paddingTop: 60, paddingHorizontal: 28 },
  msgCol: { width: "100%" },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
  },
  msgImage: { width: 210, height: 155, borderRadius: 12, marginBottom: 6 },
  shareCard: {
    padding: 10,
    borderRadius: 14,
    marginBottom: 6,
  },
  readOnlyBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: 14,
    borderTopWidth: 1,
  },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 7,
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  iconBtn: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  input: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: 13,
    paddingVertical: 10,
    maxHeight: 110,
    fontSize: 14.5,
  },
  sendBtn: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 32,
    gap: 12,
  },
  modalHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "900", flex: 1 },
  tabChip: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 999,
    alignItems: "center",
  },
  sharePickRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 16,
  },
});
