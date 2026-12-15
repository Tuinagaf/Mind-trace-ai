import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  AppState,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import * as Haptics from "expo-haptics";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Check,
  ChevronLeft,
  Flag,
  HeartHandshake,
  Image as ImageIcon,
  Lock,
  MessageCircle,
  Search,
  Send,
  Share2,
  Shield,
  Sparkles,
  User as UserIcon,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { AuthImage } from "@/components/AuthImage";
import { AppBackground } from "@/components/AppBackground";
import { PickedUploadFile, pickMediaFromLibrary } from "@/utils/mediaPicker";

function formatRelTime(iso?: string | null): string {
  if (!iso) return "";
  const ms = Date.now() - new Date(iso).getTime();
  if (Number.isNaN(ms) || ms < 0) return "";
  const mins = Math.floor(ms / 60000);
  if (mins < 1) return "Vừa xong";
  if (mins < 60) return `${mins}p`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}g`;
  const d = new Date(iso);
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function formatActiveStatus(isOnline?: boolean, lastActiveAt?: string | null): string {
  if (isOnline) return "Đang hoạt động";
  if (!lastActiveAt) return "Chạm xem trang cá nhân";
  const mins = Math.max(1, Math.floor((Date.now() - new Date(lastActiveAt).getTime()) / 60000));
  if (mins < 60) return `Hoạt động ${mins} phút trước`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Hoạt động ${hrs} giờ trước`;
  return "Ngoại tuyến";
}

function formatDayDivider(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  if (sameDay(d, now)) return "Hôm nay";
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (sameDay(d, yesterday)) return "Hôm qua";
  return d.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit", year: "numeric" });
}

const FRIEND_ICEBREAKERS = [
  "Chào bạn, hôm nay của bạn thế nào? 🌿",
  "Rất vui được kết nối và đồng hành cùng bạn!",
  "Hôm nay bạn có điều gì muốn chia sẻ không?",
];

