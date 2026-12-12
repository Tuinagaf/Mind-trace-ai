import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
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
import { api, resolveMediaUrl } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable } from "../../src/components/MotionPrimitives";

type ChatMsg = {
  id: string;
  sender_user_id: string;
  sender_role?: string;
  content: string;
  message_type?: string;
  media_url?: string;
  created_at: string;
};

export default function ConsultationChatScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const { user } = useAuth();
  const { showToast } = useToast();
  const qc = useQueryClient();
  const listRef = useRef<FlatList>(null);
  const [text, setText] = useState("");
  const [showSummary, setShowSummary] = useState(false);

  const msgsQ = useQuery({
    queryKey: ["consultation-messages", id],
    enabled: Boolean(id),
    refetchInterval: 4000,
    queryFn: async () => {
      const res = await api.get<any>(`/appointments/${id}/messages`);
      return res;
    },
  });

  const summaryQ = useQuery({
    queryKey: ["consultation-summary", id],
    enabled: Boolean(id),
    queryFn: async () => {
      try {
        const res = await api.get<any>(`/appointments/${id}/summary`);
        return res;
      } catch {
        return null;
      }
    },
  });

  const sendMut = useMutation({
    mutationFn: async (content: string) => {
      return api.post(`/appointments/${id}/messages`, { content, message_type: "text" });
    },
    onSuccess: () => {
      setText("");
      qc.invalidateQueries({ queryKey: ["consultation-messages", id] });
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
      showToast({ title: "Đã gửi hình ảnh", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi gửi ảnh", e?.message || "Vui lòng thử lại."),
  });

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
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
    payload?.read_only ||
      payload?.appointment_status === "completed" ||
      payload?.appointment_status === "cancelled"
  );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Phòng Tham vấn 1-1"
        subtitle={readOnly ? "Buổi đã hoàn tất • Chế độ chỉ đọc" : "Mã hóa riêng tư 1-1"}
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
          <Text style={[styles.summaryBody, { color: colors.text }]}>
            {summaryQ.data.shareable_summary}
          </Text>
        </View>
      ) : null}

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {msgsQ.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : (
          <FlatList
            ref={listRef}
            data={messages}
            keyExtractor={(item) => item.id}
            contentContainerStyle={styles.list}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            ListEmptyComponent={
              <View style={styles.emptyWrap}>
                <Lock size={24} color={colors.textMuted} />
                <Text style={{ color: colors.textMuted, marginTop: 8, textAlign: "center" }}>
                  Tin nhắn tham vấn 1-1 được mã hóa bảo mật. Hãy bắt đầu cuộc trò chuyện.
                </Text>
              </View>
            }
            renderItem={({ item }) => {
              const mine = item.sender_user_id === user?.id;
              const imgUri = item.media_url ? resolveMediaUrl(item.media_url) : null;
              return (
                <View style={[styles.msgRow, mine ? styles.msgRight : styles.msgLeft]}>
                  <View
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: mine ? colors.primary : colors.surface,
                        borderColor: mine ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    {imgUri ? (
                      <Image source={{ uri: imgUri }} style={styles.msgImage} />
                    ) : null}
                    {item.content ? (
                      <Text
                        style={{
                          color: mine ? "#FFFFFF" : colors.text,
                          fontSize: 14.5,
                          lineHeight: 20,
                        }}
                      >
                        {item.content}
                      </Text>
                    ) : null}
                    <Text
                      style={{
                        color: mine ? "rgba(255,255,255,0.75)" : colors.textMuted,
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
            <Lock size={15} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, fontSize: 13 }}>
              Buổi tham vấn đã kết thúc — bạn chỉ có thể xem lại nội dung.
            </Text>
          </View>
        ) : (
          <View
            style={[
              styles.composer,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <BouncyPressable
              onPress={pickImage}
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
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, color: colors.text },
              ]}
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
  summaryBanner: {
    margin: 12,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  summaryTitle: { fontSize: 13, fontWeight: "800", marginBottom: 4 },
  summaryBody: { fontSize: 13.5, lineHeight: 20 },
  list: { padding: 14, gap: 10 },
  emptyWrap: { alignItems: "center", paddingTop: 60, paddingHorizontal: 28 },
  msgRow: { flexDirection: "row" },
  msgRight: { justifyContent: "flex-end" },
  msgLeft: { justifyContent: "flex-start" },
  bubble: {
    maxWidth: "80%",
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1,
  },
  msgImage: { width: 200, height: 150, borderRadius: 12, marginBottom: 6 },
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
    padding: 10,
    borderTopWidth: 1,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  input: {
    flex: 1,
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 10,
    maxHeight: 110,
    fontSize: 14.5,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
});
