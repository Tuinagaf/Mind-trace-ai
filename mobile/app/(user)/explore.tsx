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
import { DynamicWellnessBanner, getDailyAtmosphere } from "@/components/DynamicWellnessBanner";
import { AppBackground } from "@/components/AppBackground";
import { PickedUploadFile, pickImagesFromLibrary } from "@/utils/mediaPicker";

type Segment = "wellness" | "community" | "experts" | "tools";

const HASHTAGS = [
  { key: "all", label: "Tất cả" },
  { key: "talk", label: "#Tâm sự" },
  { key: "knowledge", label: "#Kiến thức" },
  { key: "study_work", label: "#Học tập & Công việc" },
  { key: "love_family", label: "#Tình cảm & Gia đình" },
  { key: "healing", label: "#Chữa lành" },
  { key: "sleep_rest", label: "#Giấc ngủ & Nghỉ ngơi" },
  { key: "mindfulness", label: "#Chánh niệm" },
  { key: "relationships", label: "#Quan hệ & Giao tiếp" },
];

const TOPIC_LABEL_MAP: Record<string, string> = HASHTAGS.reduce((acc, item) => {
  acc[item.key] = item.label;
  return acc;
}, {} as Record<string, string>);

function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|youtu\.be\/|embed\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ segment?: string; exerciseId?: string }>();
  const { colors } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const atmosphere = getDailyAtmosphere();
  const [segment, setSegment] = useState<Segment>("wellness");
  const [wellnessTab, setWellnessTab] = useState<"my_plan" | "all">("my_plan");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedExercise, setSelectedExercise] = useState<any | null>(null);
  const [completing, setCompleting] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const handledDeepLinkRef = React.useRef<string | null>(null);

  const [selectedTag, setSelectedTag] = useState("all");
  const [searchQ, setSearchQ] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [postTitle, setPostTitle] = useState("");
  const [postContent, setPostContent] = useState("");
  const [postTag, setPostTag] = useState("talk");
  const [postAnon, setPostAnon] = useState(false);
  const [pickedImages, setPickedImages] = useState<PickedUploadFile[]>([]);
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

  const planQuery = useQuery({
    queryKey: ["mobile", "wellness", "plan"],
    queryFn: () => api.get<any>("/wellness/plan"),
  });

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
      if (selectedTag !== "all") qs.set("topic", selectedTag);
      if (searchQ.trim()) qs.set("search", searchQ.trim());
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

  const myPlanActivities: any[] =
    planQuery.data?.daily_plan?.activities || planQuery.data?.today?.activities || [];
  const planAdjustmentReason: string | null =
    planQuery.data?.signal_decision?.reason_vi ||
    planQuery.data?.plan?.needs_profile?.personal_note ||
    planQuery.data?.adjustment?.reason_vi ||
    planQuery.data?.latest_adjustment?.reason_vi ||
    planQuery.data?.today?.note ||
    null;

  // Auto-open exercise detail modal when deep-linked from AI Tâm sự or Home!
  useEffect(() => {
    const targetId = params.exerciseId;
    if (!targetId || handledDeepLinkRef.current === targetId) return;
    const pool = [...myPlanActivities, ...exercises];
    if (pool.length === 0) return;
    const lower = targetId.toLowerCase();
    const match = pool.find(
      (ex) =>
        String(ex.id || "").toLowerCase() === lower ||
        String(ex.code || "").toLowerCase() === lower ||
        String(ex.title || "").toLowerCase() === lower ||
        String(ex.title || "").toLowerCase().includes(lower)
    );
    if (match) {
      handledDeepLinkRef.current = targetId;
      setSegment("wellness");
      setSelectedExercise(match);
    }
  }, [params.exerciseId, exercises, myPlanActivities]);

  const handleAddToMyPlan = async (ex: any) => {
    const actId = ex.id || ex.code;
    setAddingId(actId);
    try {
      const res: any = await api.post("/wellness/daily/activities/add", { activity_id: actId });
      showToast({
        title: "Đã thêm vào Lộ trình hôm nay!",
        body: res?.message_vi || ex.title,
        variant: "success",
      });
      await queryClient.invalidateQueries({ queryKey: ["mobile", "wellness"] });
      await planQuery.refetch();
    } catch (err: any) {
      showToast({
        title: "Không thể thêm bài tập",
        body: err?.message || "Bài tập có thể đã nằm trong lộ trình hôm nay.",
        variant: "warning",
      });
    } finally {
      setAddingId(null);
    }
  };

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
      await api.post(`/community/posts/${postId}/reactions`, { kind: "empathy" });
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
    const picked = await pickImagesFromLibrary({
      multiple: true,
      selectionLimit: 4,
    });
    if (picked.length > 0) {
      setPickedImages((prev) => [...prev, ...picked].slice(0, 4));
    }
  };

  const handleCreatePost = async () => {
    if (!postContent.trim()) return;
    setPosting(true);
    try {
      const created = await api.post<any>("/community/posts", {
        title: postTitle.trim() || undefined,
        content: postContent.trim(),
        topic_code: postTag || "talk",
        is_anonymous: postAnon,
      });
      const pid = created?.id;
      let failedImages = 0;
      let lastImgError = "";
      if (pid && pickedImages.length > 0) {
        for (const img of pickedImages) {
          const fd = new FormData();
          fd.append("file", {
            uri: img.uri,
            name: img.name,
            type: img.type,
          } as any);
          try {
            await api.postForm(`/community/posts/${pid}/image`, fd);
          } catch (imgErr: any) {
            failedImages += 1;
            lastImgError = imgErr?.message || "Lỗi tải ảnh";
          }
        }
      }
      setPostTitle("");
      setPostContent("");
      setPickedImages([]);
      setComposerOpen(false);
      showToast({
        title:
          failedImages > 0
            ? "Đã đăng bài (một số ảnh tải lỗi)"
            : postTag === "knowledge"
            ? "Đã gửi bài Kiến thức chờ duyệt!"
            : "Đã đăng bài viết!",
        body:
          failedImages > 0
            ? lastImgError || "Có ảnh vượt dung lượng hoặc sai định dạng."
            : postTag === "knowledge"
            ? "Bài viết #Kiến thức sẽ hiển thị ngay khi Quản trị viên phê duyệt."
            : "Bài viết đã xuất hiện trên Cộng đồng.",
        variant: failedImages > 0 ? "warning" : "success",
      });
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
      title: "Thư viện Kiến thức",
      desc: "Bài viết tâm lý học chính thống đã kiểm duyệt",
      icon: BookOpen,
      bg: colors.primarySoft,
      tint: colors.primary,
      route: "/features/knowledge",
    },
    {
      title: "Trở thành Chuyên gia",
      desc: "Nộp hồ sơ xác minh & mở lịch tham vấn",
      icon: ShieldCheck,
      bg: colors.coolSoft,
      tint: colors.cool,
      route: "/features/become-expert",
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
    <AppBackground>
    <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]} edges={["top"]}>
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
                  fontSize: 12,
                  fontWeight: active ? "800" : "600",
                  color: active ? colors.primary : colors.inkMuted,
                }}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.8}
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
              planQuery.isRefetching ||
              exercisesQuery.isRefetching ||
              communityQuery.isRefetching ||
              expertsQuery.isRefetching
            }
            onRefresh={() => {
              void planQuery.refetch();
              void exercisesQuery.refetch();
              void communityQuery.refetch();
              void expertsQuery.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* 1. WELLNESS: SPLIT INTO "LỘ TRÌNH CỦA BẠN" vs "TẤT CẢ BÀI TẬP" LIKE WEB */}
        {segment === "wellness" && (
          <View style={{ gap: 12 }}>
            {/* Dynamic Minimalist Banner changing by Time of Day & Day of Week */}
            <DynamicWellnessBanner>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                <View style={{ backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 10.5, fontWeight: "800" }}>
                    {atmosphere.dayTag.toUpperCase()} • {atmosphere.periodLabel.toUpperCase()}
                  </Text>
                </View>
                <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "800" }}>
                  {myPlanActivities.filter((a) => a.completed || a.status === "completed").length}/
                  {myPlanActivities.length || 0} xong
                </Text>
              </View>
              <Text style={{ color: "#FFFFFF", fontSize: 18, fontWeight: "900", lineHeight: 24 }}>
                Lộ trình Chăm sóc Hôm nay
              </Text>
              <Text style={{ color: "rgba(255,255,255,0.88)", fontSize: 12.5, lineHeight: 18 }}>
                {planAdjustmentReason ||
                  "Tự động điều chỉnh nhẹ nhàng dựa trên nhịp cảm xúc, năng lượng và thói quen của bạn."}
              </Text>
            </DynamicWellnessBanner>

            {/* Sub-tabs matching Web: Lộ trình của bạn | Tất cả bài tập */}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <BouncyPressable
                onPress={() => setWellnessTab("my_plan")}
                style={[
                  styles.tagChip,
                  {
                    flex: 1,
                    alignItems: "center",
                    backgroundColor: wellnessTab === "my_plan" ? colors.primary : colors.surfaceAlt,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: wellnessTab === "my_plan" ? "#FFFFFF" : colors.inkMuted,
                  }}
                >
                  Lộ trình của bạn ({myPlanActivities.length})
                </Text>
              </BouncyPressable>
              <BouncyPressable
                onPress={() => setWellnessTab("all")}
                style={[
                  styles.tagChip,
                  {
                    flex: 1,
                    alignItems: "center",
                    backgroundColor: wellnessTab === "all" ? colors.primary : colors.surfaceAlt,
                  },
                ]}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: wellnessTab === "all" ? "#FFFFFF" : colors.inkMuted,
                  }}
                >
                  Tất cả bài tập ({exercises.length})
                </Text>
              </BouncyPressable>
            </View>

            {wellnessTab === "my_plan" ? (
              planQuery.isLoading ? (
                <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
              ) : myPlanActivities.length === 0 ? (
                <View
                  style={{
                    padding: 20,
                    borderRadius: 20,
                    backgroundColor: colors.card,
                    borderWidth: 1,
                    borderColor: colors.border,
                    alignItems: "center",
                    gap: 8,
                  }}
                >
                  <Sparkles size={26} color={colors.primary} />
                  <Text style={{ fontWeight: "800", fontSize: 15, color: colors.ink }}>
                    Lộ trình hôm nay chưa có bài tập
                  </Text>
                  <Text style={{ fontSize: 13, color: colors.inkMuted, textAlign: "center", lineHeight: 19 }}>
                    Chọn bài tập từ mục “Tất cả bài tập” hoặc chạy Phân tích sâu AI để tự động xếp lịch phù hợp cho bạn.
                  </Text>
                  <BouncyPressable
                    onPress={() => setWellnessTab("all")}
                    style={[styles.postBtn, { backgroundColor: colors.primary, marginTop: 4 }]}
                  >
                    <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
                      Xem tất cả {exercises.length} bài tập →
                    </Text>
                  </BouncyPressable>
                </View>
              ) : (
                myPlanActivities.map((act, idx) => {
                  // Hydrate video_url & guide_steps from library if plan activity only has summary fields
                  const libMatch = exercises.find((e) => e.id === act.id || e.id === act.activity_id);
                  const merged = { ...(libMatch || {}), ...act };
                  const ytId = extractYoutubeId(merged.youtube_url || merged.video_url);
                  const thumbUrl = ytId ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg` : null;
                  const isDone = Boolean(merged.completed || merged.status === "completed");
                  return (
                    <FadeSlideView key={merged.id || idx} delay={Math.min(idx * 35, 160)}>
                      <BouncyPressable
                        onPress={() => setSelectedExercise(merged)}
                        style={[
                          styles.lessonCard,
                          {
                            backgroundColor: colors.card,
                            borderColor: isDone ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <View style={[styles.thumbWrap, { backgroundColor: colors.primarySoft }]}>
                          {thumbUrl ? (
                            <Image source={{ uri: thumbUrl }} style={styles.thumbImg} />
                          ) : (
                            <View style={styles.thumbFallback}>
                              <Sparkles size={28} color={colors.primary} />
                            </View>
                          )}
                          <View style={styles.thumbPlayBadge}>
                            {isDone ? (
                              <CheckCircle2 size={20} color="#FFFFFF" />
                            ) : (
                              <Play size={16} color="#FFFFFF" fill="#FFFFFF" />
                            )}
                          </View>
                          <View style={styles.durationBadge}>
                            <Text style={styles.durationText}>
                              {merged.duration_minutes || 5} phút
                            </Text>
                          </View>
                        </View>
                        <View style={styles.lessonBody}>
                          <View style={styles.lessonMetaRow}>
                            <View
                              style={[
                                styles.catPill,
                                { backgroundColor: isDone ? colors.primarySoft : colors.warmSoft },
                              ]}
                            >
                              <Text
                                style={{
                                  fontSize: 11,
                                  fontWeight: "800",
                                  color: isDone ? colors.primary : colors.warm,
                                }}
                              >
                                {isDone ? "✓ Đã hoàn thành" : merged.category || "Hôm nay"}
                              </Text>
                            </View>
                            {ytId ? (
                              <Text style={{ fontSize: 11, color: colors.primary, fontWeight: "700" }}>
                                ▶ Xem video
                              </Text>
                            ) : null}
                          </View>
                          <Text style={[styles.lessonTitle, { color: colors.ink }]} numberOfLines={2}>
                            {merged.title}
                          </Text>
                          <Text style={[styles.lessonDesc, { color: colors.inkMuted }]} numberOfLines={2}>
                            {merged.short_description || merged.description_vi || merged.description}
                          </Text>
                        </View>
                      </BouncyPressable>
                    </FadeSlideView>
                  );
                })
              )
            ) : (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
                  {[
                    { k: "all", l: "Tất cả" },
                    { k: "breathing", l: "Hít thở" },
                    { k: "grounding", l: "Định tâm" },
                    { k: "sleep_hygiene", l: "Giấc ngủ" },
                    { k: "gentle_movement", l: "Vận động nhẹ" },
                    { k: "reflection", l: "Suy ngẫm" },
                    { k: "focus_study", l: "Tập trung" },
                  ].map((cat) => (
                    <BouncyPressable
                      key={cat.k}
                      onPress={() => setSelectedCategory(cat.k)}
                      style={[
                        styles.tagChip,
                        {
                          backgroundColor:
                            selectedCategory === cat.k ? colors.primarySoft : colors.surfaceAlt,
                        },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12,
                          fontWeight: "800",
                          color: selectedCategory === cat.k ? colors.primary : colors.inkMuted,
                        }}
                      >
                        {cat.l}
                      </Text>
                    </BouncyPressable>
                  ))}
                </ScrollView>

                {exercisesQuery.isLoading ? (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
                ) : (
                  exercises
                    .filter((e) => selectedCategory === "all" || e.category === selectedCategory)
                    .map((ex, idx) => {
                      const ytId = extractYoutubeId(ex.youtube_url || ex.video_url);
                      const thumbUrl = ytId
                        ? `https://img.youtube.com/vi/${ytId}/hqdefault.jpg`
                        : null;
                      const inMyPlan = myPlanActivities.some(
                        (a) => a.id === ex.id || a.activity_id === ex.id
                      );
                      return (
                        <FadeSlideView key={ex.id || idx} delay={Math.min(idx * 25, 160)}>
                          <View
                            style={[
                              styles.lessonCard,
                              { backgroundColor: colors.card, borderColor: colors.border },
                            ]}
                          >
                            <Pressable onPress={() => setSelectedExercise(ex)}>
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
                            </Pressable>

                            <View style={styles.lessonBody}>
                              <View style={styles.lessonMetaRow}>
                                <View style={[styles.catPill, { backgroundColor: colors.primarySoft }]}>
                                  <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                                    {ex.category || "Chăm sóc tâm trí"}
                                  </Text>
                                </View>
                                <BouncyPressable
                                  disabled={inMyPlan || addingId === ex.id}
                                  onPress={() => void handleAddToMyPlan(ex)}
                                  style={{
                                    paddingHorizontal: 10,
                                    paddingVertical: 5,
                                    borderRadius: 999,
                                    backgroundColor: inMyPlan ? colors.surfaceAlt : colors.warmSoft,
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 11,
                                      fontWeight: "800",
                                      color: inMyPlan ? colors.inkMuted : colors.warm,
                                    }}
                                  >
                                    {inMyPlan
                                      ? "✓ Trong lộ trình"
                                      : addingId === ex.id
                                      ? "Đang thêm..."
                                      : "+ Thêm hôm nay"}
                                  </Text>
                                </BouncyPressable>
                              </View>
                              <Pressable onPress={() => setSelectedExercise(ex)}>
                                <Text style={[styles.lessonTitle, { color: colors.ink }]} numberOfLines={2}>
                                  {ex.title}
                                </Text>
                                <Text style={[styles.lessonDesc, { color: colors.inkMuted }]} numberOfLines={2}>
                                  {ex.short_description || ex.description_vi || ex.description || ex.instructions}
                                </Text>
                              </Pressable>
                            </View>
                          </View>
                        </FadeSlideView>
                      );
                    })
                )}
              </>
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
                const authorUid = p.author_profile_id || p.author_id || p.user_id;
                const canOpenProfile = !p.is_anonymous && Boolean(authorUid);
                const authorName = p.is_anonymous
                  ? p.anonymous_label || "Thành viên ẩn danh"
                  : p.author_name || p.author_display || "Thành viên";
                const roleUpper = String(p.author_role || "").toUpperCase();
                const topicCode = p.topic_code || p.hashtag;
                const topicLabel = topicCode ? TOPIC_LABEL_MAP[topicCode] || `#${topicCode}` : null;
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
                          {!p.is_anonymous && p.author_avatar_url ? (
                            <AuthImage uri={p.author_avatar_url} style={styles.authorAvatar} />
                          ) : (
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
                          )}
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
                              {(roleUpper === "PROFESSIONAL" || roleUpper === "ADMIN") && (
                                <ShieldCheck size={13} color={colors.primary} />
                              )}
                            </View>
                            <Text style={{ fontSize: 11, color: colors.inkMuted }}>
                              {p.created_at
                                ? new Date(p.created_at).toLocaleDateString("vi-VN")
                                : "Vừa xong"}
                              {canOpenProfile ? " • Chạm xem trang cá nhân" : ""}
                            </Text>
                          </View>
                        </Pressable>

                        {topicLabel ? (
                          <View style={[styles.flairChip, { backgroundColor: colors.warmSoft }]}>
                            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }}>
                              {topicLabel}
                            </Text>
                          </View>
                        ) : null}
                      </View>

                      {p.author_attribution ? (
                        <View
                          style={{
                            backgroundColor: colors.primarySoft,
                            paddingHorizontal: 10,
                            paddingVertical: 4,
                            borderRadius: 10,
                            alignSelf: "flex-start",
                          }}
                        >
                          <Text style={{ fontSize: 11, fontWeight: "700", color: colors.primary }}>
                            ✓ {p.author_attribution}
                          </Text>
                        </View>
                      ) : null}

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
                            {p.likes_count ?? p.reaction_count ?? 0}
                          </Text>
                        </BouncyPressable>

                        <BouncyPressable
                          onPress={() => router.push(`/features/community-post?id=${p.id}` as any)}
                          style={[styles.actionPill, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <MessageCircle size={15} color={colors.primary} />
                          <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.ink }}>
                            {p.comments_count ?? p.comment_count ?? 0}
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

        {/* 3. VERIFIED EXPERTS PREVIEW & DIRECTORY ENTRY (Rich & Zero-Overflow!) */}
        {segment === "experts" && (
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
              <Text
                style={[styles.secHeading, { color: colors.ink, flex: 1, minWidth: 0 }]}
                numberOfLines={1}
              >
                Chuyên gia đã xác minh
              </Text>
              <BouncyPressable
                onPress={() => router.push("/(user)/experts")}
                style={{
                  paddingHorizontal: 11,
                  paddingVertical: 6,
                  borderRadius: 999,
                  backgroundColor: colors.primarySoft,
                  flexShrink: 0,
                }}
              >
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                  Lịch hẹn →
                </Text>
              </BouncyPressable>
            </View>

            {expertsQuery.isLoading ? (
              <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
            ) : experts.length === 0 ? (
              <Text style={{ color: colors.inkMuted, textAlign: "center", paddingVertical: 24 }}>
                Chưa có chuyên gia nào khả dụng lúc này.
              </Text>
            ) : (
              experts.map((ex: any, idx: number) => {
                const reviewsCnt = Number(ex.reviews_count ?? ex.review_count ?? 0);
                const avgRating = Number(ex.rating ?? ex.rating_avg ?? 0);
                const openCount = Array.isArray(ex.open_slots) ? ex.open_slots.length : 0;
                const specs: string[] = Array.isArray(ex.specializations) ? ex.specializations : [];
                const priceDisplay =
                  Number(ex.hourly_rate_vnd || 0) > 0
                    ? `${Number(ex.hourly_rate_vnd).toLocaleString("vi-VN")}đ/giờ`
                    : ex.hourly_rate || "Liên hệ";

                return (
                  <FadeSlideView key={ex.id || idx} delay={Math.min(idx * 35, 160)}>
                    <BouncyPressable
                      onPress={() => router.push(`/expert/${ex.id}` as any)}
                      style={[
                        styles.expertRichCard,
                        { backgroundColor: colors.card, borderColor: colors.border },
                      ]}
                    >
                      {/* Top: Avatar + Name + Title + Experience */}
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                        <View style={[styles.expertAvatar, { backgroundColor: colors.primarySoft }]}>
                          {ex.avatar_url ? (
                            <AuthImage uri={ex.avatar_url} style={styles.expertAvatarImg} />
                          ) : (
                            <Text style={{ fontWeight: "900", fontSize: 19, color: colors.primary }}>
                              {(ex.display_name || ex.title || "C")[0].toUpperCase()}
                            </Text>
                          )}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                            <Text
                              style={{ fontSize: 15.5, fontWeight: "900", color: colors.ink, flexShrink: 1 }}
                              numberOfLines={1}
                            >
                              {ex.display_name || ex.title}
                            </Text>
                            <ShieldCheck size={14} color={colors.primary} />
                          </View>
                          {ex.title && ex.title !== ex.display_name ? (
                            <Text style={{ fontSize: 12.5, color: colors.inkMuted }} numberOfLines={1}>
                              {ex.title}
                            </Text>
                          ) : null}
                          <View style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 2 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
                              <Star size={12.5} color={colors.sun} fill={colors.sun} />
                              <Text style={{ fontSize: 12, fontWeight: "800", color: colors.ink }}>
                                {reviewsCnt > 0
                                  ? `${avgRating.toFixed(1)} (${reviewsCnt})`
                                  : "Mới tham gia"}
                              </Text>
                            </View>
                            {ex.experience_years ? (
                              <Text style={{ fontSize: 12, color: colors.inkMuted, fontWeight: "600" }}>
                                • {ex.experience_years} năm KN
                              </Text>
                            ) : null}
                          </View>
                        </View>
                      </View>

                      {/* Bio summary */}
                      {ex.bio ? (
                        <Text
                          style={{ fontSize: 13, color: colors.textSecondary, lineHeight: 19 }}
                          numberOfLines={2}
                        >
                          {ex.bio}
                        </Text>
                      ) : null}

                      {/* Specializations tags */}
                      {specs.length > 0 && (
                        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                          {specs.slice(0, 3).map((sp, i) => (
                            <View
                              key={`sp-${i}`}
                              style={{
                                paddingHorizontal: 9,
                                paddingVertical: 4,
                                borderRadius: 999,
                                backgroundColor: colors.surfaceAlt,
                              }}
                            >
                              <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.inkMuted }}>
                                {sp}
                              </Text>
                            </View>
                          ))}
                        </View>
                      )}

                      {/* Bottom Bar: Price + Open Slots + Book CTA */}
                      <View
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 8,
                          paddingTop: 10,
                          borderTopWidth: StyleSheet.hairlineWidth,
                          borderTopColor: colors.border,
                        }}
                      >
                        <View style={{ flex: 1, minWidth: 0 }}>
                          <Text
                            style={{ fontSize: 14, fontWeight: "900", color: colors.primary }}
                            numberOfLines={1}
                          >
                            {priceDisplay}
                          </Text>
                          <Text
                            style={{
                              fontSize: 11.5,
                              fontWeight: "700",
                              color: openCount > 0 ? "#16A34A" : colors.inkMuted,
                              marginTop: 1,
                            }}
                            numberOfLines={1}
                          >
                            {openCount > 0
                              ? `● ${openCount} khung giờ trống`
                              : "Chưa có khung giờ trống"}
                          </Text>
                        </View>
                        <View
                          style={{
                            paddingHorizontal: 13,
                            paddingVertical: 8,
                            borderRadius: 12,
                            backgroundColor: colors.primary,
                            flexShrink: 0,
                          }}
                        >
                          <Text style={{ fontSize: 12, fontWeight: "800", color: "#FFFFFF" }}>
                            Xem & Đặt lịch →
                          </Text>
                        </View>
                      </View>
                    </BouncyPressable>
                  </FadeSlideView>
                );
              })
            )}

            <BouncyPressable
              onPress={() => router.push("/(user)/experts")}
              style={[styles.fullDirBtn, { backgroundColor: colors.surfaceAlt, borderWidth: 1, borderColor: colors.border }]}
            >
              <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 13.5 }}>
                Xem tất cả chuyên gia & Lịch hẹn của tôi →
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

            {/* Live Preview Thumbnails for Attached Post Photos */}
            {pickedImages.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
                {pickedImages.map((img, i) => (
                  <View key={`picked-${i}`} style={{ position: "relative" }}>
                    <Image
                      source={{ uri: img.uri }}
                      style={{ width: 84, height: 84, borderRadius: 14 }}
                    />
                    <Pressable
                      onPress={() =>
                        setPickedImages((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      style={{
                        position: "absolute",
                        top: 4,
                        right: 4,
                        width: 22,
                        height: 22,
                        borderRadius: 11,
                        backgroundColor: "rgba(15,23,21,0.75)",
                        alignItems: "center",
                        justifyContent: "center",
                      }}
                    >
                      <X size={13} color="#FFFFFF" />
                    </Pressable>
                  </View>
                ))}
              </ScrollView>
            )}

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
    </AppBackground>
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
    paddingHorizontal: 3,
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
  expertRichCard: {
    padding: 15,
    borderRadius: 22,
    borderWidth: 1,
    gap: 10,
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
