import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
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
import * as Haptics from "expo-haptics";
import {
  BatteryLow,
  Bookmark,
  BookOpen,
  Brain,
  CheckCircle2,
  ClipboardList,
  Crown,
  Ear,
  Heart,
  HeartHandshake,
  Image as ImageIcon,
  MessageCircle,
  PauseCircle,
  PhoneCall,
  Play,
  PlayCircle,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Sparkles,
  Star,
  Sun,
  X,
  Zap,
} from "lucide-react-native";
import { api, resolveMediaUrl } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";
import { AuthImage } from "@/components/AuthImage";
import { DynamicWellnessBanner, getDailyAtmosphere } from "@/components/DynamicWellnessBanner";
import { AppBackground } from "@/components/AppBackground";
import { PickedUploadFile, pickImagesFromLibrary } from "@/utils/mediaPicker";
import { useResponsive } from "@/utils/responsive";
import {
  extractYoutubeId,
  WELLNESS_CATEGORY_LABELS_VI,
  WellnessPracticeModal,
} from "@/components/WellnessPracticeModal";
import {
  CelebrationData,
  DailyAdaptiveCheckinModal,
  WellnessCelebrationModal,
  WellnessGoalsPanel,
} from "@/components/WellnessAdaptiveModals";
import { CommunityKnowledgeTab } from "@/components/CommunityKnowledgeTab";
import { MobileRoadmapSection } from "@/components/MobileRoadmapSection";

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

