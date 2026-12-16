import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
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
import { useLocalSearchParams, useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bookmark, MessageCircle, Send } from "lucide-react-native";
import { api, resolveMediaUrl } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import {
  BouncyPressable,
  FadeSlideView,
  FormattedArticleText,
} from "../../src/components/MotionPrimitives";
import { AuthImage } from "../../src/components/AuthImage";
import { CommunityReactionBar } from "../../src/components/CommunityReactionBar";

export default function CommunityPostDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const [comment, setComment] = useState("");

  const postQ = useQuery({
    queryKey: ["community-post", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<any>(`/community/posts/${id}`);
      return res;
    },
  });

  const commentsQ = useQuery({
    queryKey: ["community-comments", id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get<any>(`/community/posts/${id}/comments`);
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const [reactionCounts, setReactionCounts] = useState<{
    empathy: number;
    listen: number;
    encourage: number;
  } | null>(null);
  const [myReactions, setMyReactions] = useState<Array<"empathy" | "listen" | "encourage"> | null>(null);

  const reactMut = useMutation({
    mutationFn: async (kind: "empathy" | "listen" | "encourage") =>
      api.post<any>(`/community/posts/${id}/reactions`, { kind }),
    onMutate: (kind) => {
      const basePost = postQ.data;
      const prevCounts = reactionCounts || {
        empathy: Number(basePost?.reaction_counts?.empathy ?? basePost?.likes_count ?? basePost?.reaction_count ?? 0),
        listen: Number(basePost?.reaction_counts?.listen ?? 0),
        encourage: Number(basePost?.reaction_counts?.encourage ?? 0),
      };
      const prevMine: Array<"empathy" | "listen" | "encourage"> =
        myReactions ??
        (Array.isArray(basePost?.my_reactions) ? basePost.my_reactions : []);
      const hadKind = prevMine.includes(kind);
      setReactionCounts({
        ...prevCounts,
        [kind]: Math.max(0, Number(prevCounts[kind] || 0) + (hadKind ? -1 : 1)),
      });
      setMyReactions(hadKind ? prevMine.filter((k) => k !== kind) : [...prevMine, kind]);
      return { prevCounts, prevMine };
    },
    onError: (_err, _kind, ctx) => {
      if (ctx) {
        setReactionCounts(ctx.prevCounts);
        setMyReactions(ctx.prevMine);
      }
      showToast({ title: "Không thể thả cảm xúc", tone: "warning" });
    },
    onSuccess: (res: any) => {
      if (res?.counts) {
        setReactionCounts({
          empathy: Number(res.counts.empathy || 0),
          listen: Number(res.counts.listen || 0),
          encourage: Number(res.counts.encourage || 0),
        });
      }
      if (Array.isArray(res?.my_reactions)) {
        setMyReactions(res.my_reactions);
      }
      qc.invalidateQueries({ queryKey: ["community-post", id] });
    },
  });

  const saveMut = useMutation({
    mutationFn: async () => api.post(`/community/posts/${id}/save`, {}),
    onSuccess: () => showToast({ title: "Đã lưu bài viết", tone: "success" }),
  });

  const commentMut = useMutation({
    mutationFn: async (text: string) =>
      api.post(`/community/posts/${id}/comments`, { content: text }),
    onSuccess: () => {
      setComment("");
      qc.invalidateQueries({ queryKey: ["community-comments", id] });
      qc.invalidateQueries({ queryKey: ["community-post", id] });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không gửi được bình luận."),
  });

  const post = postQ.data;
  const images: string[] = Array.isArray(post?.image_urls)
    ? post.image_urls
    : post?.image_url
    ? [post.image_url]
    : [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Bài viết Cộng đồng"
        subtitle={
          post?.is_anonymous
            ? post?.anonymous_label || "Thành viên ẩn danh"
            : post?.author_name || post?.author_display || "Chia sẻ"
        }
      />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        {postQ.isLoading ? (
          <View style={styles.center}>
            <ActivityIndicator color={colors.primary} />
          </View>
        ) : !post ? (
          <View style={styles.center}>
            <Text style={{ color: colors.textMuted }}>Không tìm thấy bài viết.</Text>
          </View>
        ) : (
          <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
            <FadeSlideView delay={0}>
              <View
                style={[
                  styles.card,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={[styles.metaRow, { gap: 8 }]}>
                  <BouncyPressable
                    style={{ flex: 1, minWidth: 0 }}
                    disabled={
                      post.is_anonymous ||
                      !(post.author_profile_id || post.author_id || post.user_id)
                    }
                    onPress={() => {
                      const uid = post.author_profile_id || post.author_id || post.user_id;
                      if (uid && !post.is_anonymous) {
                        router.push(`/features/user-profile?userId=${uid}` as any);
                      }
                    }}
                  >
                    <Text
                      numberOfLines={1}
                      style={{
                        fontWeight: "800",
                        color:
                          !post.is_anonymous &&
                          Boolean(post.author_profile_id || post.author_id || post.user_id)
                            ? colors.primary
                            : colors.text,
                        fontSize: 15,
                      }}
                    >
                      {post.is_anonymous
                        ? post.anonymous_label || "Thành viên ẩn danh"
                        : post.author_name || post.author_display || "Thành viên"}
                    </Text>
                    {!post.is_anonymous &&
                    Boolean(post.author_profile_id || post.author_id || post.user_id) ? (
                      <Text style={{ fontSize: 11, color: colors.textMuted, marginTop: 1 }} numberOfLines={1}>
                        Chạm để xem trang cá nhân →
                      </Text>
                    ) : null}
                  </BouncyPressable>
                  <Text style={{ color: colors.textMuted, fontSize: 12, flexShrink: 0 }}>
                    {post.created_at ? new Date(post.created_at).toLocaleDateString("vi-VN") : ""}
                  </Text>
                </View>

                {post.author_attribution ? (
                  <View
                    style={{
                      backgroundColor: colors.primarySoft,
                      paddingHorizontal: 10,
                      paddingVertical: 5,
                      borderRadius: 10,
                      alignSelf: "flex-start",
                    }}
                  >
                    <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.primary }}>
                      ✓ {post.author_attribution}
                    </Text>
                  </View>
                ) : null}

                {post.title ? (
                  <Text style={[styles.postTitle, { color: colors.text }]}>{post.title}</Text>
                ) : null}

                <FormattedArticleText content={post.content || ""} />

                {images.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 10 }}>
                    <View style={{ flexDirection: "row", gap: 8 }}>
                      {images.map((u, i) => (
                        <AuthImage key={i} uri={u} style={styles.postImg} hideOnError />
                      ))}
                    </View>
                  </ScrollView>
                ) : null}

                <View
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    justifyContent: "space-between",
                    paddingTop: 12,
                    marginTop: 12,
                    borderTopWidth: StyleSheet.hairlineWidth,
                    borderTopColor: colors.border,
                    gap: 8,
                  }}
                >
                  <CommunityReactionBar
                    counts={{
                      empathy:
                        (reactionCounts || post.reaction_counts || {}).empathy === undefined
                          ? Number(post.likes_count ?? post.reaction_count ?? 0)
                          : Number((reactionCounts || post.reaction_counts || {}).empathy || 0),
                      listen: Number((reactionCounts || post.reaction_counts || {}).listen || 0),
                      encourage: Number((reactionCounts || post.reaction_counts || {}).encourage || 0),
                    }}
                    myReactions={myReactions ?? (Array.isArray(post.my_reactions) ? post.my_reactions : [])}
                    onReact={(kind) => reactMut.mutate(kind)}
                    buttonSize={38}
                  />
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 5,
                        paddingHorizontal: 10,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: colors.surfaceAlt,
                      }}
                    >
                      <MessageCircle size={15} color={colors.textSecondary} />
                      <Text style={{ color: colors.textSecondary, fontWeight: "700", fontSize: 12.5 }}>
                        {(commentsQ.data || []).length}
                      </Text>
                    </View>
                    <BouncyPressable
                      onPress={() => saveMut.mutate()}
                      style={{
                        width: 36,
                        height: 36,
                        borderRadius: 18,
                        backgroundColor: colors.surfaceAlt,
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <Bookmark size={16} color={colors.accent} />
                    </BouncyPressable>
                  </View>
                </View>
              </View>
            </FadeSlideView>

            <Text style={[styles.secHead, { color: colors.text }]}>
              Bình luận ({(commentsQ.data || []).length})
            </Text>

            <View style={{ gap: 10 }}>
              {(commentsQ.data || []).map((c: any) => (
                <View
                  key={c.id}
                  style={[
                    styles.commentCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ fontWeight: "800", color: colors.text, fontSize: 13.5 }}>
                    {c.author_display || "Thành viên"}
                  </Text>
                  <Text style={{ color: colors.textSecondary, fontSize: 14, marginTop: 4, lineHeight: 20 }}>
                    {c.content}
                  </Text>
                </View>
              ))}
            </View>
          </ScrollView>
        )}

        <View
          style={[
            styles.composer,
            { backgroundColor: colors.surface, borderTopColor: colors.border },
          ]}
        >
          <TextInput
            value={comment}
            onChangeText={setComment}
            placeholder="Viết bình luận đồng cảm..."
            placeholderTextColor={colors.textMuted}
            style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.text }]}
          />
          <BouncyPressable
            disabled={!comment.trim() || commentMut.isPending}
            onPress={() => commentMut.mutate(comment.trim())}
            style={[
              styles.sendBtn,
              { backgroundColor: comment.trim() ? colors.primary : colors.border },
            ]}
          >
            <Send size={17} color="#FFFFFF" />
          </BouncyPressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  scroll: { padding: 16, gap: 12, paddingBottom: 32 },
  card: { padding: 16, borderRadius: 22, borderWidth: 1, gap: 8 },
  metaRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  postTitle: { fontSize: 18, fontWeight: "800", lineHeight: 24 },
  postImg: { width: 240, height: 170, borderRadius: 14 },
  actionsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingTop: 12,
    marginTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionBtn: { flexDirection: "row", alignItems: "center", gap: 6 },
  secHead: { fontSize: 15.5, fontWeight: "800", marginTop: 4 },
  commentCard: { padding: 13, borderRadius: 16, borderWidth: 1 },
  composer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    padding: 10,
    borderTopWidth: 1,
  },
  input: { flex: 1, borderRadius: 16, paddingHorizontal: 14, paddingVertical: 10, fontSize: 14 },
  sendBtn: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
