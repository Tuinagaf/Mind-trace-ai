import React, { useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import { FileText, Image as ImageIcon, Lock, Send } from "lucide-react-native";
import { api } from "@/api/client";
import { useAuth } from "@/auth/AuthContext";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { AuthImage } from "@/components/AuthImage";

type ChatMsg = {
  id: string;
  sender_role?: "user" | "professional" | string;
  sender_display_name?: string;
  sender_user_id?: string;
  content: string;
  message_type?: string;
  media_url?: string | null;
  created_at?: string;
};

export default function ConsultationChatScreen() {
  const { id, peerName: paramPeerName, peerRole: paramPeerRole } = useLocalSearchParams<{
    id: string;
    peerName?: string;
    peerRole?: string;
  }>();
  const { colors } = useTheme();
  const { user, activeSpace } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const listRef = useRef<FlatList>(null);
  const [text, setText] = useState("");
  const [showSummary, setShowSummary] = useState(false);

  // Fetch room metadata so header ALWAYS shows real Expert/Client name & exact viewer role!
  const roomsQ = useQuery({
    queryKey: ["consultation-chat-rooms"],
    queryFn: async () => {
      const res = await api.get<any>("/consultation-chat/rooms?limit=50");
      return Array.isArray(res) ? res : res?.items || [];
    },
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
    mutationFn: async (content: string) =>
      api.post(`/appointments/${id}/messages`, { content, message_type: "text" }),
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["consultation-messages", id] });
      qc.invalidateQueries({ queryKey: ["consultation-chat-rooms"] });
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    },
    onError: (e: any) => {
      Alert.alert("Không gửi được", e?.message || "Phòng chat có thể đã đóng.");
    },
  });

  const mediaMut = useMutation({
    mutationFn: async (asset: ImagePicker.ImagePickerAsset) => {
      const fd = new FormData();
      fd.append("file", {
        uri: asset.uri,
        name: asset.fileName || "photo.jpg",
        type: asset.mimeType || "image/jpeg",
      } as any);
      fd.append("caption", text.trim());
      return api.postForm(`/appointments/${id}/messages/media`, fd);
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["consultation-messages", id] });
      showToast({ title: "Đã gửi hình ảnh", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi gửi ảnh", e?.message || "Vui lòng thử lại."),
  });

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.78,
    });
    if (!res.canceled && res.assets[0]) {
      mediaMut.mutate(res.assets[0]);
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
                  Phòng tham vấn 1-1 cùng {peerDisplayName} được mã hóa bảo mật. Hãy gửi tin nhắn đầu tiên.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              // Accurately align by sender_role vs viewerRole (fallback sender_user_id)
              const mine = item.sender_role
                ? item.sender_role === viewerRole
                : item.sender_user_id === user?.id;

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
              onPress={() => void pickImage()}
              disabled={mediaMut.isPending}
              style={[styles.iconBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              {mediaMut.isPending ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <ImageIcon size={20} color={colors.primary} />
              )}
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
              onPress={() => sendMut.mutate(text.trim())}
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
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
  },
  iconBtn: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  input: {
    flex: 1,
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxHeight: 110,
    fontSize: 14.5,
  },
  sendBtn: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