export default function ExploreScreen() {
  const params = useLocalSearchParams<{ segment?: string; exerciseId?: string; sub?: string }>();
  const { colors } = useTheme();
  const r = useResponsive();
  const { showToast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const atmosphere = getDailyAtmosphere();
  const localHour = new Date().getHours();
  const [segment, setSegment] = useState<Segment>("wellness");
  const [wellnessTab, setWellnessTab] = useState<"my_plan" | "all" | "goals">("my_plan");
  const [selectedCategory, setSelectedCategory] = useState<string>("now");
  const [selectedExercise, setSelectedExercise] = useState<any | null>(null);
  const [completing, setCompleting] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [manualRefreshing, setManualRefreshing] = useState(false);
  const [checkinModalOpen, setCheckinModalOpen] = useState(false);
  const [adaptiveBusy, setAdaptiveBusy] = useState(false);
  const [celebration, setCelebration] = useState<CelebrationData | null>(null);
  const handledDeepLinkRef = React.useRef<string | null>(null);

  const [selectedTag, setSelectedTag] = useState("all");
  const [communitySubTab, setCommunitySubTab] = useState<"feed" | "knowledge">("feed");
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
    if (params.sub === "my_plan" || params.sub === "all" || params.sub === "goals") {
      setWellnessTab(params.sub);
    }
  }, [params.segment, params.sub]);

  const planQuery = useQuery({
    queryKey: ["mobile", "wellness", "plan", localHour],
    queryFn: () => api.get<any>(`/wellness/plan?local_hour=${localHour}`),
  });

  const exercisesQuery = useQuery({
    queryKey: ["mobile", "wellness", "library", localHour],
    queryFn: () => api.get<any>(`/wellness/library?local_hour=${localHour}`),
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
    : exercisesQuery.data?.items || planQuery.data?.activity_library || [];
  const timeContext = planQuery.data?.time_context || exercisesQuery.data?.time_context || null;
  const timeRecommended: any[] = Array.isArray(timeContext?.recommended_activities)
    ? timeContext.recommended_activities
    : exercises.filter((e) => e.recommended_for_now).slice(0, 4);

  const myPlanActivities: any[] =
    planQuery.data?.daily_plan?.activities || planQuery.data?.today?.activities || [];
  const pendingAdjustments: any[] = Array.isArray(planQuery.data?.pending_adjustments)
    ? planQuery.data.pending_adjustments
    : [];
  const signalDecision = planQuery.data?.signal_decision || null;
  const isPlanPaused = planQuery.data?.plan?.status === "paused";
  const isLowEnergyDay = planQuery.data?.daily_plan?.status === "low_energy_rest";
  const doneTodayCount = myPlanActivities.filter(
    (a) => a.completed || a.status === "completed"
  ).length;
  const todayProgressPct =
    myPlanActivities.length > 0
      ? Math.round((doneTodayCount / myPlanActivities.length) * 100)
      : 0;
  const planAdjustmentReason: string | null =
    signalDecision?.reason_vi ||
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
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["mobile", "wellness"] }),
        queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard"] }),
      ]);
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

  const syncWellnessAndHome = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["mobile", "wellness"] }),
      queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard"] }),
    ]);
    await planQuery.refetch();
  };

  const handleQuickCompleteRoadmapItem = async (actId: string) => {
    setAdaptiveBusy(true);
    try {
      const res: any = await api.post(`/wellness/daily/activities/${actId}/feedback`, {
        outcome: "completed",
        fit_rating: "helpful",
      });
      await syncWellnessAndHome();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast({
        title: "Tuyệt vời! Đã hoàn thành hoạt động",
        body: res?.encouragement_vi || "Mỗi bước nhỏ đều giúp cân bằng tâm trí của bạn.",
        variant: "success",
      });
    } catch (err: any) {
      showToast({
        title: "Không thể cập nhật trạng thái",
        body: err?.message || "Vui lòng thử lại sau.",
        variant: "warning",
      });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleQuickSwapRoadmapItem = async (actId: string) => {
    setAdaptiveBusy(true);
    try {
      const res: any = await api.post(`/wellness/daily/activities/${actId}/feedback`, {
        outcome: "swapped",
        fit_rating: "neutral",
      });
      await syncWellnessAndHome();
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
      showToast({
        title: "Đã đổi bài tập mới!",
        body: res?.swapped_to?.title
          ? `Đã thay bằng: ${res.swapped_to.title}`
          : "Lộ trình đã được làm mới.",
        variant: "success",
      });
    } catch (err: any) {
      showToast({
        title: "Không thể đổi bài tập",
        body: err?.message || "Vui lòng thử lại sau.",
        variant: "warning",
      });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleAddRoadmapSuggested = async (actId: string, preferredSlot?: string) => {
    setAdaptiveBusy(true);
    try {
      const res: any = await api.post("/wellness/daily/activities/add", {
        activity_id: actId,
        ...(preferredSlot ? { preferred_slot: preferredSlot } : {}),
      });
      await syncWellnessAndHome();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast({
        title: "Đã xếp vào lộ trình!",
        body: res?.message_vi || "Bài tập đã được phân vào đúng buổi phù hợp.",
        variant: "success",
      });
    } catch (err: any) {
      showToast({
        title: "Không thêm được bài tập",
        body: err?.message || "Vui lòng thử lại sau.",
        variant: "warning",
      });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleCustomizeRoadmapPrompt = async (prompt: string) => {
    setAdaptiveBusy(true);
    try {
      const res: any = await api.post("/wellness/roadmap/customize", { prompt });
      await syncWellnessAndHome();
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast({
        title: "AI đã sửa lộ trình theo yêu cầu!",
        body: res?.explanation_vi || res?.message_vi,
        variant: "success",
      });
    } catch (err: any) {
      showToast({
        title: "Không sửa được lộ trình",
        body: err?.message || "Vui lòng thử lại sau.",
        variant: "warning",
      });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleExerciseFeedback = async (outcome: "completed" | "swapped" | "skipped") => {
    if (!selectedExercise) return;
    setCompleting(true);
    try {
      const actId = selectedExercise.id || selectedExercise.code;
      let res: any = null;
      try {
        res = await api.post<any>(`/wellness/daily/activities/${actId}/feedback`, {
          outcome,
          fit_rating: outcome === "completed" ? "helpful" : "neutral",
        });
      } catch {
        if (outcome === "completed") {
          await api.post("/wellness/daily/activities/add", { activity_id: actId }).catch(() => {});
          res = await api.post<any>(`/wellness/daily/activities/${actId}/feedback`, {
            outcome: "completed",
            fit_rating: "helpful",
          });
        } else {
          throw new Error("Chỉ có thể đổi hoặc bỏ qua bài tập nằm trong lộ trình hôm nay.");
        }
      }
      setSelectedExercise(null);
      await syncWellnessAndHome();

      if (outcome === "swapped") {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        showToast({
          title: "Đã đổi bài tập phù hợp hơn!",
          body: res?.swapped_to?.title
            ? `Bài thay thế: ${res.swapped_to.title}`
            : "Lộ trình hôm nay đã được làm mới theo năng lượng của bạn.",
          variant: "success",
        });
      } else {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setCelebration({
          outcome,
          encouragement_vi:
            res?.encouragement_vi ||
            (outcome === "completed"
              ? "Tuyệt vời quá! Bạn vừa dành trọn khoảnh khắc này để chăm sóc tâm trí mình."
              : "Không sao cả — hãy chọn một bước nhẹ hơn phù hợp với nhịp hôm nay nhé."),
          completed_today_count: res?.completed_today_count ?? doneTodayCount + 1,
          next_recommendations: Array.isArray(res?.next_recommendations)
            ? res.next_recommendations
            : [],
        });
      }
    } catch (err: any) {
      showToast({
        title: "Không thể cập nhật tiến độ",
        body: err?.message || "Vui lòng thử lại.",
        variant: "warning",
      });
    } finally {
      setCompleting(false);
    }
  };

  const handleDailyAdaptiveCheckin = async (payload: {
    mood_score: number;
    mood_label: string;
    energy_level: number;
    available_minutes: number;
    note?: string;
    wants_adjustment: boolean;
  }) => {
    setAdaptiveBusy(true);
    try {
      const res = await api.post<any>("/wellness/daily/checkin", payload);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCheckinModalOpen(false);
      await syncWellnessAndHome();
      showToast({
        title: "Đã cập nhật check-in thích ứng!",
        body: res?.message_vi || "Xem đề xuất điều chỉnh lộ trình ngay bên dưới nhé.",
        variant: "success",
      });
    } catch (e: any) {
      showToast({ title: "Lỗi check-in", body: e?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleResolveAdjustment = async (adjId: string, action: "apply" | "keep_current") => {
    setAdaptiveBusy(true);
    try {
      await api.post(`/wellness/adjustments/${adjId}/resolve`, { action });
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      await syncWellnessAndHome();
      showToast({
        title: action === "apply" ? "Đã áp dụng điều chỉnh lộ trình!" : "Đã giữ nguyên lộ trình hiện tại",
        variant: "success",
      });
    } catch (e: any) {
      showToast({ title: "Không thể cập nhật", body: e?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleLowEnergyMode = async () => {
    setAdaptiveBusy(true);
    try {
      const res = await api.post<any>("/wellness/daily/low-energy", {});
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      await syncWellnessAndHome();
      showToast({
        title: "Chế độ Năng lượng thấp đã bật",
        body: res?.message_vi || "Hôm nay chỉ ưu tiên các bước nghỉ ngơi thật dịu nhẹ cho bạn.",
        variant: "info",
      });
    } catch (e: any) {
      showToast({ title: "Không bật được chế độ", body: e?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleTogglePausePlan = async () => {
    setAdaptiveBusy(true);
    try {
      const endpoint = isPlanPaused ? "/wellness/resume" : "/wellness/pause";
      const res = await api.post<any>(endpoint, {});
      void Haptics.selectionAsync();
      await syncWellnessAndHome();
      showToast({
        title: isPlanPaused ? "Đã tiếp tục lộ trình!" : "Đã tạm nghỉ lộ trình",
        body: res?.message_vi || "Bạn có thể quay lại bất cứ khi nào thấy sẵn sàng.",
        variant: "info",
      });
    } catch (e: any) {
      showToast({ title: "Không thể thay đổi", body: e?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setAdaptiveBusy(false);
    }
  };

  const handleSaveBaseline = async (payload: {
    focus_areas: string[];
    daily_time_minutes: number;
    preferred_pace: "ultra_gentle" | "gentle" | "moderate";
    personal_note?: string;
  }) => {
    setAdaptiveBusy(true);
    try {
      await api.post("/wellness/baseline", payload);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      await syncWellnessAndHome();
      showToast({
        title: "Đã lưu cấu hình lộ trình nền!",
        body: "Các gợi ý và mục tiêu tuần/tháng đã được cá nhân hóa cho bạn.",
        variant: "success",
      });
    } catch (e: any) {
      showToast({ title: "Không lưu được cấu hình", body: e?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setAdaptiveBusy(false);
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

  const [reactionCountsByPost, setReactionCountsByPost] = useState<
    Record<string, { empathy: number; listen: number; encourage: number }>
  >({});

  const handleReact = async (postId: string, kind: "empathy" | "listen" | "encourage" = "empathy") => {
    try {
      const res: any = await api.post(`/community/posts/${postId}/reactions`, { kind });
      if (res?.counts) {
        setReactionCountsByPost((prev) => ({
          ...prev,
          [postId]: {
            empathy: Number(res.counts.empathy || 0),
            listen: Number(res.counts.listen || 0),
            encourage: Number(res.counts.encourage || 0),
          },
        }));
      }
      void Haptics.selectionAsync().catch(() => {});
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
            refreshing={manualRefreshing}
            onRefresh={async () => {
              setManualRefreshing(true);
              try {
                await Promise.all([
                  planQuery.refetch(),
                  exercisesQuery.refetch(),
                  communityQuery.refetch(),
                  expertsQuery.refetch(),
                ]);
              } finally {
                setManualRefreshing(false);
              }
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* 1. DEEP ADAPTIVE WELLNESS PLAN: HÔM NAY | KHO BÀI TẬP | MỤC TIÊU */}
        {segment === "wellness" && (
          <View style={{ gap: 12 }}>
            {/* Dynamic Minimalist Banner with Progress Bar & Adaptive Quick Controls */}
            <DynamicWellnessBanner>
              <View style={{ flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 6 }}>
                <View style={{ backgroundColor: "rgba(255,255,255,0.2)", paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, flexShrink: 1 }}>
                  <Text style={{ color: "#FFFFFF", fontSize: 10.5, fontWeight: "800" }} numberOfLines={1}>
                    {atmosphere.dayTag.toUpperCase()} • {atmosphere.periodLabel.toUpperCase()}
                  </Text>
                </View>
                <Text style={{ color: "#FFFFFF", fontSize: 12, fontWeight: "900", flexShrink: 0 }}>
                  {doneTodayCount}/{myPlanActivities.length || 0} xong ({todayProgressPct}%)
                </Text>
              </View>

              <Text style={{ color: "#FFFFFF", fontSize: 18, fontWeight: "900", lineHeight: 24 }}>
                {isPlanPaused
                  ? "Lộ trình đang tạm nghỉ dịu nhẹ"
                  : isLowEnergyDay
                  ? "Chế độ Năng lượng thấp hôm nay"
                  : todayProgressPct === 100 && myPlanActivities.length > 0
                  ? "🎉 Hoàn thành 100% Lộ trình hôm nay!"
                  : "Lộ trình Cảm xúc Thích ứng"}
              </Text>

              {/* Progress Bar */}
              <View style={{ height: 7, borderRadius: 999, backgroundColor: "rgba(255,255,255,0.22)", overflow: "hidden" }}>
                <View
                  style={{
                    height: "100%",
                    width: `${todayProgressPct}%`,
                    backgroundColor: "#FFFFFF",
                    borderRadius: 999,
                  }}
                />
              </View>

              <Text style={{ color: "rgba(255,255,255,0.9)", fontSize: 12.5, lineHeight: 18 }}>
                {planAdjustmentReason ||
                  "Tự động điều chỉnh nhẹ nhàng dựa trên nhịp cảm xúc, năng lượng và thói quen của bạn."}
              </Text>

              {/* Quick Adaptive Controls */}
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 7, marginTop: 2 }}>
                <BouncyPressable
                  disabled={adaptiveBusy}
                  onPress={() => setCheckinModalOpen(true)}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: "#FFFFFF",
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                    borderRadius: 999,
                  }}
                >
                  <Zap size={13} color={colors.primary} />
                  <Text style={{ fontSize: 11.5, fontWeight: "900", color: colors.primary }}>
                    Check-in thích ứng
                  </Text>
                </BouncyPressable>

                <BouncyPressable
                  disabled={adaptiveBusy}
                  onPress={() => void handleLowEnergyMode()}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: isLowEnergyDay ? "#0284C7" : "rgba(255,255,255,0.22)",
                    borderWidth: 1.5,
                    borderColor: isLowEnergyDay ? "#FFFFFF" : "rgba(255,255,255,0.35)",
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                    borderRadius: 999,
                  }}
                >
                  <BatteryLow size={13} color="#FFFFFF" />
                  <Text style={{ fontSize: 11.5, fontWeight: "900", color: "#FFFFFF" }}>
                    {isLowEnergyDay ? "Hôm nay mệt ✓" : "Hôm nay mệt"}
                  </Text>
                </BouncyPressable>

                <BouncyPressable
                  disabled={adaptiveBusy}
                  onPress={() => void handleTogglePausePlan()}
                  style={{
                    flexDirection: "row",
                    alignItems: "center",
                    gap: 5,
                    backgroundColor: isPlanPaused ? "#D97706" : "rgba(255,255,255,0.22)",
                    borderWidth: 1.5,
                    borderColor: isPlanPaused ? "#FFFFFF" : "rgba(255,255,255,0.35)",
                    paddingHorizontal: 11,
                    paddingVertical: 7,
                    borderRadius: 999,
                  }}
                >
                  {isPlanPaused ? (
                    <PlayCircle size={13} color="#FFFFFF" />
                  ) : (
                    <PauseCircle size={13} color="#FFFFFF" />
                  )}
                  <Text style={{ fontSize: 11.5, fontWeight: "900", color: "#FFFFFF" }}>
                    {isPlanPaused ? "Đang tạm nghỉ ✓" : "Tạm nghỉ"}
                  </Text>
                </BouncyPressable>
              </View>
            </DynamicWellnessBanner>

            {/* 3 Sub-tabs: Hôm nay | Kho bài tập | Mục tiêu */}
            <View style={{ flexDirection: "row", gap: 6 }}>
              {(
                [
                  { k: "my_plan", label: `Hôm nay (${myPlanActivities.length})` },
                  { k: "all", label: `Kho bài tập (${exercises.length})` },
                  { k: "goals", label: "Mục tiêu" },
                ] as const
              ).map((t) => {
                const active = wellnessTab === t.k;
                return (
                  <BouncyPressable
                    key={t.k}
                    onPress={() => {
                      void Haptics.selectionAsync();
                      setWellnessTab(t.k);
                    }}
                    style={[
                      styles.tagChip,
                      {
                        flex: 1,
                        alignItems: "center",
                        paddingHorizontal: 8,
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "800",
                        color: active ? "#FFFFFF" : colors.inkMuted,
                      }}
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={0.82}
                    >
                      {t.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>

            {wellnessTab === "goals" ? (
              <WellnessGoalsPanel
                planData={planQuery.data}
                savingBaseline={adaptiveBusy}
                onSaveBaseline={(payload) => void handleSaveBaseline(payload)}
              />
            ) : wellnessTab === "my_plan" ? (
              <>
                {/* Multi-Horizon Sáng / Trưa / Tối • Ngày / Tuần / Tháng Roadmap + Prompt AI + 2 Mốc Tuần + Bài gợi ý ngoài lộ trình */}
                {planQuery.data?.roadmap ? (
                  <MobileRoadmapSection
                    roadmap={planQuery.data.roadmap}
                    busy={adaptiveBusy}
                    onOpenExercise={(item) => setSelectedExercise(item)}
                    onCompleteItem={(actId) => void handleQuickCompleteRoadmapItem(actId)}
                    onSwapItem={(actId) => void handleQuickSwapRoadmapItem(actId)}
                    onAddSuggestedExercise={(actId, slot) =>
                      void handleAddRoadmapSuggested(actId, slot)
                    }
                    onCustomizeByPrompt={handleCustomizeRoadmapPrompt}
                  />
                ) : null}

                {/* Pending Adaptive Adjustment Proposals */}
                {pendingAdjustments.length > 0 && (
                  <View style={{ gap: 8 }}>
                    {pendingAdjustments.map((adj: any) => (
                      <View
                        key={adj.id}
                        style={{
                          padding: 14,
                          borderRadius: 20,
                          backgroundColor: colors.card,
                          borderWidth: 1.5,
                          borderColor: colors.primary,
                          gap: 8,
                        }}
                      >
                        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                          <Sparkles size={15} color={colors.primary} />
                          <Text style={{ fontSize: 13, fontWeight: "900", color: colors.primary }}>
                            Đề xuất điều chỉnh lộ trình mới
                          </Text>
                        </View>
                        <Text style={{ fontSize: 13, color: colors.ink, lineHeight: 19 }}>
                          {adj.reason_vi}
                        </Text>
                        {adj.reflection_prompt_vi ? (
                          <Text
                            style={{
                              fontSize: 12,
                              fontStyle: "italic",
                              color: colors.inkMuted,
                              backgroundColor: colors.surfaceAlt,
                              padding: 10,
                              borderRadius: 12,
                            }}
                          >
                            “{adj.reflection_prompt_vi}”
                          </Text>
                        ) : null}
                        <View style={{ flexDirection: "row", gap: 8 }}>
                          <BouncyPressable
                            disabled={adaptiveBusy}
                            onPress={() => void handleResolveAdjustment(adj.id, "apply")}
                            style={{
                              flex: 1,
                              paddingVertical: 10,
                              borderRadius: 12,
                              backgroundColor: colors.primary,
                              alignItems: "center",
                            }}
                          >
                            <Text style={{ color: "#FFFFFF", fontSize: 12.5, fontWeight: "800" }}>
                              Áp dụng đề xuất
                            </Text>
                          </BouncyPressable>
                          <BouncyPressable
                            disabled={adaptiveBusy}
                            onPress={() => void handleResolveAdjustment(adj.id, "keep_current")}
                            style={{
                              flex: 1,
                              paddingVertical: 10,
                              borderRadius: 12,
                              backgroundColor: colors.surfaceAlt,
                              alignItems: "center",
                            }}
                          >
                            <Text style={{ color: colors.inkMuted, fontSize: 12.5, fontWeight: "800" }}>
                              Giữ nguyên
                            </Text>
                          </BouncyPressable>
                        </View>
                      </View>
                    ))}
                  </View>
                )}

                {/* Multi-Signal Insight Strip — Responsive for 375pt iPhone 8 & larger */}
                {signalDecision && Array.isArray(signalDecision.signals_used) && signalDecision.signals_used.length > 0 && (
                  <View
                    style={{
                      padding: r.isCompact ? 12 : 14,
                      borderRadius: 18,
                      backgroundColor: colors.card,
                      borderWidth: 1,
                      borderColor: colors.border,
                      gap: 10,
                    }}
                  >
                    <View
                      style={{
                        flexDirection: "row",
                        alignItems: "center",
                        justifyContent: "space-between",
                        flexWrap: "wrap",
                        gap: 8,
                      }}
                    >
                      <Text
                        style={{
                          fontSize: r.fs(11.5),
                          fontWeight: "900",
                          color: colors.primary,
                          flexShrink: 1,
                        }}
                      >
                        ✦ TÍN HIỆU THÍCH ỨNG ĐA NGUỒN
                      </Text>
                      {!r.isCompact && signalDecision.recommend_expert ? (
                        <BouncyPressable
                          onPress={() => router.push("/(user)/experts")}
                          style={{
                            paddingHorizontal: 10,
                            paddingVertical: 5,
                            borderRadius: 999,
                            backgroundColor: colors.warmSoft,
                            flexShrink: 0,
                          }}
                        >
                          <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.warm }}>
                            Gặp chuyên gia →
                          </Text>
                        </BouncyPressable>
                      ) : null}
                    </View>
                    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                      {signalDecision.signals_used.slice(0, 4).map((sig: any, idx: number) => (
                        <View
                          key={sig.source || idx}
                          style={{
                            paddingHorizontal: 9,
                            paddingVertical: 6,
                            borderRadius: 10,
                            backgroundColor: colors.surfaceAlt,
                            maxWidth: "100%",
                          }}
                        >
                          <Text style={{ fontSize: r.fs(11.5), color: colors.ink, lineHeight: 16 }}>
                            <Text style={{ fontWeight: "800" }}>{sig.label_vi}: </Text>
                            {sig.summary_vi}
                          </Text>
                        </View>
                      ))}
                    </View>
                    {r.isCompact && signalDecision.recommend_expert ? (
                      <BouncyPressable
                        onPress={() => router.push("/(user)/experts")}
                        style={{
                          flexDirection: "row",
                          alignItems: "center",
                          justifyContent: "center",
                          gap: 6,
                          paddingVertical: 10,
                          paddingHorizontal: 12,
                          borderRadius: 12,
                          backgroundColor: colors.warmSoft,
                        }}
                      >
                        <HeartHandshake size={15} color={colors.warm} />
                        <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.warm }}>
                          Kết nối chuyên gia tư vấn →
                        </Text>
                      </BouncyPressable>
                    ) : null}
                  </View>
                )}

                {planQuery.isLoading ? (
                  <ActivityIndicator color={colors.primary} style={{ marginTop: 24 }} />
                ) : planQuery.data?.roadmap ? null : myPlanActivities.length === 0 ? (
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
                      Chọn bài tập từ mục “Kho bài tập” hoặc chạy Phân tích sâu AI để tự động xếp lịch phù hợp cho bạn.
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
                    const isSkipped = merged.status === "skipped";
                    const catLabel =
                      WELLNESS_CATEGORY_LABELS_VI[merged.category] || merged.category || "Hôm nay";
                    return (
                      <FadeSlideView key={merged.id || idx} delay={Math.min(idx * 35, 160)}>
                        <BouncyPressable
                          onPress={() => setSelectedExercise(merged)}
                          style={[
                            styles.lessonCard,
                            {
                              backgroundColor: colors.card,
                              borderColor: isDone ? colors.primary : colors.border,
                              opacity: isSkipped ? 0.72 : 1,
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
                            <View style={[styles.lessonMetaRow, { flexWrap: "wrap", gap: 6 }]}>
                              <View
                                style={[
                                  styles.catPill,
                                  { backgroundColor: isDone ? colors.primarySoft : colors.warmSoft },
                                ]}
                              >
                                <Text
                                  style={{
                                    fontSize: 10.5,
                                    fontWeight: "800",
                                    color: isDone ? colors.primary : colors.warm,
                                  }}
                                  numberOfLines={1}
                                >
                                  {isDone ? "✓ Đã hoàn thành" : isSkipped ? "Đã bỏ qua" : catLabel}
                                </Text>
                              </View>
                              <Text style={{ fontSize: 11, color: colors.primary, fontWeight: "800" }}>
                                {ytId ? "▶ Video & Hẹn giờ" : "⏱ Tập dẫn nhịp"}
                              </Text>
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
                )}

                {/* Time-of-Day Smart Adaptive Strip inside Hôm nay */}
                {timeContext && timeRecommended.length > 0 && (
                  <View
                    style={{
                      padding: r.isCompact ? 13 : 15,
                      borderRadius: 20,
                      backgroundColor: colors.card,
                      borderWidth: 1,
                      borderColor: colors.border,
                      gap: 10,
                    }}
                  >
                    <View style={{ gap: 3 }}>
                      <Text style={{ fontSize: r.fs(11), fontWeight: "900", color: colors.primary }}>
                        ✦ THÍCH ỨNG THEO KHUNG GIỜ • {String(timeContext.label_vi || "").toUpperCase()} ({timeContext.window_vi})
                      </Text>
                      <Text style={{ fontSize: r.fs(14.5), fontWeight: "900", color: colors.ink }}>
                        {timeContext.headline_vi}
                      </Text>
                      <Text style={{ fontSize: r.fs(12.5), color: colors.inkMuted, lineHeight: 18 }}>
                        {timeContext.rationale_vi}
                      </Text>
                    </View>

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 10 }}>
                      {timeRecommended.map((rec: any) => {
                        const inPlan = myPlanActivities.some(
                          (a) => a.id === rec.id || a.activity_id === rec.id
                        );
                        return (
                          <View
                            key={`tod-${rec.id}`}
                            style={{
                              width: r.isCompact ? 215 : 235,
                              padding: 12,
                              borderRadius: 16,
                              backgroundColor: colors.surfaceAlt,
                              borderWidth: 1,
                              borderColor: colors.border,
                              justifyContent: "space-between",
                              gap: 8,
                            }}
                          >
                            <View style={{ gap: 4 }}>
                              <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                                {WELLNESS_CATEGORY_LABELS_VI[rec.category] || rec.category} • {rec.duration_minutes || 5}p
                              </Text>
                              <Text style={{ fontSize: r.fs(13.5), fontWeight: "800", color: colors.ink }} numberOfLines={2}>
                                {rec.title}
                              </Text>
                            </View>
                            <View style={{ flexDirection: "row", gap: 6 }}>
                              <BouncyPressable
                                onPress={() => setSelectedExercise(rec)}
                                style={{
                                  flex: 1,
                                  paddingVertical: 7,
                                  borderRadius: 10,
                                  backgroundColor: colors.card,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                  alignItems: "center",
                                }}
                              >
                                <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.ink }}>
                                  Tập ngay
                                </Text>
                              </BouncyPressable>
                              <BouncyPressable
                                disabled={inPlan || addingId === rec.id}
                                onPress={() => void handleAddToMyPlan(rec)}
                                style={{
                                  flex: 1,
                                  paddingVertical: 7,
                                  borderRadius: 10,
                                  backgroundColor: inPlan ? colors.card : colors.primary,
                                  alignItems: "center",
                                }}
                              >
                                <Text
                                  style={{
                                    fontSize: 11.5,
                                    fontWeight: "800",
                                    color: inPlan ? colors.inkMuted : "#FFFFFF",
                                  }}
                                >
                                  {inPlan ? "✓ Đã thêm" : addingId === rec.id ? "..." : "+ Thêm"}
                                </Text>
                              </BouncyPressable>
                            </View>
                          </View>
                        );
                      })}
                    </ScrollView>
                  </View>
                )}
              </>
            ) : (
              <>
                {timeContext ? (
                  <View
                    style={{
                      padding: 12,
                      borderRadius: 16,
                      backgroundColor: colors.primarySoft,
                      gap: 3,
                    }}
                  >
                    <Text style={{ fontSize: r.fs(12), fontWeight: "900", color: colors.primary }}>
                      ✦ Kho bài tập tự ưu tiên cho {timeContext.label_vi} ({timeContext.window_vi})
                    </Text>
                    <Text style={{ fontSize: r.fs(12), color: colors.textSecondary, lineHeight: 17 }}>
                      {timeContext.rationale_vi}
                    </Text>
                  </View>
                ) : null}

                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
                  {[
                    { k: "now", l: `✦ ${timeContext?.label_vi || "Lúc này"}` },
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
                  [...exercises]
                    .filter((e) =>
                      selectedCategory === "now"
                        ? Boolean(e.recommended_for_now)
                        : selectedCategory === "all" || e.category === selectedCategory
                    )
                    .sort(
                      (a, b) =>
                        Number(b.time_match_priority || 0) - Number(a.time_match_priority || 0)
                    )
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
                              <View style={[styles.lessonMetaRow, { flexWrap: "wrap", gap: 6 }]}>
                                <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 5, flex: 1, minWidth: 0 }}>
                                  <View style={[styles.catPill, { backgroundColor: colors.primarySoft }]}>
                                    <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }} numberOfLines={1}>
                                      {WELLNESS_CATEGORY_LABELS_VI[ex.category] || ex.category || "Chăm sóc tâm trí"}
                                    </Text>
                                  </View>
                                  {ex.recommended_for_now ? (
                                    <View style={[styles.catPill, { backgroundColor: colors.warmSoft }]}>
                                      <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.warm }} numberOfLines={1}>
                                        ✦ Hợp lúc này
                                      </Text>
                                    </View>
                                  ) : null}
                                </View>
                                <BouncyPressable
                                  disabled={inMyPlan || addingId === ex.id}
                                  onPress={() => void handleAddToMyPlan(ex)}
                                  style={{
                                    paddingHorizontal: 10,
                                    paddingVertical: 5,
                                    borderRadius: 999,
                                    backgroundColor: inMyPlan ? colors.surfaceAlt : colors.primary,
                                    flexShrink: 0,
                                  }}
                                >
                                  <Text
                                    style={{
                                      fontSize: 11,
                                      fontWeight: "800",
                                      color: inMyPlan ? colors.inkMuted : "#FFFFFF",
                                    }}
                                  >
                                    {inMyPlan
                                      ? "✓ Trong lộ trình"
                                      : addingId === ex.id
                                      ? "Đang thêm..."
                                      : "+ Thêm"}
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

        {/* 2. REDDIT-STYLE COMMUNITY FEED + KNOWLEDGE LIBRARY SUB-TABS */}
        {segment === "community" && (
          <View style={{ gap: 12 }}>
            {/* Sub-tab Switcher: Bảng tin Cộng đồng | Tài liệu & Kiến thức */}
            <View
              style={{
                flexDirection: "row",
                gap: 8,
                padding: 4,
                borderRadius: 16,
                backgroundColor: colors.surfaceAlt,
              }}
            >
              <BouncyPressable
                onPress={() => setCommunitySubTab("feed")}
                style={{
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 12,
                  alignItems: "center",
                  backgroundColor: communitySubTab === "feed" ? colors.card : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: communitySubTab === "feed" ? colors.primary : colors.inkMuted,
                  }}
                >
                  Bảng tin Cộng đồng
                </Text>
              </BouncyPressable>
              <BouncyPressable
                onPress={() => setCommunitySubTab("knowledge")}
                style={{
                  flex: 1,
                  paddingVertical: 9,
                  borderRadius: 12,
                  alignItems: "center",
                  backgroundColor: communitySubTab === "knowledge" ? colors.card : "transparent",
                }}
              >
                <Text
                  style={{
                    fontSize: 12.5,
                    fontWeight: "800",
                    color: communitySubTab === "knowledge" ? colors.primary : colors.inkMuted,
                  }}
                >
                  Tài liệu & Kiến thức
                </Text>
              </BouncyPressable>
            </View>

            {communitySubTab === "knowledge" ? (
              <CommunityKnowledgeTab />
            ) : (
            <>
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
                const images: string[] = (
                  Array.isArray(p.image_urls)
                    ? p.image_urls
                    : p.image_url
                    ? [p.image_url]
                    : []
                ).filter((u: any) => typeof u === "string" && u.trim().length > 0);
                const rxCounts = reactionCountsByPost[p.id] ||
                  p.reaction_counts || {
                    empathy: p.likes_count ?? p.reaction_count ?? 0,
                    listen: 0,
                    encourage: 0,
                  };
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
                          <View style={{ flex: 1, minWidth: 0 }}>
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                              <Text
                                style={{
                                  fontWeight: "800",
                                  fontSize: 13.5,
                                  flexShrink: 1,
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
                            <Text style={{ fontSize: 11, color: colors.inkMuted }} numberOfLines={1}>
                              {p.created_at
                                ? new Date(p.created_at).toLocaleDateString("vi-VN")
                                : "Vừa xong"}
                              {canOpenProfile ? " • Chạm xem trang cá nhân" : ""}
                            </Text>
                          </View>
                        </Pressable>

                        {topicLabel ? (
                          <View style={[styles.flairChip, { backgroundColor: colors.warmSoft, maxWidth: 126, flexShrink: 0 }]}>
                            <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }} numberOfLines={1}>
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
                          <AuthImage uri={images[0]} style={styles.redditSingleImg} hideOnError />
                        ) : images.length > 1 ? (
                          <ScrollView
                            horizontal
                            showsHorizontalScrollIndicator={false}
                            contentContainerStyle={{ gap: 8 }}
                          >
                            {images.map((img, i) => (
                              <AuthImage key={i} uri={img} style={styles.redditMultiImg} hideOnError />
                            ))}
                          </ScrollView>
                        ) : null}
                      </Pressable>

                      {/* Compact 1-Row Reaction & Action Strip (Icon + Badge góc trên phải) */}
                      <View style={[styles.redditFooter, { borderTopColor: colors.border }]}>
                        <View style={styles.reactionRow}>
                          {(
                            [
                              { kind: "empathy", label: "Đồng cảm", Icon: Heart, tint: colors.warm },
                              { kind: "listen", label: "Lắng nghe", Icon: Ear, tint: colors.primary },
                              { kind: "encourage", label: "Tiếp sức", Icon: Sparkles, tint: colors.sun },
                            ] as const
                          ).map(({ kind, label, Icon, tint }) => {
                            const cnt = Number(rxCounts[kind] || 0);
                            return (
                              <BouncyPressable
                                key={kind}
                                onPress={() => void handleReact(p.id, kind)}
                                style={[
                                  styles.rxIconBtn,
                                  {
                                    backgroundColor: cnt > 0 ? tint + "18" : colors.surfaceAlt,
                                    borderColor: cnt > 0 ? tint + "45" : "transparent",
                                  },
                                ]}
                              >
                                <Icon size={16} color={tint} />
                                {cnt > 0 && (
                                  <View style={[styles.rxBadge, { backgroundColor: tint }]}>
                                    <Text style={styles.rxBadgeText}>
                                      {cnt > 99 ? "99+" : cnt}
                                    </Text>
                                  </View>
                                )}
                              </BouncyPressable>
                            );
                          })}
                        </View>

                        <View style={styles.redditMetaActions}>
                          <BouncyPressable
                            onPress={() => router.push(`/features/community-post?id=${p.id}` as any)}
                            style={[styles.actionPillCompact, { backgroundColor: colors.surfaceAlt }]}
                          >
                            <MessageCircle size={14.5} color={colors.primary} />
                            <Text style={{ fontSize: 12, fontWeight: "700", color: colors.ink }}>
                              {p.comments_count ?? p.comment_count ?? 0}
                            </Text>
                          </BouncyPressable>

                          <BouncyPressable
                            onPress={() => setSharePostTarget(p)}
                            style={[styles.actionPillCompact, { backgroundColor: colors.surfaceAlt }]}
                          >
                            <Share2 size={14.5} color={colors.cool} />
                            <Text style={{ fontSize: 11.5, fontWeight: "700", color: colors.ink }}>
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
                    </View>
                  </FadeSlideView>
                );
              })
            )}
            </>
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

      {/* Interactive Wellness Practice Modal (Timer + Video + Step Checklist + Swap/Skip) */}
      <WellnessPracticeModal
        exercise={selectedExercise}
        inTodayPlan={Boolean(
          selectedExercise &&
            myPlanActivities.some(
              (a) => a.id === selectedExercise.id || a.activity_id === selectedExercise.id
            )
        )}
        busy={completing}
        onClose={() => setSelectedExercise(null)}
        onFeedback={(outcome) => void handleExerciseFeedback(outcome)}
      />

      {/* Daily Adaptive Check-in Modal */}
      <DailyAdaptiveCheckinModal
        visible={checkinModalOpen}
        busy={adaptiveBusy}
        onClose={() => setCheckinModalOpen(false)}
        onSubmit={(payload) => void handleDailyAdaptiveCheckin(payload)}
      />

      {/* Celebration & Next Exercise Recommendations Modal */}
      <WellnessCelebrationModal
        data={celebration}
        addingId={addingId}
        onClose={() => setCelebration(null)}
        onPracticeNow={(ex) => {
          setCelebration(null);
          setSelectedExercise(ex);
        }}
        onAddToday={(ex) => {
          void handleAddToMyPlan(ex);
          setCelebration(null);
        }}
      />

      {/* Community Post Composer Modal (Full-Height Keyboard-Aware Scrollable Sheet) */}
      <Modal
        visible={composerOpen}
        animationType="slide"
        presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
        onRequestClose={() => setComposerOpen(false)}
      >
        <SafeAreaView style={{ flex: 1, backgroundColor: colors.card }} edges={["top", "bottom"]}>
          <KeyboardAvoidingView
            style={{ flex: 1 }}
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            keyboardVerticalOffset={Platform.OS === "ios" ? 12 : 0}
          >
            {/* Fixed Top Header */}
            <View
              style={[
                styles.composerHeader,
                { borderBottomColor: colors.border, backgroundColor: colors.card },
              ]}
            >
              <Pressable
                onPress={() => setComposerOpen(false)}
                hitSlop={10}
                style={{ paddingVertical: 6, paddingHorizontal: 4 }}
              >
                <Text style={{ fontSize: 15, fontWeight: "700", color: colors.inkMuted }}>Hủy</Text>
              </Pressable>

              <Text style={[styles.modalTitle, { color: colors.ink, fontSize: 16.5 }]}>
                Tạo bài chia sẻ mới
              </Text>

              <BouncyPressable
                disabled={posting || !postContent.trim()}
                onPress={() => void handleCreatePost()}
                style={{
                  paddingHorizontal: 14,
                  paddingVertical: 8,
                  borderRadius: 999,
                  backgroundColor:
                    posting || !postContent.trim() ? colors.surfaceAlt : colors.primary,
                }}
              >
                {posting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={{
                      fontSize: 13.5,
                      fontWeight: "800",
                      color: !postContent.trim() ? colors.inkMuted : "#FFFFFF",
                    }}
                  >
                    Đăng
                  </Text>
                )}
              </BouncyPressable>
            </View>

            {/* Smooth Scrollable Composer Body */}
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 14 }}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              showsVerticalScrollIndicator={false}
            >
              {/* Topic Hashtags */}
              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.inkMuted }}>
                  CHỦ ĐỀ BÀI VIẾT
                </Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerStyle={{ gap: 6, paddingVertical: 2 }}
                >
                  {HASHTAGS.filter((h) => h.key !== "all").map((h) => (
                    <BouncyPressable
                      key={h.key}
                      onPress={() => setPostTag(h.key)}
                      style={[
                        styles.tagChip,
                        { backgroundColor: postTag === h.key ? colors.primary : colors.surfaceAlt },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 12.5,
                          fontWeight: "700",
                          color: postTag === h.key ? "#FFFFFF" : colors.inkMuted,
                        }}
                      >
                        {h.label}
                      </Text>
                    </BouncyPressable>
                  ))}
                </ScrollView>
                {postTag === "kien_thuc" && (
                  <View
                    style={{
                      paddingHorizontal: 11,
                      paddingVertical: 8,
                      borderRadius: 12,
                      backgroundColor: colors.primarySoft,
                    }}
                  >
                    <Text style={{ fontSize: 11.5, color: colors.primary, fontWeight: "700", lineHeight: 16 }}>
                      Bài gắn thẻ #Kiến thức sẽ được Quản trị viên duyệt trước khi hiển thị công khai kèm huy hiệu tác giả.
                    </Text>
                  </View>
                )}
              </View>

              {/* Title Input */}
              <View style={{ gap: 6 }}>
                <Text style={{ fontSize: 12, fontWeight: "800", color: colors.inkMuted }}>
                  TIÊU ĐỀ (KHÔNG BẮT BUỘC)
                </Text>
                <TextInput
                  value={postTitle}
                  onChangeText={setPostTitle}
                  placeholder="Đặt một tiêu đề ngắn gọn, dễ đồng cảm..."
                  placeholderTextColor={colors.inkMuted}
                  maxLength={120}
                  returnKeyType="next"
                  style={[
                    styles.input,
                    {
                      backgroundColor: colors.surfaceAlt,
                      color: colors.ink,
                      borderWidth: 1,
                      borderColor: colors.border,
                      fontWeight: "700",
                      fontSize: 15,
                    },
                  ]}
                />
              </View>

              {/* Main Content Input (auto-grows inside outer ScrollView so user always sees every line) */}
              <View style={{ gap: 6 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.inkMuted }}>
                    NỘI DUNG CHIA SẺ
                  </Text>
                  <Text style={{ fontSize: 11.5, fontWeight: "600", color: colors.inkMuted }}>
                    {postContent.length}/3000
                  </Text>
                </View>
                <TextInput
                  value={postContent}
                  onChangeText={setPostContent}
                  placeholder="Chia sẻ câu chuyện, góc nhìn hoặc kiến thức của bạn... (Hỗ trợ xuống dòng thoải mái)"
                  placeholderTextColor={colors.inkMuted}
                  multiline
                  scrollEnabled={false}
                  maxLength={3000}
                  style={[
                    styles.input,
                    {
                      minHeight: 160,
                      textAlignVertical: "top",
                      backgroundColor: colors.surfaceAlt,
                      color: colors.ink,
                      borderWidth: 1,
                      borderColor: colors.border,
                      fontSize: 14.5,
                      lineHeight: 22,
                      paddingTop: 12,
                      paddingBottom: 14,
                    },
                  ]}
                />
              </View>

              {/* Live Preview Thumbnails for Attached Post Photos */}
              {pickedImages.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.inkMuted }}>
                    ẢNH ĐÍNH KÈM ({pickedImages.length}/4)
                  </Text>
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    keyboardShouldPersistTaps="handled"
                    contentContainerStyle={{ gap: 10 }}
                  >
                    {pickedImages.map((img, i) => (
                      <View key={`picked-${i}`} style={{ position: "relative" }}>
                        <Image
                          source={{ uri: img.uri }}
                          style={{
                            width: 96,
                            height: 96,
                            borderRadius: 16,
                            borderWidth: 1,
                            borderColor: colors.border,
                          }}
                        />
                        <Pressable
                          onPress={() =>
                            setPickedImages((prev) => prev.filter((_, idx) => idx !== i))
                          }
                          style={{
                            position: "absolute",
                            top: 5,
                            right: 5,
                            width: 24,
                            height: 24,
                            borderRadius: 12,
                            backgroundColor: "rgba(15,23,21,0.78)",
                            alignItems: "center",
                            justifyContent: "center",
                          }}
                        >
                          <X size={13} color="#FFFFFF" />
                        </Pressable>
                      </View>
                    ))}
                  </ScrollView>
                </View>
              )}
            </ScrollView>

            {/* Sticky Bottom Toolbar Sitting Directly Above Keyboard */}
            <View
              style={[
                styles.composerToolbar,
                { borderTopColor: colors.border, backgroundColor: colors.card },
              ]}
            >
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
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
                  <Text
                    style={{
                      fontSize: 12.5,
                      fontWeight: "700",
                      color: postAnon ? colors.warm : colors.inkMuted,
                    }}
                  >
                    {postAnon ? "✓ Ẩn danh" : "Công khai"}
                  </Text>
                </BouncyPressable>
              </View>

              <BouncyPressable
                disabled={posting || !postContent.trim()}
                onPress={() => void handleCreatePost()}
                style={{
                  paddingHorizontal: 16,
                  height: 40,
                  borderRadius: 20,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor:
                    posting || !postContent.trim() ? colors.surfaceAlt : colors.primary,
                }}
              >
                {posting ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text
                    style={{
                      color: !postContent.trim() ? colors.inkMuted : "#FFFFFF",
                      fontWeight: "800",
                      fontSize: 13.5,
                    }}
                  >
                    Đăng bài ngay
                  </Text>
                )}
              </BouncyPressable>
            </View>
          </KeyboardAvoidingView>
        </SafeAreaView>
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
  scroll: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 136 },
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
  authorTapRow: { flexDirection: "row", alignItems: "center", gap: 9, flex: 1, minWidth: 0 },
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
  reactionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  rxIconBtn: {
    position: "relative",
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  rxBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    paddingHorizontal: 4,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  rxBadgeText: {
    color: "#FFFFFF",
    fontSize: 9.5,
    fontWeight: "900",
  },
  redditFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    paddingTop: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  redditMetaActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  actionPillCompact: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 10,
    height: 36,
    borderRadius: 18,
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
  fullDirBtn: { minHeight: 48, paddingVertical: 12, paddingHorizontal: 14, borderRadius: 16, alignItems: "center", justifyContent: "center", marginTop: 4 },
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
  composerHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  composerToolbar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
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
