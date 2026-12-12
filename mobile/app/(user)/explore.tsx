import React, { useEffect, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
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
import YoutubePlayer from "react-native-youtube-iframe";
import * as ImagePicker from "expo-image-picker";
import {
  Bookmark,
  BookOpen,
  Brain,
  CheckCircle2,
  ClipboardList,
  Crown,
  Heart,
  HeartHandshake,
  Image as ImageIcon,
  MessageCircle,
  PhoneCall,
  Play,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  X,
} from "lucide-react-native";
import { api, resolveMediaUrl } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";
import { AuthImage } from "@/components/AuthImage";

type Segment = "wellness" | "community" | "experts" | "tools";

const HASHTAGS = [
  { key: "all", label: "Tất cả" },
  { key: "knowledge", label: "#Kiến thức" },
  { key: "share", label: "#Chia sẻ" },
  { key: "stress", label: "#Căng thẳng" },
  { key: "sleep", label: "#Giấc ngủ" },
  { key: "healing", label: "#Chữa lành" },
];

function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ segment?: string }>();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [segment, setSegment] = useState<Segment>("wellness");
  const [selectedExercise, setSelectedExercise] = useState<any | null>(null);
  const [completing, setCompleting] = useState(false);

  const [selectedTag, setSelectedTag] = useState("all");
  const [searchQ, setSearchQ] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [postTitle, setPostTitle] = useState("");
  const [postContent, setPostContent] = useState("");
  const [postTag, setPostTag] = useState("share");
  const [postAnon, setPostAnon] = useState(false);
  const [pickedImages, setPickedImages] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);
  const [sharePostTarget, setSharePostTarget] = useState<any | null>(null);
  const [sharingToFriend, setSharingToFriend] = useState<string | null>(null);

  useEffect(() => {
    if (
      params.segment === "wellness" ||
      params.segment === "community" ||
      params.segment === "experts" ||
      params.segment === "tools"
    ) {
      setSegment(params.segment);
    }
  }, [params.segment]);

  const exercisesQuery = useQuery({
    queryKey: ["mobile", "wellness", "library"],
    queryFn: () => api.get<any>("/wellness/library"),
  });

  const friendsForShareQ = useQuery({
    queryKey: ["social-friends"],
    enabled: Boolean(sharePostTarget),
    queryFn: async () => {
      const res = await api.get<any>("/social/friends");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const communityQuery = useQuery({
    queryKey: ["mobile", "community", "posts", selectedTag, searchQ],
    queryFn: () => {
      const qs = new URLSearchParams();
      if (selectedTag !== "all") qs.set("hashtag", selectedTag);
      if (searchQ.trim()) qs.set("q", searchQ.trim());
      return api.get<any>(`/community/posts?${qs.toString()}`);
    },
  });

  const expertsQuery = useQuery({
    queryKey: ["mobile", "experts", "preview"],
    queryFn: () => api.get<any>("/experts?sort=rating&limit=10"),
  });

  const exercises: any[] = Array.isArray(exercisesQuery.data)
    ? exercisesQuery.data
    : exercisesQuery.data?.items || [];

  const posts: any[] = Array.isArray(communityQuery.data)
    ? communityQuery.data
    : communityQuery.data?.items || [];

  const experts: any[] = Array.isArray(expertsQuery.data)
    ? expertsQuery.data
    : expertsQuery.data?.items || [];

  const handleCompleteExercise = async () => {
    if (!selectedExercise) return;
    setCompleting(true);
    try {
      const actId = selectedExercise.id || selectedExercise.code;
      try {
        await api.post(`/wellness/daily/activities/${actId}/feedback`, {
          outcome: "completed",
        });
      } catch {
        // If not yet in today's plan, add it first then mark completed!
        await api.post("/wellness/daily/activities/add", { activity_id: actId }).catch(() => {});
        await api.post(`/wellness/daily/activities/${actId}/feedback`, {
          outcome: "completed",
        });
      }
      showToast({
        title: "Tuyệt vời quá! Bạn đã hoàn thành bài tập",
        body: "Nhịp thở và tinh thần của bạn đang tích cực hơn mỗi ngày.",
        variant: "success",
      });
      setSelectedExercise(null);
      void queryClient.invalidateQueries({ queryKey: ["mobile", "wellness"] });
    } catch (err: any) {
      showToast({
        title: "Không thể lưu tiến độ",
        body: err?.message || "Vui lòng thử lại.",
        variant: "warning",
      });
    } finally {
      setCompleting(false);
    }
  };

  const handleSharePostToFriend = async (friend: any) => {
    if (!sharePostTarget) return;
    const fuid = friend.user_id || friend.friend_id || friend.id;
    setSharingToFriend(fuid);
    try {
      await api.post(`/social/messages/${fuid}`, {
        content: `Mình chia sẻ bài viết này với bạn: ${sharePostTarget.title || "Bài viết cộng đồng"}`,
        message_type: "share_post",
        attachment: {
          post_id: sharePostTarget.id,
          title: sharePostTarget.title || sharePostTarget.content?.slice(0, 60),
          topic_code: sharePostTarget.hashtag || sharePostTarget.topic_code,
        },
      });
      setSharePostTarget(null);
      showToast({
        title: `Đã chia sẻ cho ${friend.display_name || "bạn bè"}!`,
        body: "Bài viết đã được gửi vào khung nhắn tin.",
        variant: "success",
      });
    } catch (e: any) {
      showToast({ title: "Không chia sẻ được", body: e?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setSharingToFriend(null);
    }
  };

  const handleReact = async (postId: string) => {
    try {
      await api.post(`/community/posts/${postId}/reactions`, { reaction_type: "empathy" });
      void communityQuery.refetch();
    } catch {
      // ignore
    }
  };

  const handleSavePost = async (postId: string) => {
    try {
      await api.post(`/community/posts/${postId}/save`, {});
      showToast({ title: "Đã lưu bài viết", variant: "success" });
    } catch {
      // ignore
    }
  };

  const pickPostImages = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: 4,
      quality: 0.78,
    });
    if (!res.canceled) {
      setPickedImages(res.assets.map((a) => a.uri));
    }
  };

  const handleCreatePost = async () => {
    if (!postContent.trim()) return;
    setPosting(true);
    try {
      const created = await api.post<any>("/community/posts", {
        title: postTitle.trim() || undefined,
        content: postContent.trim(),
        hashtag: postTag,
        is_anonymous: postAnon,
      });
      const pid = created?.id;
      if (pid && pickedImages.length > 0) {
        for (const uri of pickedImages) {
          const fd = new FormData();
          fd.append("file", {
            uri,
            name: `post_${Date.now()}.jpg`,
            type: "image/jpeg",
          } as any);
          await api.postForm(`/community/posts/${pid}/image`, fd).catch(() => {});
        }
      }
      setPostTitle("");
      setPostContent("");
      setPickedImages([]);
      setComposerOpen(false);
      showToast({ title: "Đã đăng bài viết!", body: "Bài viết đã xuất hiện trên Cộng đồng.", variant: "success" });
      void communityQuery.refetch();
    } catch (err: any) {
      showToast({ title: "Không đăng được bài", body: err?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setPosting(false);
    }
  };

  const ALL_TOOLS = [
    {
      title: "Sàng lọc tâm lý",
      desc: "PHQ-4, PHQ-9, GAD-7 & DASS-21 đầy đủ",
      icon: ClipboardList,
      bg: colors.primarySoft,
      tint: colors.primary,
      route: "/features/screening",
    },
    {
      title: "Phân tích cảm xúc AI",
      desc: "Hỏi sâu linh hoạt & tự lên lộ trình chăm sóc",
      icon: Brain,
      bg: colors.warmSoft,
      tint: colors.warm,
      route: "/features/ai-analysis",
    },
    {
      title: "Nhật ký riêng tư",
      desc: "Ghi chép cảm xúc mã hóa bảo mật",
      icon: BookOpen,
      bg: colors.sunSoft,
      tint: colors.sun,
      route: "/features/journal",
    },
    {
      title: "Bạn bè & Nhắn tin",
      desc: "Kết bạn, nhắn tin 1-1 & chia sẻ bài tập",
      icon: MessageCircle,
      bg: colors.coolSoft,
      tint: colors.cool,
      route: "/(user)/messages",
    },
    {
      title: "Chuyên gia & Lịch hẹn",
      desc: "Đặt lịch tham vấn & đánh giá 1–5 sao",
      icon: HeartHandshake,
      bg: colors.primarySoft,
      tint: colors.primary,
      route: "/(user)/experts",
    },
    {
      title: "Tarot hàng ngày",
      desc: "Lật lá bài tự chiêm nghiệm nội tâm",
      icon: Sparkles,
      bg: colors.warmSoft,
      tint: colors.warm,
      route: "/features/tarot",
    },
    {
      title: "Thần số học",
      desc: "Khám phá con số chủ đạo & phản chiếu",
      icon: Sun,
      bg: colors.sunSoft,
      tint: colors.sun,
      route: "/features/numerology",
    },
    {
      title: "Hỗ trợ khẩn cấp 24/7",
      desc: "Tổng đài 1900 599 930 & gọi nhanh 115",
      icon: PhoneCall,
      bg: colors.dangerSoft,
      tint: colors.danger,
      route: "/features/support",
    },
    {
      title: "Mind Trace VIP",
      desc: "Trải nghiệm quyền lợi hội viên (Demo)",
      icon: Crown,
      bg: colors.primarySoft,
      tint: colors.primary,
      route: "/features/vip",
    },
  ];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <View style={styles.topHeader}>
        <Text style={[styles.pageTitle, { color: colors.ink }]}>Khám phá</Text>
      </View>

      {/* 4-way Segment Bar — evenly spaced */}
      <View style={[styles.segWrap, { backgroundColor: colors.surfaceAlt }]}>
        {(
          [
            { k: "wellness", label: "Lộ trình" },
            { k: "community", label: "Cộng đồng" },
            { k: "experts", label: "Chuyên gia" },
            { k: "tools", label: "Tiện ích" },
          ] as const
        ).map((s) => {
          const active = segment === s.k;
          return (
            <BouncyPressable
              key={s.k}
              onPress={() => setSegment(s.k)}
              style={[
                styles.segBtn,
                active && { backgroundColor: colors.card },
              ]}
            >
              <Text
                style={{
                  fontSize: 12.5,
                  fontWeight: active ? "800" : "600",
                  color: active ? colors.primary : colors.inkMuted,
                }}
                numberOfLines={1}
              >
                {s.label}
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
            refreshing={
              exercisesQuery.isRefetching || communityQuery.isRefetching || expertsQuery.isRefetching
            }
            onRefresh={() => {
              void exercisesQuery.refetch();
              void communityQuery.refetch();
              void expertsQuery.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* 1. WELLNESS WITH YOUTUBE THUMBNAILS */}
        {segment === "wellness" && (
          <View style={{ gap: 12 }}>
            <Text style={[styles.secHeading, { color: colors.ink }]}>
              Thư viện bài tập & Video ({exercises.length})
            </Text>
            {exercisesQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : (
              exercises.map((ex, idx) => {
                const ytId = extractYoutubeId(ex.youtube_url || ex.video_url);
                const thumbUrl = ytId
                  ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
                  : null;
                return (
                  <FadeSlideView key={ex.id || idx} delay={Math.min(idx * 30, 180)}>
                    <BouncyPressable
                      onPress={() => setSelectedExercise(ex)}
                      style={[
                        styles.lessonCard,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      {/* Thumbnail with Play Overlay & Duration Pill */}
                      <View style={[styles.thumbWrap, { backgroundColor: colors.primarySoft }]}>
                        {thumbUrl ? (
                          <Image source={{ uri: thumbUrl }} style={styles.thumbImg} />
                        ) : (
                          <View style={styles.thumbFallback}>
                            <Sparkles size={28} color={colors.primary} />
                          </View>
                        )}
                        <View style={styles.thumbPlayBadge}>
                          <Play size={16} color="#FFFFFF" fill="#FFFFFF" />
                        </View>
                        <View style={styles.durationBadge}>
                          <Text style={styles.durationText}>
                            {ex.duration_minutes || 5} phút
                          </Text>
                        </View>
                      </View>

                      {/* Lesson Body */}
                      <View style={styles.lessonBody}>
                        <View style={styles.lessonMetaRow}>
                          <View style={[styles.catPill, { backgroundColor: colors.primarySoft }]}>
                            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                              {ex.category || "Chăm sóc tâm trí"}
                            </Text>
                          </View>
                          {ytId ? (
                            <Text style={{ fontSize: 11, color: colors.warm, fontWeight: "700" }}>
                              ▶ Video hướng dẫn
                            </Text>
                          ) : null}
                        </View>
                        <Text style={[styles.lessonTitle, { color: colors.ink }]} numberOfLines={2}>
                          {ex.title}
                        </Text>
                        <Text style={[styles.lessonDesc, { color: colors.inkMuted }]} numberOfLines={2}>
                          {ex.short_description || ex.description_vi || ex.description || ex.instructions}
                        </Text>
                      </View>
                    </BouncyPressable>
                  </FadeSlideView>
                );
              })
            )}
          </View>
        )}

        {/* 2. REDDIT-STYLE COMMUNITY FEED */}
        {segment === "community" && (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", gap: 8, alignItems: "center" }}>
              <View
                style={[
                  styles.searchWrap,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Search size={16} color={colors.inkMuted} />
                <TextInput
                  value={searchQ}
                  onChangeText={setSearchQ}
                  placeholder="Tìm kiếm bài chia sẻ..."
                  placeholderTextColor={colors.inkMuted}
                  style={{ flex: 1, color: colors.ink, fontSize: 13.5 }}
                />
              </View>
              <BouncyPressable
                onPress={() => setComposerOpen(true)}
                style={[styles.postBtn, { backgroundColor: colors.primary }]}
              >
                <Plus size={16} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>Đăng</Text>
              </BouncyPressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
              {HASHTAGS.map((h) => {
                const active = selectedTag === h.key;
                return (
                  <BouncyPressable
                    key={h.key}
                    onPress={() => setSelectedTag(h.key)}
                    style={[
                      styles.tagChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: "700",
                        color: active ? "#FFFFFF" : colors.inkMuted,
                      }}
                    >
                      {h.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </ScrollView>

            {communityQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : posts.length === 0 ? (
              <Text style={{ color: colors.inkMuted, textAlign: "center", paddingTop: 32 }}>
                Chưa có bài viết nào trong chủ đề này.
              </Text>
            ) : (
              posts.map((p, idx) => {
                const images: string[] = Array.isArray(p.image_urls)
                  ? p.image_urls
                  : p.image_url
                  ? [p.image_url]
                  : [];
                const canOpenProfile = !p.is_anonymous && Boolean(p.author_id || p.user_id);
                const authorUid = p.author_id || p.user_id;
                const authorName = p.is_anonymous
                  ? "Thành viên ẩn danh"
                  : p.author_display || p.author_name || "Thành viên";
                const isLong = (p.content || "").length > 210;

                return (
                  <FadeSlideView key={p.id || idx} delay={Math.min(idx * 30, 160)}>
                    <View
                      style={[
                        styles.redditCard,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      {/* Reddit-style Author Header */}
                      <View style={styles.redditHeader}>
                        <Pressable
                          disabled={!canOpenProfile}
                          onPress={() =>
                            canOpenProfile &&
                            router.push(`/features/user-profile?userId=${authorUid}` as any)
                          }
                          style={styles.authorTapRow}
                        >
                          <View
                            style={[
                              styles.authorAvatar,
                              { backgroundColor: p.is_anonymous ? colors.surfaceAlt : colors.primarySoft },
                            ]}
                          >
                            <Text
                              style={{
                                fontWeight: "800",
                                fontSize: 13,
                                color: p.is_anonymous ? colors.inkMuted : colors.primary,
                              }}
                            >
                              {authorName.charAt(0).toUpperCase()}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <Text
                                style={{
                                  fontWeight: "800",
                                  fontSize: 13.5,
                                  color: canOpenProfile ? colors.primary : colors.ink,
                                }}
                                numberOfLines={1}
                              >
                                {authorName}
                              </Text>
                              {(p.author_role === "professional" || p.author_role === "admin") && (
                                <ShieldCheck size={13} color={colors.primary} />
                              )}
                            </View>
                            <Text style={{ fontSize: 11, color: colors.inkMuted }}>
                              {p.created_at
                                ? new Date(p.created_at).toLocaleDateString("vi-VN")
                                : "Vừa xong"}
                              {canOpenProfile ? " • Chạm xem hồ sơ" : ""}
                            </Text>
                          </View>
                        </Pressable>

                        {p.hashtag ? (
                          <View style={[styles.flairChip, { backgroundColor: colors.warmSoft }]}>
                            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }}>
                              #{p.hashtag}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {/* Post Content — tap opens full detail + comments */}
                      <Pressable
                        onPress={() => router.push(`/features/community-post?id=${p.id}` as any)}
                        style={{ gap: 8 }}
                      >
                        {p.title ? (
                          <Text style={[styles.redditTitle, { color: colors.ink }]}>
                            {p.title}
                          </Text>
                        ) : null}

                        <Text
                          style={[styles.redditBody, { color: colors.textSecondary }]}
                          numberOfLines={5}
                        >
                          {p.content}
                        </Text>

                        {isLong && (
                          <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                            Xem toàn bộ bài viết →
                          </Text>
                        )}

                        {/* Inline Media Preview right in Feed (like Reddit) */}
                        {images.length === 1 ? (
                          <AuthImage uri={images[0]} style={styles.redditSingleImg} />
                        ) : images.length > 1 ? (
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={{ gap: 8 }}
                          >
                            {images.map((img, i) => (
                              <AuthImage key={i} uri={img} style={styles.redditMultiImg} />
                            ))}
                          </ScrollView>
                        ) : null}
                      </Pressable>

                      {/* Reddit-style Bottom Action Pills */}
                      <View style={[styles.redditFooter, { borderTopColor: colors.border }]}>
                        <BouncyPressable
                          onPress={() => void handleReact(p.id)}
                          style={[styles.actionPill, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <Heart size={15} color={colors.warm} />
                          <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.ink }}>
                            {p.reaction_count ?? 0}
                          </Text>
                        </BouncyPressable>

                        <BouncyPressable
                          onPress={() => router.push(`/features/community-post?id=${p.id}` as any)}
                          style={[styles.actionPill, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <MessageCircle size={15} color={colors.primary} />
                          <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.ink }}>
                            {p.comment_count ?? 0}
                          </Text>
                        </BouncyPressable>

                        <BouncyPressable
                          onPress={() => setSharePostTarget(p)}
                          style={[styles.actionPill, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <Share2 size={15} color={colors.cool} />
                          <Text style={{ fontSize: 12, fontWeight: "700", color: colors.ink }}>
                            Chia sẻ
                          </Text>
                        </BouncyPressable>

                        <BouncyPressable
                          onPress={() => void handleSavePost(p.id)}
                          style={[styles.savePill, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <Bookmark size={15} color={colors.inkMuted} />
                        </BouncyPressable>
                      </View>
                    </View>
                  </FadeSlideView>
                );
              })
            )}
          </View>
        )}

        {/* 3. VERIFIED EXPERTS PREVIEW & DIRECTORY ENTRY */}
        {segment === "experts" && (
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={[styles.secHeading, { color: colors.ink }]}>
                Chuyên gia Tâm lý Đã xác minh
              </Text>
              <Pressable onPress={() => router.push("/(user)/experts")}>
                <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                  Lịch hẹn của tôi →
                </Text>
              </Pressable>
            </View>

            {expertsQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : (
              experts.map((ex: any) => (
                <BouncyPressable
                  key={ex.id}
                  onPress={() => router.push(`/expert/${ex.id}` as any)}
                  style={[
                    styles.expertCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.expertAvatar, { backgroundColor: colors.primarySoft }]}>
                    {resolveMediaUrl(ex.avatar_url) ? (
                      <Image
                        source={{ uri: resolveMediaUrl(ex.avatar_url)! }}
                        style={styles.expertAvatarImg}
                      />
                    ) : (
                      <Text style={{ fontWeight: "900", fontSize: 18, color: colors.primary }}>
                        {(ex.display_name || ex.title || "C")[0].toUpperCase()}
                      </Text>
                    )}
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={{ fontSize: 15.5, fontWeight: "800", color: colors.ink }}>
                      {ex.display_name || ex.title}
                    </Text>
                    <Text style={{ fontSize: 12.5, color: colors.inkMuted }} numberOfLines={1}>
                      {ex.title}
                    </Text>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 10, marginTop: 5 }}>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                        <Star size={13} color={colors.sun} fill={colors.sun} />
                        <Text style={{ fontSize: 12, fontWeight: "800", color: colors.ink }}>
                          {ex.review_count > 0
                            ? `${Number(ex.rating_avg || 0).toFixed(1)} (${ex.review_count})`
                            : "Chuyên gia mới"}
                        </Text>
                      </View>
                      {ex.hourly_rate ? (
                        <Text style={{ fontSize: 12, fontWeight: "700", color: colors.primary }}>
                          {ex.hourly_rate}
                        </Text>
                      ) : null}
                    </View>
                  </View>
                </BouncyPressable>
              ))
            )}

            <BouncyPressable
              onPress={() => router.push("/(user)/experts")}
              style={[styles.fullDirBtn, { backgroundColor: colors.primary }]}
            >
              <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14 }}>
                Mở đầy đủ Chuyên gia & Quản lý Lịch hẹn
              </Text>
            </BouncyPressable>
          </View>
        )}

        {/* 4. ALL SECONDARY TOOLS BENTO GRID (FIXED 2-COL WIDTH!) */}
        {segment === "tools" && (
          <View style={{ gap: 12 }}>
            <Text style={[styles.secHeading, { color: colors.ink }]}>
              Tất cả chức năng & tiện ích ({ALL_TOOLS.length})
            </Text>
            <View style={styles.bentoGrid}>
              {ALL_TOOLS.map((t, idx) => {
                const Icon = t.icon;
                return (
                  <BouncyPressable
                    key={t.title}
                    onPress={() => router.push(t.route as any)}
                    style={[
                      styles.bentoCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={[styles.bentoIcon, { backgroundColor: t.bg }]}>
                      <Icon size={21} color={t.tint} />
                    </View>
                    <Text style={[styles.bentoTitle, { color: colors.ink }]} numberOfLines={2}>
                      {t.title}
                    </Text>
                    <Text style={[styles.bentoDesc, { color: colors.inkMuted }]} numberOfLines={2}>
                      {t.desc}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>
          </View>
        )}
      </ScrollView>

      {/* Exercise Detail & YouTube Modal */}
      <Modal
        visible={Boolean(selectedExercise)}
        animationType="slide"
        transparent
        onRequestClose={() => setSelectedExercise(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]} numberOfLines={2}>
                {selectedExercise?.title}
              </Text>
              <Pressable onPress={() => setSelectedExercise(null)} hitSlop={10}>
                <X size={22} color={colors.inkMuted} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 440 }} contentContainerStyle={{ gap: 12 }}>
              {extractYoutubeId(selectedExercise?.youtube_url || selectedExercise?.video_url) ? (
                <View style={styles.videoBox}>
                  <YoutubePlayer
                    height={200}
                    play={false}
                    videoId={
                      extractYoutubeId(
                        selectedExercise?.youtube_url || selectedExercise?.video_url
                      )!
                    }
                  />
                </View>
              ) : null}

              <Text style={{ fontSize: 14, color: colors.textSecondary, lineHeight: 21 }}>
                {selectedExercise?.short_description ||
                  selectedExercise?.description_vi ||
                  selectedExercise?.instructions ||
                  selectedExercise?.description}
              </Text>

              {Array.isArray(selectedExercise?.guide_steps) &&
                selectedExercise.guide_steps.length > 0 && (
                  <View style={{ gap: 6, marginTop: 4 }}>
                    <Text style={{ fontSize: 13.5, fontWeight: "800", color: colors.ink }}>
                      Hướng dẫn từng bước:
                    </Text>
                    {selectedExercise.guide_steps.map((st: string, i: number) => (
                      <Text key={`step-${i}`} style={{ fontSize: 13.5, color: colors.textSecondary, lineHeight: 20 }}>
                        {i + 1}. {st}
                      </Text>
                    ))}
                  </View>
                )}
            </ScrollView>

            <BouncyPressable
              disabled={completing}
              onPress={() => void handleCompleteExercise()}
              style={[styles.completeBtn, { backgroundColor: colors.primary }]}
            >
              {completing ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <>
                  <CheckCircle2 size={18} color="#FFFFFF" />
                  <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 14.5 }}>
                    Đánh dấu Hoàn thành bài tập
                  </Text>
                </>
              )}
            </BouncyPressable>
          </View>
        </View>
      </Modal>

      {/* Community Post Composer Modal */}
      <Modal
        visible={composerOpen}
        animationType="slide"
        transparent
        onRequestClose={() => setComposerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Tạo bài chia sẻ mới</Text>
              <Pressable onPress={() => setComposerOpen(false)}>
                <X size={22} color={colors.inkMuted} />
              </Pressable>
            </View>

            <TextInput
              value={postTitle}
              onChangeText={setPostTitle}
              placeholder="Tiêu đề bài viết..."
              placeholderTextColor={colors.inkMuted}
              style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
            />

            <TextInput
              value={postContent}
              onChangeText={setPostContent}
              placeholder="Chia sẻ câu chuyện, góc nhìn hoặc kiến thức của bạn..."
              placeholderTextColor={colors.inkMuted}
              multiline
              style={[
                styles.input,
                { minHeight: 110, textAlignVertical: "top", backgroundColor: colors.surfaceAlt, color: colors.ink },
              ]}
            />

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {HASHTAGS.filter((h) => h.key !== "all").map((h) => (
                <BouncyPressable
                  key={h.key}
                  onPress={() => setPostTag(h.key)}
                  style={[
                    styles.tagChip,
                    { backgroundColor: postTag === h.key ? colors.primary : colors.surfaceAlt },
                  ]}
                >
                  <Text style={{ fontSize: 12, fontWeight: "700", color: postTag === h.key ? "#FFFFFF" : colors.inkMuted }}>
                    {h.label}
                  </Text>
                </BouncyPressable>
              ))}
            </ScrollView>

            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <BouncyPressable
                onPress={() => void pickPostImages()}
                style={[styles.actionPill, { backgroundColor: colors.primarySoft }]}
              >
                <ImageIcon size={16} color={colors.primary} />
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.primary }}>
                  Ảnh ({pickedImages.length}/4)
                </Text>
              </BouncyPressable>

              <BouncyPressable
                onPress={() => setPostAnon((v) => !v)}
                style={[
                  styles.actionPill,
                  { backgroundColor: postAnon ? colors.warmSoft : colors.surfaceAlt },
                ]}
              >
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: postAnon ? colors.warm : colors.inkMuted }}>
                  {postAnon ? "✓ Đăng ẩn danh" : "Đăng công khai"}
                </Text>
              </BouncyPressable>
            </View>

            <BouncyPressable
              disabled={posting || !postContent.trim()}
              onPress={() => void handleCreatePost()}
              style={[styles.completeBtn, { backgroundColor: colors.primary }]}
            >
              {posting ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>Đăng bài ngay</Text>
              )}
            </BouncyPressable>
          </View>
        </View>
      </Modal>

      {/* Share Community Post to Friend Modal */}
      <Modal
        visible={Boolean(sharePostTarget)}
        animationType="slide"
        transparent
        onRequestClose={() => setSharePostTarget(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
            <View style={styles.modalHead}>
              <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]} numberOfLines={1}>
                Chia sẻ bài viết cho bạn bè
              </Text>
              <Pressable onPress={() => setSharePostTarget(null)}>
                <X size={21} color={colors.inkMuted} />
              </Pressable>
            </View>
            {friendsForShareQ.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginVertical: 20 }} />
            ) : (friendsForShareQ.data || []).length === 0 ? (
              <Text style={{ color: colors.inkMuted, textAlign: "center", paddingVertical: 18 }}>
                Bạn chưa có bạn bè nào để chia sẻ. Hãy vào mục Nhắn tin → Tìm & Gợi ý bạn để kết nối!
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 300 }} contentContainerStyle={{ gap: 8 }}>
                {(friendsForShareQ.data || []).map((f: any) => {
                  const fuid = f.user_id || f.friend_id || f.id;
                  const fname = f.display_name || f.full_name || "Bạn bè";
                  return (
                    <BouncyPressable
                      key={`sf-${fuid}`}
                      disabled={sharingToFriend === fuid}
                      onPress={() => void handleSharePostToFriend(f)}
                      style={[
                        styles.actionPill,
                        {
                          backgroundColor: colors.surfaceAlt,
                          justifyContent: "space-between",
                          paddingVertical: 12,
                          borderRadius: 16,
                        },
                      ]}
                    >
                      <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 14 }}>{fname}</Text>
                      <Text style={{ fontWeight: "800", color: colors.primary, fontSize: 12.5 }}>
                        {sharingToFriend === fuid ? "Đang gửi..." : "Gửi →"}
                      </Text>
                    </BouncyPressable>
                  );
                })}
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
  topHeader: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 6 },
  pageTitle: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  segWrap: {
    flexDirection: "row",
    marginHorizontal: 16,
    marginBottom: 8,
    padding: 4,
    borderRadius: 18,
    gap: 4,
  },
  segBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 118 },
  secHeading: { fontSize: 16, fontWeight: "900" },
  lessonCard: {
    borderRadius: 22,
    borderWidth: 1,
    overflow: "hidden",
  },
  thumbWrap: {
    width: "100%",
    height: 168,
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  thumbImg: { width: "100%", height: "100%" },
  thumbFallback: { alignItems: "center", justifyContent: "center" },
  thumbPlayBadge: {
    position: "absolute",
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: "rgba(30, 40, 37, 0.72)",
    alignItems: "center",
    justifyContent: "center",
  },
  durationBadge: {
    position: "absolute",
    right: 12,
    bottom: 10,
    backgroundColor: "rgba(15, 23, 21, 0.78)",
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  durationText: { color: "#FFFFFF", fontSize: 11.5, fontWeight: "800" },
  lessonBody: { padding: 14, gap: 6 },
  lessonMetaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  catPill: { paddingHorizontal: 9, paddingVertical: 3, borderRadius: 999 },
  lessonTitle: { fontSize: 16, fontWeight: "800", lineHeight: 22 },
  lessonDesc: { fontSize: 13, lineHeight: 19 },
  searchWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 13,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  postBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 22,
  },
  tagChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 999 },
  redditCard: { borderRadius: 22, borderWidth: 1, padding: 15, gap: 10 },
  redditHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  authorTapRow: { flexDirection: "row", alignItems: "center", gap: 9, flex: 1 },
  authorAvatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  flairChip: { paddingHorizontal: 9, paddingVertical: 4, borderRadius: 999 },
  redditTitle: { fontSize: 16.5, fontWeight: "900", lineHeight: 22 },
  redditBody: { fontSize: 14, lineHeight: 21 },
  redditSingleImg: { width: "100%", height: 210, borderRadius: 16, marginTop: 4 },
  redditMultiImg: { width: 220, height: 170, borderRadius: 14, marginTop: 4 },
  redditFooter: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  actionPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  savePill: {
    marginLeft: "auto",
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  expertCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 20,
    borderWidth: 1,
  },
  expertAvatar: {
    width: 54,
    height: 54,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
    overflow: "hidden",
  },
  expertAvatarImg: { width: 54, height: 54 },
  fullDirBtn: { height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", marginTop: 4 },
  bentoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    rowGap: 12,
  },
  bentoCard: {
    width: "48.2%",
    borderRadius: 22,
    borderWidth: 1,
    padding: 15,
    gap: 7,
  },
  bentoIcon: {
    width: 44,
    height: 44,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  bentoTitle: { fontSize: 14.5, fontWeight: "800", lineHeight: 20 },
  bentoDesc: { fontSize: 12, lineHeight: 17 },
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
  modalTitle: { fontSize: 17.5, fontWeight: "900" },
  videoBox: { borderRadius: 16, overflow: "hidden" },
  completeBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 50,
    borderRadius: 16,
  },
  input: {
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14,
  },
});
