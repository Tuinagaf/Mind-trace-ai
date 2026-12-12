import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import { useRouter } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import YoutubePlayer from "react-native-youtube-iframe";
import {
  Bookmark,
  BookOpen,
  Brain,
  CheckCircle2,
  ClipboardList,
  Crown,
  Heart,
  Image as ImageIcon,
  MessageCircle,
  MessageSquare,
  PhoneCall,
  Play,
  Plus,
  Search,
  Sparkles,
  Sun,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import {
  BouncyPressable,
  FadeSlideView,
  FormattedArticleText,
} from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

function extractYoutubeId(url?: string | null): string | null {
  if (!url) return null;
  const m = url.match(/(?:v=|\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  return m ? m[1] : null;
}

const TOPICS = [
  { code: "", label: "Tất cả" },
  { code: "knowledge", label: "#Kiến thức" },
  { code: "sharing", label: "#Chia sẻ" },
  { code: "stress", label: "#Căng thẳng" },
  { code: "sleep", label: "#Giấc ngủ" },
  { code: "encourage", label: "#Động lực" },
];

export default function ExploreScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();

  const [tab, setTab] = useState<"wellness" | "community" | "tools">("wellness");
  const [refreshing, setRefreshing] = useState(false);

  // Wellness state
  const [plan, setPlan] = useState<any>(null);
  const [library, setLibrary] = useState<any[]>([]);
  const [activeExercise, setActiveExercise] = useState<any | null>(null);
  const [completing, setCompleting] = useState(false);
  const [encouragement, setEncouragement] = useState<string | null>(null);

  // Community state
  const [posts, setPosts] = useState<any[]>([]);
  const [topic, setTopic] = useState("");
  const [search, setSearch] = useState("");
  const [composerOpen, setComposerOpen] = useState(false);
  const [postTitle, setPostTitle] = useState("");
  const [postContent, setPostContent] = useState("");
  const [postTopic, setPostTopic] = useState("sharing");
  const [postAnon, setPostAnon] = useState(true);
  const [postImages, setPostImages] = useState<string[]>([]);
  const [posting, setPosting] = useState(false);

  const loadWellness = useCallback(async () => {
    const [p, lib] = await Promise.allSettled([
      api.get<any>("/wellness/plan"),
      api.get<any>("/wellness/library"),
    ]);
    if (p.status === "fulfilled") setPlan(p.value);
    if (lib.status === "fulfilled") {
      const items = Array.isArray(lib.value) ? lib.value : lib.value?.items || [];
      setLibrary(items);
    }
  }, []);

  const loadCommunity = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ sort: "new", limit: "20", offset: "0" });
      if (topic) qs.set("topic", topic);
      if (search.trim()) qs.set("search", search.trim());
      const rows = await api.get<any[]>(`/community/posts?${qs.toString()}`);
      setPosts(Array.isArray(rows) ? rows : []);
    } catch {
      setPosts([]);
    }
  }, [topic, search]);

  useEffect(() => {
    void loadWellness();
  }, [loadWellness]);

  useEffect(() => {
    if (tab === "community") {
      void loadCommunity();
    }
  }, [tab, loadCommunity]);

  const onRefresh = async () => {
    setRefreshing(true);
    try {
      if (tab === "wellness") await loadWellness();
      if (tab === "community") await loadCommunity();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCompleteExercise = async (ex: any) => {
    setCompleting(true);
    try {
      const resp = await api.post<any>(`/wellness/daily/activities/${ex.id}/feedback`, {
        outcome: "completed",
        fit_rating: "helpful",
      });
      const msg =
        resp?.encouragement_vi ||
        "Tuyệt vời! Bạn vừa dành thời gian chăm sóc tâm trí thật dịu dàng.";
      setEncouragement(msg);
      showToast({ title: "Hoàn thành bài tập!", body: msg, variant: "success" });
      await loadWellness();
    } catch {
      setEncouragement("Tuyệt vời! Bạn vừa hoàn thành xong bài thực hành hôm nay.");
      showToast({
        title: "Hoàn thành bài tập!",
        body: "Bạn làm rất tốt, hãy tiếp tục duy trì nhịp độ nhẹ nhàng nhé.",
        variant: "success",
      });
    } finally {
      setCompleting(false);
    }
  };

  const handlePickImages = async () => {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) return;
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsMultipleSelection: true,
      selectionLimit: 4,
      quality: 0.75,
    });
    if (!res.canceled) {
      setPostImages((prev) => [...prev, ...res.assets.map((a) => a.uri)].slice(0, 6));
    }
  };

  const handleCreatePost = async () => {
    if (!postTitle.trim() || !postContent.trim()) {
      showToast({ title: "Thiếu thông tin", body: "Vui lòng nhập tiêu đề và nội dung.", variant: "warning" });
      return;
    }
    setPosting(true);
    try {
      const created = await api.post<any>("/community/posts", {
        title: postTitle.trim(),
        content: postContent.trim(),
        topic_code: postTopic,
        is_anonymous: postTopic === "knowledge" ? false : postAnon,
      });
      if (created?.id && postImages.length > 0) {
        for (const uri of postImages) {
          const fd = new FormData();
          fd.append("file", { uri, name: `photo_${Date.now()}.jpg`, type: "image/jpeg" } as any);
          await api.post(`/community/posts/${created.id}/image`, fd).catch(() => {});
        }
      }
      setPostTitle("");
      setPostContent("");
      setPostImages([]);
      setComposerOpen(false);
      showToast({
        title: "Đã đăng bài viết!",
        body:
          postTopic === "knowledge"
            ? "Bài #Kiến thức đã được gửi tới Quản trị viên duyệt."
            : "Bài chia sẻ của bạn đã xuất hiện trên Cộng đồng.",
        variant: "success",
      });
      await loadCommunity();
    } catch (err: any) {
      showToast({ title: "Không đăng được bài", body: err?.message || "Thử lại sau.", variant: "warning" });
    } finally {
      setPosting(false);
    }
  };

  const handleReaction = async (postId: string) => {
    try {
      await api.post(`/community/posts/${postId}/reactions`, { kind: "empathy" });
      await loadCommunity();
    } catch {
      // ignore
    }
  };

  const handleSavePost = async (postId: string) => {
    try {
      await api.post(`/community/posts/${postId}/save`, {});
      showToast({ title: "Đã lưu bài viết", body: "Bạn có thể xem lại bất cứ lúc nào.", variant: "success" });
    } catch {
      // ignore
    }
  };

  const SECONDARY_BENTO = [
    { title: "Sàng lọc tâm lý", sub: "PHQ-4, PHQ-9, GAD-7, DASS-21 đầy đủ", icon: ClipboardList, bg: colors.primarySoft, tint: colors.primary, route: "/features/screening" },
    { title: "Phân tích cảm xúc AI", sub: "Hỏi sâu bám sát chủ đề & lên lộ trình", icon: Brain, bg: colors.warmSoft, tint: colors.warm, route: "/features/ai-analysis" },
    { title: "Nhật ký riêng tư", sub: "Ghi chép mã hóa an toàn tuyệt đối", icon: BookOpen, bg: colors.sunSoft, tint: colors.sun, route: "/features/journal" },
    { title: "Bạn bè & Nhắn tin 1-1", sub: "Kết bạn, gửi ảnh & chia sẻ bài tập", icon: MessageCircle, bg: colors.coolSoft, tint: colors.cool, route: "/features/messages" },
    { title: "Tarot chiêm nghiệm", sub: "3 lượt rút miễn phí mỗi ngày", icon: Sparkles, bg: colors.warmSoft, tint: colors.warm, route: "/features/tarot" },
    { title: "Thần số học", sub: "Chỉ số đường đời & câu hỏi suy ngẫm", icon: Sun, bg: colors.sunSoft, tint: colors.sun, route: "/features/numerology" },
    { title: "Hỗ trợ khẩn cấp 24/7", sub: "Hotline 1900 599 930 & cơ sở tâm lý", icon: PhoneCall, bg: colors.dangerSoft, tint: colors.danger, route: "/features/support" },
    { title: "Gói Thành viên VIP", sub: "Trải nghiệm VIP Demo không giới hạn", icon: Crown, bg: colors.primarySoft, tint: colors.primary, route: "/features/vip" },
  ];

  const dailyActivities: any[] = plan?.today?.activities || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      {/* Header + 3-Segment Switcher */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.ink }]}>Khám phá</Text>
        <View
          style={[
            styles.segment,
            { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
          ]}
        >
          {(
            [
              { key: "wellness", label: "Lộ trình" },
              { key: "community", label: "Cộng đồng" },
              { key: "tools", label: "Tiện ích (8)" },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={[styles.segBtn, active && { backgroundColor: colors.card }]}
              >
                <Text
                  style={[
                    styles.segText,
                    { color: active ? colors.primary : colors.inkMuted },
                  ]}
                >
                  {item.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void onRefresh()} tintColor={colors.primary} />
        }
      >
        {tab === "wellness" && (
          <FadeSlideView style={{ gap: 16 }}>
            {dailyActivities.length > 0 && (
              <View style={{ gap: 10 }}>
                <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                  Bài tập trong lộ trình hôm nay ({dailyActivities.length})
                </Text>
                {dailyActivities.map((act) => (
                  <BouncyPressable
                    key={act.id}
                    onPress={() => {
                      setEncouragement(null);
                      setActiveExercise(act);
                    }}
                    style={[
                      styles.exCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={[styles.playBadge, { backgroundColor: colors.primarySoft }]}>
                      <Play size={16} color={colors.primary} fill={colors.primary} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.exTitle, { color: colors.ink }]}>{act.title}</Text>
                      <Text style={[styles.exSub, { color: colors.inkMuted }]} numberOfLines={2}>
                        {act.short_description}
                      </Text>
                      <Text style={[styles.exMeta, { color: colors.primary }]}>
                        {act.duration_minutes} phút • {act.status === "completed" ? "Đã hoàn thành ✓" : "Bấm để thực hành"}
                      </Text>
                    </View>
                  </BouncyPressable>
                ))}
              </View>
            )}

            <View style={{ gap: 10 }}>
              <Text style={[styles.sectionTitle, { color: colors.ink }]}>
                Thư viện bài tập & Video YouTube ({library.length})
              </Text>
              {library.map((ex) => (
                <BouncyPressable
                  key={ex.id}
                  onPress={() => {
                    setEncouragement(null);
                    setActiveExercise(ex);
                  }}
                  style={[
                    styles.exCard,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={[styles.playBadge, { backgroundColor: colors.warmSoft }]}>
                    <Play size={16} color={colors.warm} fill={colors.warm} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.exTitle, { color: colors.ink }]}>{ex.title}</Text>
                    <Text style={[styles.exSub, { color: colors.inkMuted }]} numberOfLines={2}>
                      {ex.short_description}
                    </Text>
                    <Text style={[styles.exMeta, { color: colors.inkMuted }]}>
                      {ex.duration_minutes} phút • {ex.video_url ? "Có video hướng dẫn" : "Hướng dẫn từng bước"}
                    </Text>
                  </View>
                </BouncyPressable>
              ))}
            </View>
          </FadeSlideView>
        )}

        {tab === "community" && (
          <FadeSlideView style={{ gap: 14 }}>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <View
                style={[
                  styles.searchBox,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                <Search size={16} color={colors.inkMuted} />
                <TextInput
                  value={search}
                  onChangeText={setSearch}
                  placeholder="Tìm kiếm bài chia sẻ..."
                  placeholderTextColor={colors.inkMuted}
                  style={{ flex: 1, fontSize: 13.5, color: colors.ink }}
                />
              </View>
              <BouncyPressable
                onPress={() => setComposerOpen(true)}
                style={[styles.postBtn, { backgroundColor: colors.primary }]}
              >
                <Plus size={18} color={colors.primaryForeground} />
                <Text style={{ color: colors.primaryForeground, fontWeight: "800", fontSize: 13 }}>
                  Đăng
                </Text>
              </BouncyPressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {TOPICS.map((t) => {
                const active = topic === t.code;
                return (
                  <Pressable
                    key={t.code}
                    onPress={() => setTopic(t.code)}
                    style={[
                      styles.topicChip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                        borderColor: active ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12,
                        fontWeight: "700",
                        color: active ? colors.primaryForeground : colors.inkMuted,
                      }}
                    >
                      {t.label}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {posts.map((p) => (
              <Pressable
                key={p.id}
                onPress={() =>
                  router.push({ pathname: "/features/community-post", params: { id: p.id } } as any)
                }
                style={[styles.postCard, { backgroundColor: colors.card, borderColor: colors.border }]}
              >
                <View style={styles.postMeta}>
                  <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                    {p.is_anonymous ? p.anonymous_label || "Thành viên ẩn danh" : p.author_name || "Thành viên"}
                  </Text>
                  {p.topic_code && (
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.warm }}>
                      #{p.topic_code}
                    </Text>
                  )}
                </View>
                <Text style={[styles.postTitle, { color: colors.ink }]}>{p.title}</Text>
                <Text style={{ fontSize: 13, color: colors.inkMuted, lineHeight: 19 }} numberOfLines={3}>
                  {String(p.content || "").replace(/[#*>]/g, "")}
                </Text>
                <View style={[styles.postActions, { borderTopColor: colors.border }]}>
                  <Pressable onPress={() => void handleReaction(p.id)} style={styles.actionPill}>
                    <Heart size={15} color={colors.warm} />
                    <Text style={{ fontSize: 12, fontWeight: "700", color: colors.inkMuted }}>
                      {p.likes_count || 0} Đồng cảm
                    </Text>
                  </Pressable>
                  <View style={styles.actionPill}>
                    <MessageSquare size={15} color={colors.cool} />
                    <Text style={{ fontSize: 12, fontWeight: "700", color: colors.inkMuted }}>
                      {p.comments_count || 0} Bình luận
                    </Text>
                  </View>
                  <Pressable onPress={() => void handleSavePost(p.id)} style={styles.actionPill}>
                    <Bookmark size={15} color={colors.primary} />
                  </Pressable>
                </View>
              </Pressable>
            ))}
          </FadeSlideView>
        )}

        {tab === "tools" && (
          <FadeSlideView style={{ gap: 12 }}>
            <Text style={[styles.sectionTitle, { color: colors.ink }]}>
              Tất cả chức năng & tiện ích phụ
            </Text>
            <View style={styles.bentoGrid}>
              {SECONDARY_BENTO.map((item) => {
                const Icon = item.icon;
                return (
                  <BouncyPressable
                    key={item.title}
                    onPress={() => router.push(item.route as any)}
                    style={[
                      styles.bentoCard,
                      { backgroundColor: colors.card, borderColor: colors.border },
                    ]}
                  >
                    <View style={[styles.bentoIcon, { backgroundColor: item.bg }]}>
                      <Icon size={22} color={item.tint} />
                    </View>
                    <Text style={[styles.bentoTitle, { color: colors.ink }]}>{item.title}</Text>
                    <Text style={[styles.bentoSub, { color: colors.inkMuted }]} numberOfLines={2}>
                      {item.sub}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </View>
          </FadeSlideView>
        )}
      </ScrollView>

      {/* Exercise Practice + YouTube Player Modal */}
      <Modal
        visible={Boolean(activeExercise)}
        transparent
        animationType="slide"
        onRequestClose={() => setActiveExercise(null)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalTop}>
              <Text style={[styles.modalTitle, { color: colors.ink, flex: 1 }]} numberOfLines={2}>
                {activeExercise?.title}
              </Text>
              <Pressable onPress={() => setActiveExercise(null)} hitSlop={10}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 460 }} contentContainerStyle={{ gap: 12 }}>
              {extractYoutubeId(activeExercise?.video_url) && (
                <View style={{ borderRadius: 16, overflow: "hidden" }}>
                  <YoutubePlayer
                    height={200}
                    play={false}
                    videoId={extractYoutubeId(activeExercise?.video_url) || ""}
                  />
                </View>
              )}

              <Text style={{ fontSize: 13.5, color: colors.inkMuted, lineHeight: 20 }}>
                {activeExercise?.short_description}
              </Text>

              {Array.isArray(activeExercise?.guide_steps) && activeExercise.guide_steps.length > 0 && (
                <View style={{ gap: 6 }}>
                  <Text style={{ fontSize: 13, fontWeight: "800", color: colors.ink }}>
                    Các bước thực hành:
                  </Text>
                  {activeExercise.guide_steps.map((s: string, i: number) => (
                    <Text key={i} style={{ fontSize: 13.5, color: colors.ink, lineHeight: 20 }}>
                      {i + 1}. {s}
                    </Text>
                  ))}
                </View>
              )}

              {encouragement && (
                <View style={[styles.encBox, { backgroundColor: colors.primarySoft }]}>
                  <CheckCircle2 size={18} color={colors.primary} />
                  <Text style={{ flex: 1, fontSize: 13, fontWeight: "700", color: colors.primary }}>
                    {encouragement}
                  </Text>
                </View>
              )}
            </ScrollView>

            <BouncyPressable
              onPress={() => activeExercise && void handleCompleteExercise(activeExercise)}
              disabled={completing}
              style={[styles.completeBtn, { backgroundColor: colors.primary }]}
            >
              {completing ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <Text style={{ color: colors.primaryForeground, fontWeight: "800", fontSize: 14.5 }}>
                  Hoàn thành bài tập ✓
                </Text>
              )}
            </BouncyPressable>
          </View>
        </View>
      </Modal>

      {/* Create Community Post Modal */}
      <Modal
        visible={composerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setComposerOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalTop}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Chia sẻ bài viết mới</Text>
              <Pressable onPress={() => setComposerOpen(false)}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {TOPICS.filter((t) => t.code !== "").map((t) => (
                <Pressable
                  key={t.code}
                  onPress={() => setPostTopic(t.code)}
                  style={[
                    styles.topicChip,
                    {
                      backgroundColor: postTopic === t.code ? colors.primary : colors.surfaceAlt,
                      borderColor: postTopic === t.code ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: "700",
                      color: postTopic === t.code ? colors.primaryForeground : colors.inkMuted,
                    }}
                  >
                    {t.label}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <TextInput
              value={postTitle}
              onChangeText={setPostTitle}
              placeholder="Tiêu đề bài viết..."
              placeholderTextColor={colors.inkMuted}
              style={[
                styles.modalInput,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.ink },
              ]}
            />
            <TextInput
              value={postContent}
              onChangeText={setPostContent}
              multiline
              placeholder="Nội dung chia sẻ (hỗ trợ ## Tiêu đề, - gạch đầu dòng, Enter 2 lần để cách đoạn)..."
              placeholderTextColor={colors.inkMuted}
              style={[
                styles.modalTextarea,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.ink },
              ]}
            />

            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Pressable onPress={() => void handlePickImages()} style={styles.actionPill}>
                <ImageIcon size={17} color={colors.primary} />
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.primary }}>
                  Chọn ảnh ({postImages.length}/6)
                </Text>
              </Pressable>
              <Pressable onPress={() => setPostAnon((v) => !v)}>
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.inkMuted }}>
                  {postAnon ? "✓ Đăng ẩn danh" : "Hiển thị tên thật"}
                </Text>
              </Pressable>
            </View>

            <BouncyPressable
              onPress={() => void handleCreatePost()}
              disabled={posting}
              style={[styles.completeBtn, { backgroundColor: colors.primary }]}
            >
              {posting ? (
                <ActivityIndicator color={colors.primaryForeground} />
              ) : (
                <Text style={{ color: colors.primaryForeground, fontWeight: "800", fontSize: 14.5 }}>
                  Đăng bài ngay
                </Text>
              )}
            </BouncyPressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 10, gap: 12 },
  title: { fontSize: 25, fontWeight: "900", letterSpacing: -0.4 },
  segment: { flexDirection: "row", padding: 4, borderRadius: 999, borderWidth: 1 },
  segBtn: { flex: 1, paddingVertical: 9, borderRadius: 999, alignItems: "center" },
  segText: { fontSize: 13, fontWeight: "800" },
  scroll: { paddingHorizontal: 18, paddingBottom: 112 },
  sectionTitle: { fontSize: 15.5, fontWeight: "800" },
  exCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 14,
    borderRadius: 22,
    borderWidth: 1,
  },
  playBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  exTitle: { fontSize: 14.5, fontWeight: "800" },
  exSub: { fontSize: 12.5, marginTop: 2, lineHeight: 17 },
  exMeta: { fontSize: 11.5, fontWeight: "700", marginTop: 4 },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 999,
    borderWidth: 1,
  },
  postBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 14,
    height: 44,
    borderRadius: 999,
  },
  topicChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
  },
  postCard: { borderRadius: 22, padding: 16, borderWidth: 1, gap: 8 },
  postMeta: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  postTitle: { fontSize: 15.5, fontWeight: "800", lineHeight: 21 },
  postActions: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 10,
    borderTopWidth: 1,
  },
  actionPill: { flexDirection: "row", alignItems: "center", gap: 5 },
  bentoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 12,
  },
  bentoCard: {
    width: "48%",
    padding: 16,
    borderRadius: 22,
    borderWidth: 1,
    gap: 8,
  },
  bentoIcon: {
    width: 44,
    height: 44,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  bentoTitle: { fontSize: 14, fontWeight: "800" },
  bentoSub: { fontSize: 12, lineHeight: 17 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.52)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    borderWidth: 1,
    gap: 14,
  },
  modalTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  encBox: { flexDirection: "row", alignItems: "center", gap: 8, padding: 12, borderRadius: 14 },
  completeBtn: {
    height: 50,
    borderRadius: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  modalInput: { height: 46, borderRadius: 14, borderWidth: 1, paddingHorizontal: 14, fontSize: 14 },
  modalTextarea: {
    minHeight: 100,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    fontSize: 14,
    textAlignVertical: "top",
  },
});
