import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import * as ImagePicker from "expo-image-picker";
import {
  Check,
  Image as ImageIcon,
  MessageCircle,
  Search,
  Send,
  UserPlus,
  Users,
  X,
} from "lucide-react-native";
import { api, resolveMediaUrl } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

export default function SocialMessagesScreen() {
  const { colors } = useTheme();
  const { user } = useAuth();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [tab, setTab] = useState<"friends" | "discover" | "requests">("friends");
  const [activeFriend, setActiveFriend] = useState<any>(null);
  const [searchQ, setSearchQ] = useState("");
  const [msgText, setMsgText] = useState("");
  const listRef = useRef<FlatList>(null);

  const friendsQ = useQuery({
    queryKey: ["social-friends"],
    queryFn: async () => {
      const res = await api.get<any>("/social/friends");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const suggestionsQ = useQuery({
    queryKey: ["social-suggestions", searchQ],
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
    queryFn: async () => {
      const res = await api.get<any>("/social/friends/requests");
      return res;
    },
  });

  const activeFriendId = activeFriend?.user_id || activeFriend?.friend_id || activeFriend?.id;

  const threadQ = useQuery({
    queryKey: ["social-thread", activeFriendId],
    enabled: Boolean(activeFriendId),
    refetchInterval: 4000,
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
      showToast({ title: "Đã gửi lời mời kết bạn!", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Thông báo", e?.message || "Không gửi được lời mời."),
  });

  const handleReqMut = useMutation({
    mutationFn: async ({ id, action }: { id: string; action: "accept" | "decline" }) =>
      api.patch(`/social/friends/requests/${id}`, { action }),
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["social-requests"] });
      qc.invalidateQueries({ queryKey: ["social-friends"] });
      showToast({
        title: vars.action === "accept" ? "Đã kết bạn!" : "Đã từ chối lời mời",
        tone: "success",
      });
    },
  });

  const sendMut = useMutation({
    mutationFn: async (content: string) =>
      api.post(`/social/messages/${activeFriendId}`, { content, message_type: "text" }),
    onSuccess: () => {
      setMsgText("");
      qc.invalidateQueries({ queryKey: ["social-thread", activeFriendId] });
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 100);
    },
  });

  const sendMediaMut = useMutation({
    mutationFn: async (asset: ImagePicker.ImagePickerAsset) => {
      const fd = new FormData();
      fd.append("file", {
        uri: asset.uri,
        name: asset.fileName || "image.jpg",
        type: asset.mimeType || "image/jpeg",
      } as any);
      fd.append("caption", msgText.trim());
      return api.postForm(`/social/messages/${activeFriendId}/media`, fd);
    },
    onSuccess: () => {
      setMsgText("");
      qc.invalidateQueries({ queryKey: ["social-thread", activeFriendId] });
    },
    onError: (e: any) => Alert.alert("Lỗi gửi ảnh", e?.message || "Thử lại sau."),
  });

  const pickImage = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.75,
    });
    if (!res.canceled && res.assets[0]) {
      sendMediaMut.mutate(res.assets[0]);
    }
  };

  if (activeFriend) {
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.chatHeader, { borderBottomColor: colors.border }]}>
          <BouncyPressable
            onPress={() => setActiveFriend(null)}
            style={[styles.backPill, { backgroundColor: colors.surfaceAlt }]}
          >
            <Text style={{ color: colors.text, fontWeight: "700" }}>← Danh sách</Text>
          </BouncyPressable>
          <Text style={[styles.chatName, { color: colors.text }]} numberOfLines={1}>
            {activeFriend.display_name || activeFriend.full_name || "Bạn bè"}
          </Text>
        </View>

        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <FlatList
            ref={listRef}
            data={threadQ.data || []}
            keyExtractor={(m: any) => m.id}
            contentContainerStyle={{ padding: 14, gap: 10 }}
            onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
            renderItem={({ item }: any) => {
              const mine = item.sender_id === user?.id || item.sender_user_id === user?.id;
              const imgUri = item.media_url ? resolveMediaUrl(item.media_url) : null;
              return (
                <View style={{ flexDirection: "row", justifyContent: mine ? "flex-end" : "flex-start" }}>
                  <View
                    style={[
                      styles.bubble,
                      {
                        backgroundColor: mine ? colors.primary : colors.surface,
                        borderColor: mine ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    {imgUri ? <Image source={{ uri: imgUri }} style={styles.msgImg} /> : null}
                    {item.content ? (
                      <Text style={{ color: mine ? "#FFFFFF" : colors.text, fontSize: 14.5 }}>
                        {item.content}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );
            }}
          />

          <View
            style={[
              styles.composer,
              { backgroundColor: colors.surface, borderTopColor: colors.border },
            ]}
          >
            <BouncyPressable
              onPress={pickImage}
              style={[styles.iconBtn, { backgroundColor: colors.surfaceAlt }]}
            >
              <ImageIcon size={20} color={colors.primary} />
            </BouncyPressable>
            <TextInput
              value={msgText}
              onChangeText={setMsgText}
              placeholder="Nhắn tin..."
              placeholderTextColor={colors.textMuted}
              style={[styles.chatInput, { backgroundColor: colors.surfaceAlt, color: colors.text }]}
            />
            <BouncyPressable
              disabled={!msgText.trim() || sendMut.isPending}
              onPress={() => sendMut.mutate(msgText.trim())}
              style={[
                styles.sendBtn,
                { backgroundColor: msgText.trim() ? colors.primary : colors.border },
              ]}
            >
              <Send size={18} color="#FFFFFF" />
            </BouncyPressable>
          </View>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const incoming: any[] = requestsQ.data?.incoming || requestsQ.data?.received || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Bạn bè & Nhắn tin"
        subtitle="Kết nối đồng hành an toàn"
      />

      <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
        {(
          [
            { k: "friends", label: `Bạn bè (${(friendsQ.data || []).length})` },
            { k: "discover", label: "Gợi ý kết bạn" },
            { k: "requests", label: `Lời mời (${incoming.length})` },
          ] as const
        ).map((s) => (
          <BouncyPressable
            key={s.k}
            onPress={() => setTab(s.k)}
            style={[styles.segBtn, tab === s.k && { backgroundColor: colors.surface }]}
          >
            <Text
              style={{
                fontWeight: "700",
                fontSize: 12.5,
                color: tab === s.k ? colors.primary : colors.textMuted,
              }}
            >
              {s.label}
            </Text>
          </BouncyPressable>
        ))}
      </View>

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {tab === "friends" ? (
          (friendsQ.data || []).length === 0 ? (
            <View style={styles.emptyWrap}>
              <Users size={28} color={colors.textMuted} />
              <Text style={{ color: colors.textMuted, marginTop: 8 }}>
                Chưa có bạn bè nào. Chuyển sang “Gợi ý kết bạn” để kết nối nhé!
              </Text>
            </View>
          ) : (
            (friendsQ.data || []).map((f: any, idx: number) => (
              <FadeSlideView key={f.user_id || f.id} delay={idx * 40}>
                <BouncyPressable
                  onPress={() => setActiveFriend(f)}
                  style={[
                    styles.userCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
                    <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 16 }}>
                      {(f.display_name || f.full_name || "U")[0].toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "800", color: colors.text, fontSize: 15 }}>
                      {f.display_name || f.full_name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12.5 }} numberOfLines={1}>
                      {f.last_message || "Nhấn để mở cuộc trò chuyện"}
                    </Text>
                  </View>
                  <MessageCircle size={20} color={colors.primary} />
                </BouncyPressable>
              </FadeSlideView>
            ))
          )
        ) : tab === "discover" ? (
          <>
            <View
              style={[
                styles.searchBox,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <Search size={17} color={colors.textMuted} />
              <TextInput
                value={searchQ}
                onChangeText={setSearchQ}
                placeholder="Tìm bạn theo tên..."
                placeholderTextColor={colors.textMuted}
                style={{ flex: 1, color: colors.text, fontSize: 14 }}
              />
            </View>
            {suggestionsQ.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 20 }} />
            ) : (
              (suggestionsQ.data || []).map((u: any) => (
                <View
                  key={u.id || u.user_id}
                  style={[
                    styles.userCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.avatar, { backgroundColor: colors.accentSoft }]}>
                    <Text style={{ color: colors.accent, fontWeight: "800", fontSize: 16 }}>
                      {(u.display_name || u.full_name || "U")[0].toUpperCase()}
                    </Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontWeight: "800", color: colors.text, fontSize: 15 }}>
                      {u.display_name || u.full_name}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                      {u.bio || "Thành viên cộng đồng Mind Trace"}
                    </Text>
                  </View>
                  <BouncyPressable
                    onPress={() => addFriendMut.mutate(u.id || u.user_id)}
                    style={[styles.reqBtn, { backgroundColor: colors.primary }]}
                  >
                    <UserPlus size={15} color="#FFFFFF" />
                    <Text style={{ color: "#FFFFFF", fontWeight: "700", fontSize: 12 }}>
                      Kết bạn
                    </Text>
                  </BouncyPressable>
                </View>
              ))
            )}
          </>
        ) : incoming.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Text style={{ color: colors.textMuted }}>Không có lời mời kết bạn nào đang chờ.</Text>
          </View>
        ) : (
          incoming.map((r: any) => (
            <View
              key={r.id}
              style={[
                styles.userCard,
                { backgroundColor: colors.surface, borderColor: colors.border },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={{ fontWeight: "800", color: colors.text }}>
                  {r.sender_name || r.sender_display_name || "Người dùng"}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                  Muốn kết bạn với bạn
                </Text>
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
                <X size={16} color={colors.textMuted} />
              </BouncyPressable>
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  segRow: { flexDirection: "row", margin: 16, marginBottom: 4, padding: 4, borderRadius: 16 },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  scroll: { padding: 16, gap: 10, paddingBottom: 36 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1,
  },
  userCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  reqBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  circleBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyWrap: { alignItems: "center", paddingTop: 48, paddingHorizontal: 24 },
  chatHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backPill: { paddingHorizontal: 12, paddingVertical: 7, borderRadius: 12 },
  chatName: { fontSize: 17, fontWeight: "800", flex: 1 },
  bubble: {
    maxWidth: "78%",
    paddingHorizontal: 13,
    paddingVertical: 10,
    borderRadius: 18,
    borderWidth: 1,
  },
  msgImg: { width: 190, height: 140, borderRadius: 12, marginBottom: 6 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  iconBtn: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  chatInput: { flex: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14.5 },
  sendBtn: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
