import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BookOpen,
  FileText,
  Image as ImageIcon,
  Lock,
  Send,
  Share2,
  Sparkles,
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

export default function ConsultationChatScreen() {
  const { id, peerName: paramPeerName, peerRole: paramPeerRole } = useLocalSearchParams<{
    id: string;
    peerName?: string;
    peerRole?: string;
  }>();
  const router = useRouter();
  const { colors } = useTheme();
  const { user, activeSpace } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const listRef = useRef<FlatList>(null);

  const [text, setText] = useState("");
  const [showSummary, setShowSummary] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareTab, setShareTab] = useState<"posts" | "exercises">("exercises");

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
    return rows.find((r) => r.appointment_id === id || r.room_id === id) || null;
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

  const msgsQ = useQuery({
    queryKey: ["consultation-messages", id],
    enabled: Boolean(id),
    refetchInterval: 3500,
    queryFn: async () => api.get<any>(`/appointments/${id}/messages`),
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
      api.post(`/appointments/${id}/messages`, {
        content: payload.content,
        message_type: payload.message_type || "text",
        attachment: payload.attachment,
      }),
    onSuccess: () => {
      setText("");
      setShareOpen(false);
      qc.invalidateQueries({ queryKey: ["consultation-messages", id] });
      qc.invalidateQueries({ queryKey: ["consultation-chat-rooms"] });
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    },
    onError: (e: any) => {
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
      return api.postForm(`/appointments/${id}/messages/media`, fd);
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["consultation-messages", id] });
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

  const payload = msgsQ.data;
  const messages: ChatMsg[] = Array.isArray(payload)
    ? payload
    : payload?.items || payload?.messages || [];

  const readOnly = Boolean(
    roomMeta?.can_send === false ||
      roomMeta?.appointment_status === "completed" ||
      roomMeta?.appointment_status === "cancelled" ||
      payload?.read_only
  );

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
          summaryQ.data?.shareable_summary ? (
            <BouncyPressable
              onPress={() => setShowSummary((v) => !v)}
              style={[styles.sumBtn, { backgroundColor: colors.primarySoft }]}
            >
              <FileText size={16} color={colors.primary} />
            </BouncyPressable>
          ) : null
        }
      />

      {showSummary && summaryQ.data?.shareable_summary ? (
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
            {summaryQ.data.shareable_summary}
          </Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        {msgsQ.isLoading ? (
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
                <Lock size={24} color={colors.inkMuted} />
                <Text style={{ color: colors.inkMuted, marginTop: 8, textAlign: "center", lineHeight: 20 }}>
                  Phòng tham vấn 1-1 cùng {peerDisplayName} được mã hóa bảo mật. Bạn có thể nhắn tin, gửi ảnh/video hoặc chia sẻ bài viết, bài tập thư giãn.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const mine = item.sender_role
                ? item.sender_role === viewerRole
                : item.sender_user_id === user?.id;
              const isShare =
                item.message_type === "share_post" || item.message_type === "share_exercise";

              return (
                <View style={[styles.msgCol, mine ? { alignItems: "flex-end" } : { alignItems: "flex-start" }]}>
                  {!mine && item.sender_display_name ? (
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted, marginBottom: 3, marginLeft: 4 }}>
                      {item.sender_display_name}
                    </Text>
                  ) : null}
                  <View
                    style={[
                      styles.bubble,
                      mine
                        ? {
                            backgroundColor: colors.primary,
                            borderColor: colors.primary,
                            borderBottomRightRadius: 6,
                          }
                        : {
                            backgroundColor: colors.card,
                            borderColor: colors.border,
                            borderBottomLeftRadius: 6,
                          },
                    ]}
                  >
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
                              ? "rgba(255,255,255,0.16)"
                              : colors.surfaceAlt,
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
                              fontSize: 11,
                              fontWeight: "800",
                              color: mine ? "rgba(255,255,255,0.88)" : colors.primary,
                            }}
                          >
                            {item.message_type === "share_post"
                              ? "BÀI VIẾT ĐƯỢC CHIA SẺ"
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
                          {item.attachment.title || "Nội dung được chia sẻ"}
                        </Text>
                        <Text
                          style={{
                            fontSize: 11.5,
                            fontWeight: "700",
                            color: mine ? "rgba(255,255,255,0.82)" : colors.primary,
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
                          lineHeight: 20,
                        }}
                      >
                        {item.content}
                      </Text>
                    ) : null}
                    {item.created_at ? (
                      <Text
                        style={{
                          color: mine ? "rgba(255,255,255,0.75)" : colors.inkMuted,
                          fontSize: 10,
                          marginTop: 4,
                          textAlign: "right",
                        }}
                      >
                        {new Date(item.created_at).toLocaleTimeString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </Text>
                    ) : null}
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
              { backgroundColor: colors.surfaceAlt, borderTopColor: colors.border },
            ]}
          >
            <Lock size={15} color={colors.inkMuted} />
            <Text style={{ color: colors.inkMuted, fontSize: 13 }}>
              Buổi tham vấn đã kết thúc — bạn chỉ có thể xem lại nội dung.
            </Text>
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
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: shareTab === "exercises" ? "#FFFFFF" : colors.inkMuted,
                  }}
                >
                  Bài tập chăm sóc ({shareExercises.length})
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
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: shareTab === "posts" ? "#FFFFFF" : colors.inkMuted,
                  }}
                >
                  Bài viết Cộng đồng ({sharePosts.length})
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
