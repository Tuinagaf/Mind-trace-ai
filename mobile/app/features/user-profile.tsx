import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Award,
  Calendar,
  Eye,
  Heart,
  Lock,
  MessageCircle,
  ShieldCheck,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { AuthImage } from "@/components/AuthImage";

const GENDER_VI: Record<string, string> = {
  male: "Nam",
  female: "Nữ",
  non_binary: "Phi nhị nguyên",
  other: "Khác",
  prefer_not_say: "Không tiết lộ",
};

export default function UserPublicProfileScreen() {
  const { userId } = useLocalSearchParams<{ userId: string }>();
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [permOpen, setPermOpen] = useState(false);
  const [friendPerm, setFriendPerm] = useState({
    can_view_profile: true,
    show_bio: true,
    show_birth_date: false,
    show_gender: true,
    show_posts: true,
  });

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

  const unfriendMut = useMutation({
    mutationFn: async () => api.delete(`/social/friends/${userId}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["social-user-profile", userId] });
      qc.invalidateQueries({ queryKey: ["social-friends"] });
      showToast({ title: "Đã hủy kết bạn", variant: "info" });
    },
  });

  const saveFriendPermMut = useMutation({
    mutationFn: async () => api.put(`/social/privacy/friends/${userId}`, friendPerm),
    onSuccess: () => {
      setPermOpen(false);
      showToast({ title: "Đã cập nhật quyền xem riêng cho bạn bè này", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không lưu được tùy chỉnh."),
  });

  const p = profileQ.data;
  const displayName = p?.display_name || "Thành viên";
  const relation: string = p?.relation || "none";
  const isHidden = Boolean(p?.is_profile_hidden);
  const posts: any[] = Array.isArray(p?.posts) ? p.posts : [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]}>
      <ScreenHeader
        title="Trang cá nhân"
        subtitle={displayName}
        right={
          relation === "friends" ? (
            <BouncyPressable
              onPress={() => setPermOpen(true)}
              style={[styles.iconBtn, { backgroundColor: colors.primarySoft }]}
            >
              <Eye size={17} color={colors.primary} />
            </BouncyPressable>
          ) : null
        }
      />

      {profileQ.isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator color={colors.primary} size="large" />
        </View>
      ) : !p ? (
        <View style={styles.center}>
          <Lock size={28} color={colors.inkMuted} />
          <Text style={{ color: colors.inkMuted, marginTop: 8, textAlign: "center", paddingHorizontal: 24 }}>
            Không tìm thấy trang cá nhân này.
          </Text>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {/* Cover + Avatar Hero Card (matching Web!) */}
          <FadeSlideView>
            <View style={[styles.heroCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
              <View style={[styles.coverBand, { backgroundColor: colors.primarySoft }]} />

              <View style={styles.heroInner}>
                {p.avatar_url ? (
                  <AuthImage uri={p.avatar_url} style={[styles.avatar, { borderColor: colors.card }]} />
                ) : (
                  <View
                    style={[
                      styles.avatar,
                      {
                        backgroundColor: colors.primary,
                        borderColor: colors.card,
                        alignItems: "center",
                        justifyContent: "center",
                      },
                    ]}
                  >
                    <Text style={{ fontSize: 30, fontWeight: "900", color: "#FFFFFF" }}>
                      {displayName.charAt(0).toUpperCase()}
                    </Text>
                  </View>
                )}

                <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginTop: 8 }}>
                  <Text style={[styles.name, { color: colors.ink }]}>{displayName}</Text>
                  {(p.role === "professional" || p.role === "admin") && (
                    <ShieldCheck size={18} color={colors.primary} />
                  )}
                </View>

                {p.role ? (
                  <View style={[styles.rolePill, { backgroundColor: colors.primarySoft }]}>
                    <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
                      {p.role === "professional"
                        ? p.professional_title || "Chuyên gia Tâm lý"
                        : p.role === "admin"
                        ? "Quản trị viên Mind Trace"
                        : "Thành viên Cộng đồng"}
                    </Text>
                  </View>
                ) : null}

                {isHidden ? (
                  <View style={[styles.lockBox, { backgroundColor: colors.surfaceAlt }]}>
                    <Lock size={17} color={colors.inkMuted} />
                    <Text style={{ flex: 1, fontSize: 13, color: colors.inkMuted, lineHeight: 19 }}>
                      {p.hidden_reason || "Trang cá nhân này đang ở chế độ riêng tư."}
                    </Text>
                  </View>
                ) : (
                  <>
                    {p.bio ? (
                      <Text style={[styles.bio, { color: colors.textSecondary }]}>{p.bio}</Text>
                    ) : null}

                    <View style={styles.metaChips}>
                      {p.gender ? (
                        <View style={[styles.metaChip, { backgroundColor: colors.surfaceAlt }]}>
                          <Text style={{ fontSize: 12, color: colors.inkMuted, fontWeight: "600" }}>
                            Giới tính: {GENDER_VI[p.gender] || p.gender}
                          </Text>
                        </View>
                      ) : null}
                      {p.birth_date ? (
                        <View style={[styles.metaChip, { backgroundColor: colors.surfaceAlt }]}>
                          <Calendar size={12} color={colors.inkMuted} />
                          <Text style={{ fontSize: 12, color: colors.inkMuted, fontWeight: "600" }}>
                            {p.birth_date}
                          </Text>
                        </View>
                      ) : null}
                      {p.joined_at ? (
                        <View style={[styles.metaChip, { backgroundColor: colors.surfaceAlt }]}>
                          <Text style={{ fontSize: 12, color: colors.inkMuted, fontWeight: "600" }}>
                            Tham gia {new Date(p.joined_at).toLocaleDateString("vi-VN")}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                  </>
                )}

                {/* Link to LinkedIn-style Expert Profile if verified professional */}
                {p.professional_id && (
                  <BouncyPressable
                    onPress={() => router.push(`/expert/${p.professional_id}` as any)}
                    style={[styles.expertLinkBtn, { backgroundColor: colors.warmSoft, borderColor: colors.warm }]}
                  >
                    <Award size={16} color={colors.warm} />
                    <Text style={{ color: colors.warm, fontWeight: "800", fontSize: 13 }}>
                      Xem Hồ sơ Chuyên gia & Đặt lịch →
                    </Text>
                  </BouncyPressable>
                )}

                {/* Relation Action Buttons */}
                {!p.is_self && (
                  <View style={styles.actionsRow}>
                    {relation === "friends" ? (
                      <>
                        <BouncyPressable
                          onPress={() => router.push("/(user)/messages")}
                          style={[styles.primaryBtn, { flex: 1.5, backgroundColor: colors.primary }]}
                        >
                          <MessageCircle size={16} color="#FFFFFF" />
                          <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>
                            Nhắn tin
                          </Text>
                        </BouncyPressable>
                        <BouncyPressable
                          onPress={() =>
                            Alert.alert("Hủy kết bạn?", `Hủy kết bạn với ${displayName}?`, [
                              { text: "Không", style: "cancel" },
                              { text: "Hủy kết bạn", style: "destructive", onPress: () => unfriendMut.mutate() },
                            ])
                          }
                          style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.surfaceAlt }]}
                        >
                          <UserMinus size={16} color={colors.danger} />
                          <Text style={{ color: colors.danger, fontWeight: "800", fontSize: 13 }}>
                            Hủy bạn
                          </Text>
                        </BouncyPressable>
                      </>
                    ) : relation === "sent" ? (
                      <View style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.surfaceAlt }]}>
                        <UserCheck size={16} color={colors.inkMuted} />
                        <Text style={{ color: colors.inkMuted, fontWeight: "800", fontSize: 14 }}>
                          Đã gửi lời mời kết bạn
                        </Text>
                      </View>
                    ) : (
                      <BouncyPressable
                        disabled={addFriendMut.isPending}
                        onPress={() => addFriendMut.mutate()}
                        style={[styles.primaryBtn, { flex: 1, backgroundColor: colors.primary }]}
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
            </View>
          </FadeSlideView>

          {/* Public Posts Section */}
          {!isHidden && p.posts_visible !== false && (
            <FadeSlideView delay={60}>
              <Text style={[styles.secHead, { color: colors.ink }]}>
                Bài viết đã chia sẻ ({posts.length})
              </Text>
              {posts.length === 0 ? (
                <View style={[styles.emptyBox, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={{ color: colors.inkMuted, fontSize: 13 }}>
                    Chưa có bài viết công khai nào.
                  </Text>
                </View>
              ) : (
                <View style={{ gap: 10 }}>
                  {posts.map((post: any, idx: number) => (
                    <BouncyPressable
                      key={post.id || `up-${idx}`}
                      onPress={() => router.push(`/features/community-post?id=${post.id}` as any)}
                      style={[styles.postCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                    >
                      {post.title ? (
                        <Text style={{ fontWeight: "800", fontSize: 15.5, color: colors.ink }}>
                          {post.title}
                        </Text>
                      ) : null}
                      <Text
                        style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 20 }}
                        numberOfLines={4}
                      >
                        {post.content}
                      </Text>
                      {post.image_url ? (
                        <AuthImage uri={post.image_url} style={styles.postImg} />
                      ) : null}
                      <View style={{ flexDirection: "row", gap: 14, marginTop: 4 }}>
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                          <Heart size={13} color={colors.warm} />
                          <Text style={{ fontSize: 12, color: colors.inkMuted, fontWeight: "700" }}>
                            {post.reaction_count ?? 0}
                          </Text>
                        </View>
                        <Text style={{ fontSize: 11.5, color: colors.inkMuted }}>
                          {post.created_at ? new Date(post.created_at).toLocaleDateString("vi-VN") : ""}
                        </Text>
                      </View>
                    </BouncyPressable>
                  ))}
                </View>
              )}
            </FadeSlideView>
          )}
        </ScrollView>
      )}

      {/* Per-Friend Privacy Override Modal (matching Web!) */}
      <Modal visible={permOpen} transparent animationType="slide" onRequestClose={() => setPermOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                Quyền xem riêng cho {displayName}
              </Text>
              <Pressable onPress={() => setPermOpen(false)}>
                <X size={21} color={colors.inkMuted} />
              </Pressable>
            </View>
            {[
              { k: "can_view_profile" as const, l: "Cho phép xem trang cá nhân của tôi" },
              { k: "show_bio" as const, l: "Cho phép xem giới thiệu (Bio)" },
              { k: "show_posts" as const, l: "Cho phép xem bài viết của tôi" },
              { k: "show_gender" as const, l: "Cho phép xem giới tính" },
              { k: "show_birth_date" as const, l: "Cho phép xem ngày sinh" },
            ].map((item) => (
              <View key={item.k} style={styles.rowBetween}>
                <Text style={{ flex: 1, fontSize: 13.5, color: colors.ink, fontWeight: "600" }}>
                  {item.l}
                </Text>
                <Switch
                  value={friendPerm[item.k]}
                  onValueChange={(v) => setFriendPerm((prev) => ({ ...prev, [item.k]: v }))}
                />
              </View>
            ))}
            <BouncyPressable
              disabled={saveFriendPermMut.isPending}
              onPress={() => saveFriendPermMut.mutate()}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14.5 }}>
                Lưu quyền riêng tư với bạn này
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
  iconBtn: { width: 38, height: 38, borderRadius: 14, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, gap: 14, paddingBottom: 36 },
  heroCard: { borderRadius: 24, borderWidth: 1, overflow: "hidden" },
  coverBand: { height: 76 },
  heroInner: { paddingHorizontal: 18, paddingBottom: 18, marginTop: -44, alignItems: "center", gap: 7 },
  avatar: { width: 88, height: 88, borderRadius: 44, borderWidth: 4 },
  name: { fontSize: 20, fontWeight: "900" },
  rolePill: { paddingHorizontal: 11, paddingVertical: 4, borderRadius: 999 },
  bio: { fontSize: 13.5, textAlign: "center", lineHeight: 20, marginTop: 4 },
  metaChips: { flexDirection: "row", flexWrap: "wrap", justifyContent: "center", gap: 6, marginTop: 4 },
  metaChip: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999 },
  lockBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 12,
    borderRadius: 14,
    width: "100%",
    marginTop: 6,
  },
  expertLinkBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    width: "100%",
    paddingVertical: 11,
    borderRadius: 15,
    borderWidth: 1,
    marginTop: 6,
  },
  actionsRow: { flexDirection: "row", gap: 10, width: "100%", marginTop: 8 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 46,
    borderRadius: 16,
  },
  secHead: { fontSize: 16, fontWeight: "900", marginBottom: 8 },
  emptyBox: { padding: 18, borderRadius: 18, borderWidth: 1, alignItems: "center" },
  postCard: { padding: 14, borderRadius: 18, borderWidth: 1, gap: 6 },
  postImg: { width: "100%", height: 170, borderRadius: 12, marginTop: 4 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: { borderTopLeftRadius: 28, borderTopRightRadius: 28, padding: 20, paddingBottom: 32, gap: 12 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "900" },
  saveBtn: { height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", marginTop: 4 },
});
