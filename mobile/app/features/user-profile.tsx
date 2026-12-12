import React from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Calendar,
  Lock,
  MessageCircle,
  ShieldCheck,
  UserCheck,
  UserPlus,
} from "lucide-react-native";
import { api, resolveMediaUrl } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";

export default function UserPublicProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const profileQ = useQuery({
    queryKey: ["social-user-profile", userId],
    enabled: Boolean(userId),
    queryFn: async () => api.get<any>(`/social/users/${userId}/profile`),
  });

  const addFriendMut = useMutation({
    mutationFn: async () => api.post("/social/friends/request", { receiver_id: userId }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-user-profile", userId] });
      showToast({ title: "Đã gửi lời mời kết bạn!", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Thông báo", e?.message || "Không thể gửi lời mời."),
  });

  const p = profileQ.data;
  const avatarUri = resolveMediaUrl(p?.avatar_url);
  const displayName = p?.display_name || p?.full_name || "Thành viên";
  const posts: any[] = Array.isArray(p?.posts) ? p.posts : [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <ScreenHeader
        title="Trang cá nhân"
        subtitle={displayName}
      />

      {profileQ.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : !p ? (
        <View style={styles.center}>
          <Lock size={28} color={colors.inkMuted} />
          <Text style={{ color: colors.inkMuted, marginTop: 8, textAlign: "center", paddingHorizontal: 24 }}>
            Người dùng này đang bật chế độ riêng tư hoặc không tìm thấy hồ sơ.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <FadeSlideView>
            <View style={[styles.heroCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              {avatarUri ? (
                <Image source={{ uri: avatarUri }} style={styles.avatar} />
              ) : (
                <View style={[styles.avatar, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                  <Text style={{ fontSize: 30, fontWeight: "900", color: colors.primary }}>
                    {displayName.charAt(0).toUpperCase()}
                  </Text>
                </View>
              )}

              <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
                <Text style={[styles.name, { color: colors.ink }]}>{displayName}</Text>
                {(p.role === "professional" || p.role === "admin") && (
                  <ShieldCheck size={17} color={colors.primary} />
                )}
              </View>

              {p.role ? (
                <View style={[styles.rolePill, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
                    {p.role === "professional"
                      ? "Chuyên gia Tâm lý"
                      : p.role === "admin"
                      ? "Quản trị viên"
                      : "Thành viên Cộng đồng"}
                  </Text>
                </View>
              ) : null}

              {p.can_view_profile === false ? (
                <View style={[styles.lockBox, { backgroundColor: colors.surfaceAlt }]}>
                  <Lock size={16} color={colors.inkMuted} />
                  <Text style={{ flex: 1, fontSize: 13, color: colors.inkMuted }}>
                    Trang cá nhân này chỉ hiển thị cho bạn bè hoặc đang ở chế độ riêng tư.
                  </Text>
                </View>
              ) : (
                <>
                  {p.bio ? (
                    <Text style={[styles.bio, { color: colors.textSecondary }]}>{p.bio}</Text>
                  ) : null}
                  {p.birth_date || p.gender ? (
                    <View style={{ flexDirection: "row", gap: 12, marginTop: 4 }}>
                      {p.gender ? (
                        <Text style={{ fontSize: 12.5, color: colors.inkMuted }}>
                          Giới tính: {p.gender}
                        </Text>
                      ) : null}
                      {p.birth_date ? (
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Calendar size={12} color={colors.inkMuted} />
                          <Text style={{ fontSize: 12.5, color: colors.inkMuted }}>
                            {p.birth_date}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  ) : null}
                </>
              )}

              {/* Action Buttons */}
              {!p.is_self && (
                <View style={styles.actionsRow}>
                  {p.is_friend || p.friendship_status === "friends" ? (
                    <BouncyPressable
                      onPress={() => router.push("/(user)/messages")}
                      style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                    >
                      <MessageCircle size={16} color="#FFFFFF" />
                      <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>
                        Nhắn tin
                      </Text>
                    </BouncyPressable>
                  ) : p.friendship_status === "pending_sent" ? (
                    <View style={[styles.primaryBtn, { backgroundColor: colors.surfaceAlt }]}>
                      <UserCheck size={16} color={colors.inkMuted} />
                      <Text style={{ color: colors.inkMuted, fontWeight: "800", fontSize: 14 }}>
                        Đã gửi lời mời
                      </Text>
                    </View>
                  ) : (
                    <BouncyPressable
                      disabled={addFriendMut.isPending}
                      onPress={() => addFriendMut.mutate()}
                      style={[styles.primaryBtn, { backgroundColor: colors.primary }]}
                    >
                      <UserPlus size={16} color="#FFFFFF" />
                      <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>
                        Kết bạn
                      </Text>
                    </BouncyPressable>
                  )}
                </View>
              )}
            </View>
          </FadeSlideView>

          {posts.length > 0 && (
            <FadeSlideView delay={70}>
              <Text style={[styles.secHead, { color: colors.ink }]}>
                Bài viết đã chia sẻ ({posts.length})
              </Text>
              <View style={{ gap: 10 }}>
                {posts.map((post: any) => (
                  <BouncyPressable
                    key={post.id}
                    onPress={() => router.push(`/features/community-post?id=${post.id}` as any)}
                    style={[styles.postCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                  >
                    {post.title ? (
                      <Text style={{ fontWeight: "800", fontSize: 15, color: colors.ink }}>
                        {post.title}
                      </Text>
                    ) : null}
                    <Text style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 }} numberOfLines={3}>
                      {post.content}
                    </Text>
                  </BouncyPressable>
                ))}
              </View>
            </FadeSlideView>
          )}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  heroCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 20,
    alignItems: "center",
    gap: 8,
  },
  avatar: { width: 86, height: 86, borderRadius: 43 },
  name: { fontSize: 20, fontWeight: "900" },
  rolePill: { paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999 },
  bio: { fontSize: 13.5, textAlign: "center", lineHeight: 20, marginTop: 4 },
  lockBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 14,
    width: "100%",
    marginTop: 6,
  },
  actionsRow: { flexDirection: "row", gap: 10, width: "100%", marginTop: 10 },
  primaryBtn: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 46,
    borderRadius: 16,
  },
  secHead: { fontSize: 16, fontWeight: "900", marginBottom: 8 },
  postCard: { padding: 14, borderRadius: 18, borderWidth: 1, gap: 5 },
});