export default function MessagesHubScreen() {
  const { colors, mode } = useTheme();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [channelMode, setChannelMode] = useState<"friends" | "experts">("friends");
  const [friendTab, setFriendTab] = useState<"chats" | "discover" | "requests">("chats");
  const [activeFriend, setActiveFriend] = useState<any>(null);
  const [searchQ, setSearchQ] = useState("");
  const [msgText, setMsgText] = useState("");
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [isAppActive, setIsAppActive] = useState(true);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      setIsAppActive(state === "active");
    });
    return () => sub.remove();
  }, []);

  // Share modal with dedicated Posts vs Exercises tabs
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTab, setShareTab] = useState<"posts" | "exercises">("posts");
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [allowAdminRead, setAllowAdminRead] = useState(true);

  const listRef = useRef<FlatList>(null);

  useEffect(() => {
    const showEv = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEv = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const s1 = Keyboard.addListener(showEv, () => {
      setKeyboardVisible(true);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const s2 = Keyboard.addListener(hideEv, () => setKeyboardVisible(false));
    return () => {
      s1.remove();
      s2.remove();
    };
  }, []);

  const friendsQ = useQuery({
    queryKey: ["social-friends"],
    staleTime: 4000,
    placeholderData: (prev) => prev,
    refetchInterval: isAppActive && !activeFriend ? 7000 : false,
    queryFn: async () => {
      const res = await api.get<any>("/social/friends");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const suggestionsQ = useQuery({
    queryKey: ["social-suggestions", searchQ],
    enabled: channelMode === "friends" && friendTab === "discover",
    queryFn: async () => {
      const url = searchQ.trim()
        ? `/social/users/search?q=${encodeURIComponent(searchQ.trim())}`
        : "/social/users/suggestions";
      const res = await api.get<any>(url);
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const requestsQ = useQuery({
    queryKey: ["social-requests"],
    queryFn: async () => api.get<any>("/social/friends/requests"),
  });

  const expertRoomsQ = useQuery({
    queryKey: ["consultation-chat-rooms"],
    enabled: channelMode === "experts",
    staleTime: 5000,
    placeholderData: (prev) => prev,
    refetchInterval: isAppActive && channelMode === "experts" && !activeFriend ? 8000 : false,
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

  const activeFriendId = activeFriend?.user_id || activeFriend?.friend_id || activeFriend?.id;

  const threadQ = useQuery({
    queryKey: ["social-thread", activeFriendId],
    enabled: Boolean(activeFriendId),
    staleTime: 2500,
    placeholderData: (prev) => prev,
    refetchInterval: isAppActive && Boolean(activeFriendId) ? 3500 : false,
    queryFn: async () => {
      const res = await api.get<any>(`/social/messages/${activeFriendId}`);
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const addFriendMut = useMutation({
    mutationFn: async (receiverId: string) =>
      api.post("/social/friends/request", { receiver_id: receiverId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-suggestions"] });
      qc.invalidateQueries({ queryKey: ["social-requests"] });
      showToast({ title: "Đã gửi lời mời kết bạn!", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Thông báo", e?.message || "Không gửi được lời mời."),
  });

  const handleReqMut = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "accept" | "decline" }) =>
      api.patch(`/social/friends/requests/${id}`, { action }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["social-requests"] });
      qc.invalidateQueries({ queryKey: ["social-friends"] });
      qc.invalidateQueries({ queryKey: ["social-suggestions"] });
      showToast({
        title: vars.action === "accept" ? "Đã kết bạn!" : "Đã từ chối lời mời",
        variant: "success",
      });
    },
  });

  const sendMut = useMutation({
    mutationFn: async (payload: { content: string; message_type?: string; attachment?: any }) =>
      api.post(`/social/messages/${activeFriendId}`, {
        content: payload.content,
        message_type: payload.message_type || "text",
        attachment: payload.attachment,
      }),
    onMutate: async (payload) => {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      setMsgText("");
      setShareOpen(false);
      await qc.cancelQueries({ queryKey: ["social-thread", activeFriendId] });
      const prev = qc.getQueryData<any[]>(["social-thread", activeFriendId]) || [];
      const optimistic = {
        id: `opt-${Date.now()}`,
        sender_id: user?.id,
        content: payload.content,
        message_type: payload.message_type || "text",
        attachment: payload.attachment || null,
        is_mine: true,
        created_at: new Date().toISOString(),
        _optimistic: true,
      };
      qc.setQueryData(["social-thread", activeFriendId], [...prev, optimistic]);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 40);
      return { prev };
    },
    onError: (_err, _vars, ctx: any) => {
      if (ctx?.prev) {
        qc.setQueryData(["social-thread", activeFriendId], ctx.prev);
      }
      showToast({ title: "Không gửi được tin nhắn", variant: "warning" });
    },
    onSuccess: (created: any) => {
      qc.setQueryData(["social-thread", activeFriendId], (cur: any[] = []) => {
        const cleaned = cur.filter((m) => !m._optimistic && m.id !== created?.id);
        return created ? [...cleaned, created] : cleaned;
      });
      void qc.invalidateQueries({ queryKey: ["social-friends"] });
    },
  });

  const sendMediaMut = useMutation({
    mutationFn: async (file: PickedUploadFile) => {
      const fd = new FormData();
      fd.append("file", {
        uri: file.uri,
        name: file.name,
        type: file.type,
      } as any);
      fd.append("caption", msgText.trim());
      return api.postForm(`/social/messages/${activeFriendId}/media`, fd);
    },
    onSuccess: () => {
      setMsgText("");
      qc.invalidateQueries({ queryKey: ["social-thread", activeFriendId] });
      showToast({ title: "Đã gửi hình ảnh / video!", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi gửi ảnh/video", e?.message || "Thử lại sau."),
  });

  const reportMut = useMutation({
    mutationFn: async () =>
      api.post(`/social/users/${activeFriendId}/report`, {
        reason: reportReason.trim(),
        allow_admin_chat_access: allowAdminRead,
      }),
    onSuccess: () => {
      setReportOpen(false);
      setReportReason("");
      showToast({
        title: "Đã gửi báo cáo tới Quản trị viên",
        body: "Đội ngũ kiểm duyệt sẽ xem xét sớm nhất.",
        variant: "success",
      });
    },
    onError: (e: any) => Alert.alert("Lỗi báo cáo", e?.message || "Vui lòng nhập lý do rõ ràng."),
  });

  const pickMedia = async () => {
    const file = await pickMediaFromLibrary();
    if (file) {
      sendMediaMut.mutate(file);
    }
  };

  // ACTIVE 1-1 FRIEND THREAD
  if (activeFriend) {
    const friendName = activeFriend.display_name || activeFriend.full_name || "Bạn bè";
    const sharePosts: any[] = shareableQ.data?.posts || [];
    const shareExercises: any[] = shareableQ.data?.exercises || [];

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
        <View style={[styles.chatHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <BouncyPressable
            onPress={() => setActiveFriend(null)}
            style={[styles.headerIconBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <ChevronLeft size={20} color={colors.ink} />
          </BouncyPressable>

          <Pressable
            onPress={() => router.push(`/features/user-profile?userId=${activeFriendId}` as any)}
            style={styles.chatHeaderUser}
          >
            <View style={{ position: "relative" }}>
              {activeFriend.avatar_url ? (
                <AuthImage uri={activeFriend.avatar_url} style={styles.chatHeaderAvatar} />
              ) : (
                <View style={[styles.chatHeaderAvatar, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                  <Text style={{ fontWeight: "900", color: colors.primary }}>
                    {friendName.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}
              {activeFriend.is_online === true && (
                <View
                  style={{
                    position: "absolute",
                    bottom: 0,
                    right: 0,
                    width: 11,
                    height: 11,
                    borderRadius: 6,
                    backgroundColor: "#22C55E",
                    borderWidth: 2,
                    borderColor: colors.card,
                  }}
                />
              )}
            </View>
            <View style={{ flex: 1 }}>
              <Text style={[styles.chatName, { color: colors.ink }]} numberOfLines={1}>
                {friendName}
              </Text>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                {activeFriend.is_online === true && (
                  <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: "#22C55E" }} />
                )}
                <Text
                  style={{
                    fontSize: 11,
                    color: activeFriend.is_online ? "#16A34A" : colors.inkMuted,
                    fontWeight: "700",
                  }}
                  numberOfLines={1}
                >
                  {formatActiveStatus(activeFriend.is_online, activeFriend.last_active_at)}
                </Text>
              </View>
            </View>
          </Pressable>

          <BouncyPressable
            onPress={() => setReportOpen(true)}
            style={[styles.headerIconBtn, { backgroundColor: colors.dangerSoft }]}
          >
            <Flag size={16} color={colors.danger} />
          </BouncyPressable>
        </View>

        <KeyboardAvoidingView
          style={{
            flex: 1,
            backgroundColor: mode === "dark" ? "#0F1815" : "#EEF4F1",
          }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          <FlatList
            ref={listRef}
            data={threadQ.data || []}
            keyExtractor={(m: any, idx: number) => m.id || `dm-${idx}`}
            keyboardDismissMode="interactive"
            contentContainerStyle={{ padding: 14, gap: 9, paddingBottom: 18 }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <View style={{ width: 54, height: 54, borderRadius: 27, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }}>
                  <Sparkles size={24} color={colors.primary} />
                </View>
                <Text style={{ color: colors.ink, fontWeight: "800", fontSize: 15, marginTop: 10 }}>
                  Gửi lời chào tới {friendName}
                </Text>
                <Text style={{ color: colors.inkMuted, marginTop: 4, textAlign: "center", fontSize: 13 }}>
                  Chọn nhanh một câu mở lời hoặc gửi bài viết, bài tập thư giãn:
                </Text>
                <View style={{ gap: 7, marginTop: 12, width: "100%" }}>
                  {FRIEND_ICEBREAKERS.map((line) => (
                    <BouncyPressable
                      key={line}
                      onPress={() => sendMut.mutate({ content: line, message_type: "text" })}
                      style={{
                        backgroundColor: colors.card,
                        borderColor: colors.border,
                        borderWidth: 1,
                        borderRadius: 16,
                        paddingHorizontal: 14,
                        paddingVertical: 10,
                        alignItems: "center",
                      }}
                    >
                      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 13 }}>
                        {line}
                      </Text>
                    </BouncyPressable>
                  ))}
                </View>
              </View>
            }
            renderItem={({ item, index }: any) => {
              const allItems: any[] = threadQ.data || [];
              const prevItem = index > 0 ? allItems[index - 1] : null;
              const curDay = formatDayDivider(item.created_at);
              const prevDay = formatDayDivider(prevItem?.created_at);
              const showDayPill = Boolean(curDay && curDay !== prevDay);

              const mine =
                typeof item.is_mine === "boolean"
                  ? item.is_mine
                  : item.sender_id === user?.id || item.sender_user_id === user?.id;
              const isShare =
                item.message_type === "share_post" ||
                item.message_type === "share_exercise" ||
                item.message_type === "share_expert";

              const bubbleInner = (
                <>
                  {item.media_url ? (
                    <AuthImage uri={item.media_url} style={styles.msgImg} />
                  ) : null}

                  {isShare && item.attachment ? (
                    <Pressable
                      onPress={() => {
                        const targetPostId = item.attachment?.post_id || item.attachment?.id;
                        if (item.message_type === "share_post" && targetPostId) {
                          router.push(`/features/community-post?id=${targetPostId}` as any);
                        } else if (item.message_type === "share_expert") {
                          router.push("/(user)/experts" as any);
                        } else {
                          const exId =
                            item.attachment?.exercise_id ||
                            item.attachment?.id ||
                            item.attachment?.title ||
                            "";
                          router.push(
                            `/(user)/explore?segment=wellness&exerciseId=${encodeURIComponent(exId)}` as any
                          );
                        }
                      }}
                      style={[
                        styles.shareCard,
                        {
                          backgroundColor: mine ? "rgba(255,255,255,0.18)" : colors.primarySoft,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 10.5,
                          fontWeight: "800",
                          color: mine ? "rgba(255,255,255,0.9)" : colors.primary,
                        }}
                      >
                        {item.message_type === "share_post"
                          ? "BÀI VIẾT CỘNG ĐỒNG"
                          : item.message_type === "share_expert"
                          ? "HỒ SƠ CHUYÊN GIA"
                          : "BÀI TẬP CHĂM SÓC"}
                      </Text>
                      <Text
                        style={{
                          fontSize: 13.5,
                          fontWeight: "800",
                          color: mine ? "#FFFFFF" : colors.ink,
                          marginTop: 2,
                        }}
                        numberOfLines={2}
                      >
                        {item.attachment.full_name ||
                          item.attachment.title ||
                          "Xem nội dung được chia sẻ →"}
                      </Text>
                    </Pressable>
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
                        fontSize: 10,
                        marginTop: 4,
                        textAlign: "right",
                        color: mine ? "rgba(255,255,255,0.78)" : colors.inkMuted,
                      }}
                    >
                      {new Date(item.created_at).toLocaleTimeString("vi-VN", {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                      {mine ? (item._optimistic ? " • Đang gửi" : " ✓✓") : ""}
                    </Text>
                  ) : null}
                </>
              );

              return (
                <View style={{ gap: 8 }}>
                  {showDayPill && (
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

                  <View style={{ flexDirection: "row", justifyContent: mine ? "flex-end" : "flex-start" }}>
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
                        {bubbleInner}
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
                        {bubbleInner}
                      </View>
                    )}
                  </View>
                </View>
              );
            }}
          />

          <View
            style={[
              styles.composer,
              {
                backgroundColor: colors.card,
                borderTopColor: colors.border,
                paddingBottom: keyboardVisible ? 10 : Math.max(insets.bottom, 10) + 92,
              },
            ]}
          >
            <BouncyPressable
              onPress={() => void pickMedia()}
              disabled={sendMediaMut.isPending}
              style={[styles.composerIconBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              {sendMediaMut.isPending ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <ImageIcon size={19} color={colors.primary} />
              )}
            </BouncyPressable>
            <BouncyPressable
              onPress={() => setShareOpen(true)}
              style={[styles.composerIconBtn, { backgroundColor: colors.warmSoft }]}
            >
              <Share2 size={18} color={colors.warm} />
            </BouncyPressable>
            <TextInput
              value={msgText}
              onChangeText={setMsgText}
              placeholder="Nhắn tin..."
              placeholderTextColor={colors.inkMuted}
              multiline
              style={[styles.chatInput, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
            />
            <BouncyPressable
              disabled={!msgText.trim() || sendMut.isPending}
              onPress={() => sendMut.mutate({ content: msgText.trim() })}
              style={[
                styles.sendBtn,
                { backgroundColor: msgText.trim() ? colors.primary : colors.border },
              ]}
            >
              <Send size={17} color="#FFFFFF" />
            </BouncyPressable>
          </View>
        </KeyboardAvoidingView>

        {/* Share Post / Exercise Modal with 2 Clear Tabs */}
        <Modal visible={shareOpen} transparent animationType="slide" onRequestClose={() => setShareOpen(false)}>
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
              <View style={styles.rowBetween}>
                <Text style={[styles.modalTitle, { color: colors.ink }]}>Chia sẻ vào đoạn chat</Text>
                <Pressable onPress={() => setShareOpen(false)}>
                  <X size={21} color={colors.inkMuted} />
                </Pressable>
              </View>

              <View style={[styles.channelSwitch, { marginHorizontal: 0, backgroundColor: colors.surfaceAlt }]}>
                <BouncyPressable
                  onPress={() => setShareTab("posts")}
                  style={[styles.channelBtn, shareTab === "posts" && { backgroundColor: colors.card }]}
                >
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 12.5,
                      color: shareTab === "posts" ? colors.primary : colors.inkMuted,
                    }}
                  >
                    Bài viết ({sharePosts.length})
                  </Text>
                </BouncyPressable>
                <BouncyPressable
                  onPress={() => setShareTab("exercises")}
                  style={[styles.channelBtn, shareTab === "exercises" && { backgroundColor: colors.card }]}
                >
                  <Text
                    style={{
                      fontWeight: "800",
                      fontSize: 12.5,
                      color: shareTab === "exercises" ? colors.primary : colors.inkMuted,
                    }}
                  >
                    Bài tập ({shareExercises.length})
                  </Text>
                </BouncyPressable>
              </View>

              {shareableQ.isLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
              ) : (
                <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }}>
                  {shareTab === "posts" ? (
                    sharePosts.length === 0 ? (
                      <Text style={{ color: colors.inkMuted, textAlign: "center", paddingVertical: 20 }}>
                        Chưa có bài viết cộng đồng nào để chia sẻ.
                      </Text>
                    ) : (
                      sharePosts.map((p: any, idx: number) => {
                        const pid = p.post_id || p.id;
                        return (
                          <BouncyPressable
                            key={`sp-${pid || idx}`}
                            onPress={() =>
                              sendMut.mutate({
                                content: `Mình chia sẻ bài viết này với bạn: ${p.title}`,
                                message_type: "share_post",
                                attachment: {
                                  post_id: pid,
                                  title: p.title,
                                  topic_code: p.topic_code,
                                  url: p.url,
                                },
                              })
                            }
                            style={[styles.shareRow, { backgroundColor: colors.surfaceAlt }]}
                          >
                            <Users size={16} color={colors.warm} />
                            <View style={{ flex: 1 }}>
                              <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 13.5 }} numberOfLines={1}>
                                {p.title}
                              </Text>
                              {p.excerpt ? (
                                <Text style={{ fontSize: 11.5, color: colors.inkMuted }} numberOfLines={1}>
                                  {p.excerpt}
                                </Text>
                              ) : null}
                            </View>
                          </BouncyPressable>
                        );
                      })
                    )
                  ) : (
                    shareExercises.map((ex: any, idx: number) => (
                      <BouncyPressable
                        key={`sex-${ex.id || idx}`}
                        onPress={() =>
                          sendMut.mutate({
                            content: `Thử bài tập thư giãn này cùng mình nhé: ${ex.title}`,
                            message_type: "share_exercise",
                            attachment: { id: ex.id, title: ex.title, category: ex.category },
                          })
                        }
                        style={[styles.shareRow, { backgroundColor: colors.primarySoft }]}
                      >
                        <Sparkles size={16} color={colors.primary} />
                        <Text style={{ flex: 1, fontWeight: "800", color: colors.ink, fontSize: 13.5 }} numberOfLines={1}>
                          {ex.title}
                        </Text>
                      </BouncyPressable>
                    ))
                  )}
                </ScrollView>
              )}
            </View>
          </View>
        </Modal>

        {/* Report Friend Modal */}
        <Modal visible={reportOpen} transparent animationType="slide" onRequestClose={() => setReportOpen(false)}>
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.modalBackdrop}
          >
            <View style={[styles.modalCard, { backgroundColor: colors.card, maxHeight: "88%" }]}>
              <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: 12 }}>
                <View style={styles.rowBetween}>
                  <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]}>Báo cáo người dùng</Text>
                  <Pressable onPress={() => setReportOpen(false)}>
                    <X size={21} color={colors.inkMuted} />
                  </Pressable>
                </View>
                <Text style={{ fontSize: 13, color: colors.inkMuted, lineHeight: 19 }}>
                  Mô tả hành vi vi phạm để Quản trị viên kiểm tra và bảo vệ an toàn cho bạn.
                </Text>
                <TextInput
                  value={reportReason}
                  onChangeText={setReportReason}
                  placeholder="VD: Quấy rối, gửi nội dung không phù hợp..."
                  placeholderTextColor={colors.inkMuted}
                  multiline
                  style={[styles.modalInput, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                />
                <View style={styles.rowBetween}>
                  <Text style={{ flex: 1, fontSize: 13, color: colors.ink, fontWeight: "600" }}>
                    Cho phép Admin xem đoạn chat này làm minh chứng
                  </Text>
                  <Switch value={allowAdminRead} onValueChange={setAllowAdminRead} />
                </View>
                <BouncyPressable
                  disabled={!reportReason.trim() || reportMut.isPending}
                  onPress={() => reportMut.mutate()}
                  style={[styles.submitBtn, { backgroundColor: colors.danger }]}
                >
                  <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14.5 }}>
                    Gửi báo cáo an toàn
                  </Text>
                </BouncyPressable>
              </ScrollView>
            </View>
          </KeyboardAvoidingView>
        </Modal>
      </SafeAreaView>
    );
  }

  const friends: any[] = friendsQ.data || [];
  const incoming: any[] = requestsQ.data?.incoming || requestsQ.data?.received || [];
  const expertRooms: any[] = expertRoomsQ.data || [];

  return (
    <AppBackground>
    <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]} edges={["top"]}>
      <View style={styles.topHeader}>
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <Text style={[styles.pageTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
            Nhắn tin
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
            <HeartHandshake size={13} color={colors.primary} />
            <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
              Tổng quan phiên
            </Text>
          </BouncyPressable>
        </View>
        <Text style={{ fontSize: 12.5, color: colors.inkMuted }}>
          Trò chuyện bạn bè &amp; tham vấn 1-1 cùng chuyên gia
        </Text>
      </View>

      <View style={[styles.channelSwitch, { backgroundColor: colors.surfaceAlt }]}>
        <BouncyPressable
          onPress={() => setChannelMode("friends")}
          style={[
            styles.channelBtn,
            channelMode === "friends" && { backgroundColor: colors.card },
          ]}
        >
          <Users size={15} color={channelMode === "friends" ? colors.primary : colors.inkMuted} />
          <Text
            style={{
              fontWeight: "800",
              fontSize: 13,
              color: channelMode === "friends" ? colors.primary : colors.inkMuted,
            }}
          >
            Bạn bè ({friends.length})
          </Text>
        </BouncyPressable>

        <BouncyPressable
          onPress={() => setChannelMode("experts")}
          style={[
            styles.channelBtn,
            channelMode === "experts" && { backgroundColor: colors.card },
          ]}
        >
          <HeartHandshake
            size={15}
            color={channelMode === "experts" ? colors.primary : colors.inkMuted}
          />
          <Text
            style={{
              fontWeight: "800",
              fontSize: 13,
              color: channelMode === "experts" ? colors.primary : colors.inkMuted,
            }}
          >
            Chuyên gia (1-1)
          </Text>
        </BouncyPressable>
      </View>

      {channelMode === "friends" ? (
        <>
          <View style={styles.subTabsRow}>
            {(
              [
                { k: "chats", label: "Đoạn chat" },
                { k: "discover", label: "Tìm bạn" },
                { k: "requests", label: `Lời mời (${incoming.length})` },
              ] as const
            ).map((st) => {
              const active = friendTab === st.k;
              return (
                <BouncyPressable
                  key={st.k}
                  onPress={() => setFriendTab(st.k)}
                  style={[
                    styles.subPill,
                    {
                      backgroundColor: active ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: active ? colors.primary : "transparent",
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "800",
                      color: active ? colors.primary : colors.inkMuted,
                    }}
                    numberOfLines={1}
                    adjustsFontSizeToFit
                  >
                    {st.label}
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
                refreshing={manualRefreshing}
                onRefresh={async () => {
                  setManualRefreshing(true);
                  try {
                    await Promise.all([friendsQ.refetch(), requestsQ.refetch()]);
                  } finally {
                    setManualRefreshing(false);
                  }
                }}
                tintColor={colors.primary}
              />
            }
          >
            {friendTab === "chats" ? (
              <>
                {friends.length > 0 && (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 14, paddingVertical: 4 }}
                  >
                    {friends.map((f: any) => {
                      const fname = f.display_name || f.full_name || "Bạn";
                      const fuid = f.user_id || f.friend_id || f.id;
                      return (
                        <Pressable
                          key={`story-${fuid}`}
                          onPress={() => setActiveFriend(f)}
                          style={{ alignItems: "center", width: 64, gap: 5 }}
                        >
                          <View style={[styles.storyRing, { borderColor: colors.primarySoft }]}>
                            {f.avatar_url ? (
                              <AuthImage uri={f.avatar_url} style={styles.storyImg} />
                            ) : (
                              <View style={[styles.storyImg, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                                <Text style={{ fontWeight: "900", fontSize: 18, color: colors.primary }}>
                                  {fname.charAt(0).toUpperCase()}
                                </Text>
                              </View>
                            )}
                            {/* Only render active dot if backend explicitly reports is_online === true */}
                            {f.is_online === true && (
                              <View style={[styles.onlineDot, { borderColor: colors.canvas }]} />
                            )}
                          </View>
                          <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.ink }} numberOfLines={1}>
                            {fname.split(" ").pop()}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}

                {friends.length === 0 ? (
                  <View style={styles.emptyWrap}>
                    <Users size={30} color={colors.inkMuted} />
                    <Text style={{ color: colors.inkMuted, marginTop: 8, textAlign: "center" }}>
                      Chưa có cuộc trò chuyện nào. Chuyển sang “Tìm & Gợi ý bạn” để kết bạn nhé!
                    </Text>
                  </View>
                ) : (
                  friends.map((f: any, idx: number) => {
                    const fname = f.display_name || f.full_name || "Bạn";
                    const fuid = f.user_id || f.friend_id || f.id;
                    const unread = Number(f.unread_count || 0);
                    const relTime = formatRelTime(f.last_message_at);
                    const preview = f.last_message
                      ? `${f.last_message_is_mine ? "Bạn: " : ""}${f.last_message}`
                      : "Nhấn để mở cuộc trò chuyện 1-1";
                    return (
                      <FadeSlideView key={fuid} delay={Math.min(idx * 30, 140)}>
                        <View
                          style={[
                            styles.threadCard,
                            {
                              backgroundColor: unread > 0 ? colors.primarySoft : colors.card,
                              borderColor: unread > 0 ? colors.primary : colors.border,
                            },
                          ]}
                        >
                          <Pressable
                            onPress={() => {
                              setActiveFriend({ ...f, unread_count: 0 });
                              qc.invalidateQueries({ queryKey: ["social-friends"] });
                            }}
                            style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1, minWidth: 0 }}
                          >
                            <View style={{ position: "relative" }}>
                              {f.avatar_url ? (
                                <AuthImage uri={f.avatar_url} style={styles.threadAvatar} />
                              ) : (
                                <View style={[styles.threadAvatar, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                                  <Text style={{ fontWeight: "900", fontSize: 17, color: colors.primary }}>
                                    {fname.charAt(0).toUpperCase()}
                                  </Text>
                                </View>
                              )}
                              <View
                                style={{
                                  position: "absolute",
                                  bottom: 0,
                                  right: 0,
                                  width: 12,
                                  height: 12,
                                  borderRadius: 6,
                                  backgroundColor: f.is_online ? "#22C55E" : "#9CA3AF",
                                  borderWidth: 2,
                                  borderColor: colors.card,
                                }}
                              />
                            </View>
                            <View style={{ flex: 1, minWidth: 0 }}>
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                                <Text
                                  style={{
                                    fontSize: 14.5,
                                    fontWeight: unread > 0 ? "900" : "800",
                                    color: colors.ink,
                                    flex: 1,
                                  }}
                                  numberOfLines={1}
                                >
                                  {fname}
                                </Text>
                                {relTime ? (
                                  <Text
                                    style={{
                                      fontSize: 11,
                                      fontWeight: unread > 0 ? "800" : "600",
                                      color: unread > 0 ? colors.primary : colors.inkMuted,
                                    }}
                                  >
                                    {relTime}
                                  </Text>
                                ) : null}
                              </View>
                              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6, marginTop: 2 }}>
                                <Text
                                  style={{
                                    fontSize: 12.5,
                                    fontWeight: unread > 0 ? "700" : "400",
                                    color: unread > 0 ? colors.ink : colors.inkMuted,
                                    flex: 1,
                                  }}
                                  numberOfLines={1}
                                >
                                  {preview}
                                </Text>
                                {unread > 0 && (
                                  <View
                                    style={{
                                      minWidth: 20,
                                      height: 20,
                                      paddingHorizontal: 6,
                                      borderRadius: 10,
                                      backgroundColor: colors.primary,
                                      alignItems: "center",
                                      justifyContent: "center",
                                    }}
                                  >
                                    <Text style={{ color: "#FFFFFF", fontSize: 10.5, fontWeight: "900" }}>
                                      {unread > 9 ? "9+" : unread}
                                    </Text>
                                  </View>
                                )}
                              </View>
                            </View>
                          </Pressable>

                          <BouncyPressable
                            onPress={() => router.push(`/features/user-profile?userId=${fuid}` as any)}
                            style={[styles.profileChipBtn, { backgroundColor: colors.surfaceAlt }]}
                          >
                            <UserIcon size={16} color={colors.inkMuted} />
                          </BouncyPressable>
                        </View>
                      </FadeSlideView>
                    );
                  })
                )}
              </>
            ) : friendTab === "discover" ? (
              <>
                <View style={[styles.searchBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Search size={17} color={colors.inkMuted} />
                  <TextInput
                    value={searchQ}
                    onChangeText={setSearchQ}
                    placeholder="Tìm kiếm thành viên theo tên..."
                    placeholderTextColor={colors.inkMuted}
                    style={{ flex: 1, color: colors.ink, fontSize: 14 }}
                  />
                </View>

                {suggestionsQ.isLoading ? (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
                ) : (
                  (suggestionsQ.data || []).map((u: any) => {
                    const uid = u.id || u.user_id;
                    const uname = u.display_name || u.full_name || "Thành viên";
                    const rel = u.relation || u.friendship_status || "none";
                    return (
                      <View
                        key={uid}
                        style={[styles.threadCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                      >
                        <Pressable
                          onPress={() => router.push(`/features/user-profile?userId=${uid}` as any)}
                          style={{ flexDirection: "row", alignItems: "center", gap: 11, flex: 1 }}
                        >
                          {u.avatar_url ? (
                            <AuthImage uri={u.avatar_url} style={styles.threadAvatar} />
                          ) : (
                            <View style={[styles.threadAvatar, { backgroundColor: colors.warmSoft, alignItems: "center", justifyContent: "center" }]}>
                              <Text style={{ fontWeight: "900", fontSize: 16, color: colors.warm }}>
                                {uname.charAt(0).toUpperCase()}
                              </Text>
                            </View>
                          )}
                          <View style={{ flex: 1 }}>
                            <Text style={{ fontSize: 14.5, fontWeight: "800", color: colors.ink }} numberOfLines={1}>
                              {uname}
                            </Text>
                            <Text style={{ fontSize: 12, color: colors.inkMuted }} numberOfLines={1}>
                              {u.bio || "Chạm xem trang cá nhân"}
                            </Text>
                          </View>
                        </Pressable>

                        {/* Accurate Relation Button — NEVER show "Kết bạn" for existing friends! */}
                        {rel === "friends" ? (
                          <BouncyPressable
                            onPress={() => setActiveFriend({ user_id: uid, display_name: uname, avatar_url: u.avatar_url })}
                            style={[styles.addBtn, { backgroundColor: colors.primarySoft }]}
                          >
                            <MessageCircle size={14} color={colors.primary} />
                            <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 12 }}>
                              Nhắn tin
                            </Text>
                          </BouncyPressable>
                        ) : rel === "sent" ? (
                          <View style={[styles.addBtn, { backgroundColor: colors.surfaceAlt }]}>
                            <UserCheck size={14} color={colors.inkMuted} />
                            <Text style={{ color: colors.inkMuted, fontWeight: "800", fontSize: 12 }}>
                              Đã gửi
                            </Text>
                          </View>
                        ) : (
                          <BouncyPressable
                            onPress={() => addFriendMut.mutate(uid)}
                            style={[styles.addBtn, { backgroundColor: colors.primary }]}
                          >
                            <UserPlus size={14} color="#FFFFFF" />
                            <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 12 }}>
                              Kết bạn
                            </Text>
                          </BouncyPressable>
                        )}
                      </View>
                    );
                  })
                )}
              </>
            ) : incoming.length === 0 ? (
              <View style={styles.emptyWrap}>
                <Text style={{ color: colors.inkMuted }}>Không có lời mời kết bạn nào đang chờ.</Text>
              </View>
            ) : (
              incoming.map((r: any) => (
                <View
                  key={r.id}
                  style={[styles.threadCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 14.5 }}>
                      {r.sender_name || r.sender_display_name || "Người dùng"}
                    </Text>
                    <Text style={{ color: colors.inkMuted, fontSize: 12 }}>Muốn kết bạn với bạn</Text>
                  </View>
                  <BouncyPressable
                    onPress={() => handleReqMut.mutate({ id: r.id, action: "accept" })}
                    style={[styles.circleBtn, { backgroundColor: colors.primary }]}
                  >
                    <Check size={16} color="#FFFFFF" />
                  </BouncyPressable>
                  <BouncyPressable
                    onPress={() => handleReqMut.mutate({ id: r.id, action: "decline" })}
                    style={[styles.circleBtn, { backgroundColor: colors.surfaceAlt }]}
                  >
                    <X size={16} color={colors.inkMuted} />
                  </BouncyPressable>
                </View>
              ))
            )}
          </ScrollView>
        </>
      ) : (
        /* EXPERT 1-1 CONSULTATION ROOMS — shows real peer_display_name! */
        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={manualRefreshing}
              onRefresh={async () => {
                setManualRefreshing(true);
                try {
                  await expertRoomsQ.refetch();
                } finally {
                  setManualRefreshing(false);
                }
              }}
              tintColor={colors.primary}
            />
          }
        >
          <View style={[styles.infoBanner, { backgroundColor: colors.primarySoft }]}>
            <Shield size={16} color={colors.primary} />
            <Text style={{ flex: 1, fontSize: 12.5, color: colors.primary, fontWeight: "700" }}>
              Phòng nhắn tin 1-1 gắn với lịch hẹn tham vấn cùng Chuyên gia được mã hóa bảo mật.
            </Text>
          </View>

          {expertRoomsQ.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
          ) : expertRooms.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Lock size={28} color={colors.inkMuted} />
              <Text style={{ color: colors.inkMuted, marginTop: 8, textAlign: "center" }}>
                Bạn chưa có phòng tham vấn nào với Chuyên gia. Đặt lịch ngay để mở phòng chat 1-1!
              </Text>
              <BouncyPressable
                onPress={() => router.push("/(user)/experts")}
                style={[styles.bookCta, { backgroundColor: colors.primary }]}
              >
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13.5 }}>
                  Tìm Chuyên gia & Đặt lịch
                </Text>
              </BouncyPressable>
            </View>
          ) : (
            expertRooms.map((room: any) => {
              const roomId = room.appointment_id || room.room_id || room.id;
              const partner =
                room.peer_display_name ||
                room.partner_name ||
                room.professional_name ||
                "Chuyên gia Tham vấn";
              const isReadOnly = room.can_send === false || room.appointment_status === "completed";
              return (
                <BouncyPressable
                  key={roomId}
                  onPress={() =>
                    router.push(
                      `/consultation/${roomId}?peerName=${encodeURIComponent(partner)}&peerRole=${room.peer_role || "professional"}` as any
                    )
                  }
                  style={[styles.threadCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={{ position: "relative" }}>
                    <View style={[styles.threadAvatar, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                      <HeartHandshake size={20} color={colors.primary} />
                    </View>
                    <View
                      style={{
                        position: "absolute",
                        bottom: 0,
                        right: 0,
                        width: 12,
                        height: 12,
                        borderRadius: 6,
                        backgroundColor: room.peer_is_online ? "#22C55E" : "#9CA3AF",
                        borderWidth: 2,
                        borderColor: colors.card,
                      }}
                    />
                  </View>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                      <Text style={{ fontSize: 14.5, fontWeight: "800", color: colors.ink, flex: 1 }} numberOfLines={1}>
                        {partner}
                      </Text>
                      {room.last_message_at ? (
                        <Text style={{ fontSize: 11, color: colors.inkMuted, fontWeight: "600" }}>
                          {formatRelTime(room.last_message_at)}
                        </Text>
                      ) : null}
                    </View>
                    <Text style={{ fontSize: 12.5, color: colors.inkMuted, marginTop: 2 }} numberOfLines={1}>
                      {room.last_message_preview ||
                        room.last_message ||
                        (room.scheduled_time
                          ? `Lịch hẹn: ${new Date(room.scheduled_time).toLocaleString("vi-VN")}`
                          : "Nhấn để vào phòng tham vấn 1-1")}
                    </Text>
                  </View>
                  <View
                    style={[
                      styles.statusChip,
                      { backgroundColor: isReadOnly ? colors.surfaceAlt : colors.primarySoft },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 11,
                        fontWeight: "800",
                        color: isReadOnly ? colors.inkMuted : colors.primary,
                      }}
                    >
                      {isReadOnly ? "Chỉ đọc" : "Đang mở"}
                    </Text>
                  </View>
                </BouncyPressable>
              );
            })
          )}
        </ScrollView>
      )}
    </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  topHeader: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8 },
  pageTitle: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  channelSwitch: {
    flexDirection: "row",
    marginHorizontal: 16,
    padding: 4,
    borderRadius: 18,
    gap: 6,
  },
  channelBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: 14,
  },
  subTabsRow: {
    flexDirection: "row",
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 4,
    gap: 8,
  },
  subPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
  },
  scroll: { padding: 16, paddingBottom: 118, gap: 11 },
  storyRing: {
    width: 58,
    height: 58,
    borderRadius: 29,
    borderWidth: 2,
    padding: 2,
    position: "relative",
  },
  storyImg: { width: "100%", height: "100%", borderRadius: 26 },
  onlineDot: {
    position: "absolute",
    right: 1,
    bottom: 1,
    width: 13,
    height: 13,
    borderRadius: 6.5,
    backgroundColor: "#22C55E",
    borderWidth: 2,
  },
  threadCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 13,
    borderRadius: 20,
    borderWidth: 1,
  },
  threadAvatar: { width: 48, height: 48, borderRadius: 24 },
  profileChipBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  addBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 14,
  },
  circleBtn: { width: 36, height: 36, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  infoBanner: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 16 },
  statusChip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  emptyWrap: { alignItems: "center", paddingTop: 48, paddingHorizontal: 24 },
  bookCta: { marginTop: 14, paddingHorizontal: 18, paddingVertical: 12, borderRadius: 16 },
  chatHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: 1,
  },
  headerIconBtn: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  chatHeaderUser: { flexDirection: "row", alignItems: "center", gap: 10, flex: 1 },
  chatHeaderAvatar: { width: 38, height: 38, borderRadius: 19 },
  chatName: { fontSize: 15.5, fontWeight: "900" },
  bubble: {
    maxWidth: "82%",
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 20,
    borderWidth: 1,
  },
  msgImg: { width: 210, height: 155, borderRadius: 12, marginBottom: 6 },
  shareCard: { padding: 10, borderRadius: 12, marginBottom: 6 },
  composer: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 7,
    paddingHorizontal: 12,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  composerIconBtn: { width: 40, height: 40, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  chatInput: {
    flex: 1,
    minHeight: 40,
    maxHeight: 100,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 9,
    fontSize: 14.5,
  },
  sendBtn: { width: 40, height: 40, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32, gap: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "900" },
  shareRow: { flexDirection: "row", alignItems: "center", gap: 10, padding: 13, borderRadius: 14 },
  modalInput: { borderRadius: 14, padding: 12, minHeight: 84, textAlignVertical: "top", fontSize: 14 },
  submitBtn: { height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center" },
});
