import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowRight,
  Bell,
  Bookmark,
  BookOpen,
  Brain,
  Check,
  Clock,
  Compass,
  History,
  Play,
  Plus,
  Send,
  ShieldCheck,
  Sparkles,
  Trash2,
  Users,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";
import { useToast } from "@/components/ToastContext";

interface ChatSessionItem {
  id: string;
  title: string;
  mode: string;
  status: string;
  started_at?: string;
}

interface ChatMsg {
  id: string;
  sender_type: "user" | "assistant" | string;
  content: string;
  suggested_exercises?: Array<{
    id: string;
    title: string;
    duration_minutes?: number;
    short_description?: string;
    category?: string;
  }>;
  suggested_actions?: Array<{
    id: string;
    action_type: string;
    title: string;
    subtitle: string;
    cta_label: string;
    web_route: string;
    mobile_route?: string;
  }>;
  suggested_references?: Array<{
    id: string;
    ref_type: string;
    title: string;
    excerpt?: string;
    badge: string;
    web_route: string;
    mobile_route?: string;
  }>;
  roadmap_updated?: boolean;
  created_at?: string;
}

function formatReadableMessage(raw: string): string {
  const trimmed = (raw || "").trim();
  if (!trimmed.startsWith("{") && !trimmed.startsWith("[")) return raw;
  try {
    const parsed = JSON.parse(trimmed);
    if (typeof parsed === "object" && parsed !== null) {
      return (
        parsed.reply ||
        parsed.message ||
        parsed.question_text ||
        parsed.question ||
        parsed.label_vi ||
        parsed.summary ||
        "Nội dung phiên sàng lọc có cấu trúc."
      );
    }
  } catch {
    // Plain text
  }
  return raw;
}

export default function CompanionScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"chat" | "memory">("chat");
  const [chatMode, setChatMode] = useState<"counsel" | "vent">("counsel");
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSessionItem | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  const [aiConsentGranted, setAiConsentGranted] = useState<boolean>(true);
  const [enablingConsent, setEnablingConsent] = useState(false);

  const [memories, setMemories] = useState<Array<{ id: string; content: string }>>([]);
  const [newMemory, setNewMemory] = useState("");
  const [addedExerciseIds, setAddedExerciseIds] = useState<Record<string, boolean>>({});
  const [addingExerciseId, setAddingExerciseId] = useState<string | null>(null);
  const [proactiveGreeting, setProactiveGreeting] = useState<{
    enabled: boolean;
    greeting_vi: string;
    suggested_prompts: string[];
  } | null>(null);
  const [togglingProactive, setTogglingProactive] = useState(false);

  useEffect(() => {
    const hour = new Date().getHours();
    void api
      .get<any>(`/ai/proactive-greeting?local_hour=${hour}`)
      .then((res) => {
        if (res && res.greeting_vi) {
          setProactiveGreeting({
            enabled: Boolean(res.enabled),
            greeting_vi: res.greeting_vi,
            suggested_prompts: Array.isArray(res.suggested_prompts) ? res.suggested_prompts : [],
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleToggleProactive = async () => {
    if (!proactiveGreeting) return;
    const nextVal = !proactiveGreeting.enabled;
    setTogglingProactive(true);
    try {
      await api.put("/me/consents/ai_proactive_checkin", { granted: nextVal });
      setProactiveGreeting((prev) => (prev ? { ...prev, enabled: nextVal } : prev));
      showToast({
        title: nextVal ? "Đã bật AI chủ động hỏi thăm" : "Đã tắt AI chủ động hỏi thăm",
        variant: "success",
      });
    } catch {
      // ignore
    } finally {
      setTogglingProactive(false);
    }
  };

  const listRef = useRef<FlatList<ChatMsg>>(null);

  useEffect(() => {
    const showEv = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEv = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subShow = Keyboard.addListener(showEv, () => {
      setKeyboardVisible(true);
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 80);
    });
    const subHide = Keyboard.addListener(hideEv, () => setKeyboardVisible(false));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const checkAiConsent = useCallback(async () => {
    try {
      const c = await api.get<any>("/me/consents");
      const accepted = Boolean(c?.ai_sharing?.accepted ?? true);
      setAiConsentGranted(accepted);
    } catch {
      // ignore
    }
  }, []);

  const enableAiConsentNow = async () => {
    setEnablingConsent(true);
    try {
      await api.put("/me/consents", { ai_sharing: { accepted: true } });
      await api.put("/me/consents/ai_deep_questions", { granted: true }).catch(() => {});
      setAiConsentGranted(true);
      showToast({
        title: "Đã bật quyền chia sẻ AI!",
        body: "Bạn có thể tâm sự cùng Trợ lý AI ngay bây giờ.",
        variant: "success",
      });
    } catch (e: any) {
      showToast({
        title: "Không thể bật quyền AI",
        body: e?.message || "Thử lại sau.",
        variant: "warning",
      });
    } finally {
      setEnablingConsent(false);
    }
  };

  const loadSessionDetail = useCallback(async (sid: string) => {
    const detail = await api.get<any>(`/chat/sessions/${sid}`);
    const sessObj = detail?.session || {
      id: detail?.id || sid,
      title: detail?.title || "Phiên tâm sự",
      mode: detail?.mode || "counsel",
      status: detail?.status || "open",
    };
    setActiveSession(sessObj);
    setChatMode(sessObj.mode === "vent" ? "vent" : "counsel");
    setMessages(Array.isArray(detail?.messages) ? detail.messages : []);
  }, []);

  const initSessions = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<any>("/chat/sessions?limit=30&offset=0");
      const rawItems: ChatSessionItem[] = Array.isArray(list) ? list : list?.items || [];
      // Strictly keep ONLY counsel & vent chat sessions (never mix screening/deep_questions JSON rows!)
      const counselItems = rawItems.filter((s) => {
        const m = s.mode || "counsel";
        return m === "counsel" || m === "vent";
      });
      setSessions(counselItems);
      const openSession = counselItems.find((s) => s.status === "open") || counselItems[0];
      if (openSession) {
        await loadSessionDetail(openSession.id);
      } else {
        const created = await api.post<ChatSessionItem>("/chat/sessions", { mode: "counsel" });
        setSessions([created]);
        setActiveSession(created);
        setChatMode("counsel");
        setMessages([]);
      }
    } catch {
      // ignore
    } finally {
      setLoading(false);
    }
  }, [loadSessionDetail]);

  const loadMemories = useCallback(async () => {
    try {
      const rows = await api.get<any>("/chat/memory");
      setMemories(Array.isArray(rows) ? rows : rows?.items || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void checkAiConsent();
    void initSessions();
    void loadMemories();
  }, [checkAiConsent, initSessions, loadMemories]);

  const handleNewSession = async (targetMode?: "counsel" | "vent") => {
    const modeToUse = targetMode ?? chatMode;
    try {
      const created = await api.post<ChatSessionItem>("/chat/sessions", { mode: modeToUse });
      setChatMode(modeToUse);
      setSessions((prev) => [created, ...prev]);
      setActiveSession(created);
      setMessages([]);
      setDrawerOpen(false);
    } catch (err: any) {
      showToast({
        title: "Lỗi tạo phiên",
        body: err?.message || "Thử lại sau.",
        variant: "warning",
      });
    }
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;

    let sid = activeSession?.id;
    if (!sid || activeSession?.status === "closed") {
      const created = await api.post<ChatSessionItem>("/chat/sessions", { mode: chatMode });
      setActiveSession(created);
      setSessions((prev) => [created, ...prev]);
      sid = created.id;
    }

    setInput("");
    setSending(true);
    const optimistic: ChatMsg = {
      id: `tmp-${Date.now()}`,
      sender_type: "user",
      content: text,
    };
    setMessages((prev) => [...prev, optimistic]);
    setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 60);

    try {
      const resp = await api.post<any>(`/chat/sessions/${sid}/messages`, { content: text });
      const userMsg = resp?.user_message || optimistic;
      const aiMsg = resp?.assistant_message || resp?.companion_message;
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimistic.id),
        userMsg,
        ...(aiMsg ? [aiMsg] : []),
      ]);
      if (aiMsg?.content?.includes("ai_sharing")) {
        setAiConsentGranted(false);
      }
      void queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard", "stress-summary"] });
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      showToast({
        title: "Không gửi được tin nhắn",
        body: err?.message || "Kiểm tra quyền chia sẻ AI trong Cài đặt.",
        variant: "warning",
      });
    } finally {
      setSending(false);
    }
  };

  const handleAddSuggestedExercise = async (ex: { id: string; title: string }) => {
    if (!ex?.id || addingExerciseId === ex.id || addedExerciseIds[ex.id]) return;
    setAddingExerciseId(ex.id);
    try {
      await api.post("/wellness/daily/activities/add", { activity_id: ex.id });
      setAddedExerciseIds((prev) => ({ ...prev, [ex.id]: true }));
      void queryClient.invalidateQueries({ queryKey: ["mobile", "wellness"] });
      showToast({
        title: "Đã thêm vào Lộ trình hôm nay!",
        body: ex.title,
        variant: "success",
      });
    } catch (err: any) {
      showToast({
        title: "Không thêm được bài tập",
        body: err?.message || "Thử lại sau nhé.",
        variant: "warning",
      });
    } finally {
      setAddingExerciseId(null);
    }
  };

  const handleAddMemory = async () => {
    if (!newMemory.trim()) return;
    try {
      await api.post("/chat/memory", { content: newMemory.trim() });
      setNewMemory("");
      await loadMemories();
      showToast({
        title: "Đã lưu vào bộ nhớ AI",
        body: "AI sẽ hiểu bối cảnh của bạn tốt hơn.",
        variant: "success",
      });
    } catch (err: any) {
      showToast({
        title: "Không thể lưu",
        body: err?.message || "Thử lại sau.",
        variant: "warning",
      });
    }
  };

  const handleDeleteMemory = async (id: string) => {
    try {
      await api.del(`/chat/memory/${id}`);
      setMemories((prev) => prev.filter((m) => m.id !== id));
    } catch {
      // ignore
    }
  };

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      {/* Top Bar */}
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 10, flex: 1 }}>
          <View style={[styles.aiDot, { backgroundColor: colors.primarySoft }]}>
            <Sparkles size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.headerTitle, { color: colors.ink }]} numberOfLines={1}>
              Trợ lý AI Tâm sự
            </Text>
            <Text style={[styles.headerSub, { color: colors.inkMuted }]} numberOfLines={1}>
              {activeSession?.title || "Lắng nghe không phán xét • Mã hóa riêng tư"}
            </Text>
          </View>
        </View>

        <View style={{ flexDirection: "row", gap: 6 }}>
          <BouncyPressable
            onPress={() => router.push("/features/ai-analysis")}
            style={[styles.iconBtn, { backgroundColor: colors.warmSoft, borderColor: colors.warm }]}
          >
            <Brain size={17} color={colors.warm} />
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setTab(tab === "chat" ? "memory" : "chat")}
            style={[
              styles.iconBtn,
              {
                backgroundColor: tab === "memory" ? colors.primarySoft : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Bookmark size={17} color={tab === "memory" ? colors.primary : colors.ink} />
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setDrawerOpen(true)}
            style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <History size={17} color={colors.ink} />
          </BouncyPressable>
        </View>
      </View>

      {/* Dual Mode Switcher: Counsel vs Vent */}
      {tab === "chat" && (
        <View
          style={{
            flexDirection: "row",
            gap: 8,
            paddingHorizontal: 14,
            paddingVertical: 8,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: colors.surface,
          }}
        >
          <BouncyPressable
            onPress={() => {
              if (chatMode !== "counsel") void handleNewSession("counsel");
            }}
            style={{
              flex: 1,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 12,
              alignItems: "center",
              backgroundColor: chatMode === "counsel" ? colors.primary : colors.card,
              borderWidth: 1,
              borderColor: chatMode === "counsel" ? colors.primary : colors.border,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "800",
                color: chatMode === "counsel" ? "#FFFFFF" : colors.ink,
              }}
              numberOfLines={1}
            >
              Đồng hành & Gợi mở
            </Text>
          </BouncyPressable>
          <BouncyPressable
            onPress={() => {
              if (chatMode !== "vent") void handleNewSession("vent");
            }}
            style={{
              flex: 1,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 12,
              alignItems: "center",
              backgroundColor: chatMode === "vent" ? colors.primary : colors.card,
              borderWidth: 1,
              borderColor: chatMode === "vent" ? colors.primary : colors.border,
            }}
          >
            <Text
              style={{
                fontSize: 12,
                fontWeight: "800",
                color: chatMode === "vent" ? "#FFFFFF" : colors.ink,
              }}
              numberOfLines={1}
            >
              Xả cảm xúc (Chỉ lắng nghe)
            </Text>
          </BouncyPressable>
        </View>
      )}

      {/* One-tap AI consent banner when disabled */}
      {!aiConsentGranted && (
        <View
          style={[
            styles.consentBanner,
            { backgroundColor: colors.warmSoft, borderColor: colors.warm },
          ]}
        >
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 13, fontWeight: "800", color: colors.ink }}>
              Quyền chia sẻ AI đang tắt
            </Text>
            <Text style={{ fontSize: 12, color: colors.inkMuted, marginTop: 2 }}>
              Bật để Trợ lý AI có thể lắng nghe và phản hồi cảm xúc của bạn.
            </Text>
          </View>
          <BouncyPressable
            disabled={enablingConsent}
            onPress={() => void enableAiConsentNow()}
            style={[styles.enableBtn, { backgroundColor: colors.primary }]}
          >
            {enablingConsent ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <ShieldCheck size={14} color="#FFFFFF" />
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 12 }}>Bật ngay</Text>
              </>
            )}
          </BouncyPressable>
        </View>
      )}

      {tab === "memory" ? (
        <ScrollView contentContainerStyle={styles.memoryScroll}>
          <Text style={[styles.memTitle, { color: colors.ink }]}>Bộ nhớ AI do bạn kiểm soát</Text>
          <Text style={[styles.memSub, { color: colors.inkMuted }]}>
            Thêm điều bạn muốn AI ghi nhớ khi trò chuyện. Mọi mục đều mã hóa và có thể xóa bất cứ lúc nào.
          </Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={newMemory}
              onChangeText={setNewMemory}
              placeholder="VD: Mình đang ôn thi tốt nghiệp, thích bài tập thở ngắn..."
              placeholderTextColor={colors.inkMuted}
              style={[
                styles.memInput,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.ink },
              ]}
            />
            <BouncyPressable
              onPress={() => void handleAddMemory()}
              style={[styles.addMemBtn, { backgroundColor: colors.primary }]}
            >
              <Plus size={18} color={colors.primaryForeground} />
            </BouncyPressable>
          </View>

          {memories.map((m) => (
            <View
              key={m.id}
              style={[styles.memCard, { backgroundColor: colors.card, borderColor: colors.border }]}
            >
              <Text style={{ flex: 1, fontSize: 13.5, color: colors.ink, lineHeight: 20 }}>
                {m.content}
              </Text>
              <Pressable onPress={() => void handleDeleteMemory(m.id)} hitSlop={10}>
                <Trash2 size={16} color={colors.danger} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      ) : (
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
          keyboardVerticalOffset={Platform.OS === "ios" ? 0 : 0}
        >
          {loading ? (
            <View style={styles.center}>
              <ActivityIndicator color={colors.primary} />
            </View>
          ) : (
            <FlatList
              ref={listRef}
              data={messages}
              keyExtractor={(item) => item.id}
              keyboardDismissMode="interactive"
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.msgList}
              onContentSizeChange={() => listRef.current?.scrollToEnd({ animated: false })}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <View style={[styles.emptyOrb, { backgroundColor: colors.primarySoft }]}>
                    <Sparkles size={30} color={colors.primary} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                    Sẵn sàng lắng nghe bạn
                  </Text>
                  <Text style={[styles.emptySub, { color: colors.inkMuted }]}>
                    {proactiveGreeting?.greeting_vi ||
                      "Hãy chia sẻ bất kỳ điều gì đang làm bạn bận tâm. Nhấn đúp hoặc nhấn giữ nút AI ở thanh dưới để mở nhanh AI Phân tích cảm xúc sâu!"}
                  </Text>
                  <View style={styles.quickPrompts}>
                    {(proactiveGreeting?.suggested_prompts?.length
                      ? proactiveGreeting.suggested_prompts
                      : [
                          "Hôm nay mình thấy khá áp lực công việc",
                          "Mình khó ngủ mấy hôm nay",
                          "Sắp xếp giúp mình lộ trình Sáng · Trưa · Tối hôm nay",
                        ]
                    ).map((p) => (
                      <BouncyPressable
                        key={p}
                        onPress={() => setInput(p)}
                        style={[
                          styles.promptChip,
                          { backgroundColor: colors.card, borderColor: colors.border },
                        ]}
                      >
                        <Text style={{ fontSize: 12.5, color: colors.ink, fontWeight: "600" }}>
                          {p}
                        </Text>
                      </BouncyPressable>
                    ))}
                  </View>
                  {proactiveGreeting && (
                    <BouncyPressable
                      disabled={togglingProactive}
                      onPress={() => void handleToggleProactive()}
                      style={{
                        marginTop: 10,
                        flexDirection: "row",
                        alignItems: "center",
                        gap: 7,
                        paddingHorizontal: 13,
                        paddingVertical: 8,
                        borderRadius: 999,
                        borderWidth: 1,
                        borderColor: proactiveGreeting.enabled ? colors.primary : colors.border,
                        backgroundColor: proactiveGreeting.enabled ? colors.primarySoft : colors.card,
                      }}
                    >
                      <Bell size={13} color={proactiveGreeting.enabled ? colors.primary : colors.inkMuted} />
                      <Text
                        style={{
                          fontSize: 11.5,
                          fontWeight: "800",
                          color: proactiveGreeting.enabled ? colors.primary : colors.inkMuted,
                        }}
                      >
                        AI chủ động hỏi thăm: {proactiveGreeting.enabled ? "Đang bật" : "Đang tắt"}
                      </Text>
                    </BouncyPressable>
                  )}
                </View>
              }
              renderItem={({ item }) => {
                const isUser = item.sender_type === "user";
                const readable = formatReadableMessage(item.content);
                return (
                  <View
                    style={[
                      styles.bubbleWrap,
                      isUser ? { alignItems: "flex-end" } : { alignItems: "flex-start" },
                    ]}
                  >
                    <View
                      style={[
                        styles.bubble,
                        isUser
                          ? { backgroundColor: colors.primary }
                          : {
                              backgroundColor: colors.card,
                              borderWidth: 1,
                              borderColor: colors.border,
                            },
                      ]}
                    >
                      <Text
                        style={{
                          fontSize: 14.5,
                          lineHeight: 21,
                          color: isUser ? colors.primaryForeground : colors.ink,
                        }}
                      >
                        {readable}
                      </Text>

                      {Array.isArray(item.suggested_exercises) &&
                        item.suggested_exercises.length > 0 && (
                          <View
                            style={{
                              marginTop: 12,
                              paddingTop: 10,
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: colors.border,
                              gap: 8,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                              <Sparkles size={13} color={colors.primary} />
                              <Text
                                style={{
                                  fontSize: 11.5,
                                  fontWeight: "800",
                                  color: colors.primary,
                                }}
                              >
                                Gợi ý nhỏ khi bạn sẵn sàng
                              </Text>
                            </View>
                            {item.suggested_exercises.map((ex, exIdx) => {
                              const isAdded = Boolean(addedExerciseIds[ex.id]);
                              const isAdding = addingExerciseId === ex.id;
                              return (
                                <View
                                  key={ex.id || `ex-${exIdx}`}
                                  style={[
                                    styles.exChip,
                                    {
                                      backgroundColor: colors.surfaceAlt,
                                      borderColor: colors.border,
                                    },
                                  ]}
                                >
                                  <View
                                    style={{
                                      flexDirection: "row",
                                      alignItems: "flex-start",
                                      justifyContent: "space-between",
                                      gap: 8,
                                    }}
                                  >
                                    <Text
                                      style={{
                                        flex: 1,
                                        fontSize: 13.5,
                                        fontWeight: "800",
                                        color: colors.ink,
                                        lineHeight: 19,
                                      }}
                                    >
                                      {ex.title}
                                    </Text>
                                    {ex.duration_minutes ? (
                                      <View
                                        style={{
                                          flexDirection: "row",
                                          alignItems: "center",
                                          gap: 3,
                                          backgroundColor: colors.primarySoft,
                                          paddingHorizontal: 7,
                                          paddingVertical: 3,
                                          borderRadius: 999,
                                        }}
                                      >
                                        <Clock size={11} color={colors.primary} />
                                        <Text
                                          style={{
                                            fontSize: 11,
                                            fontWeight: "800",
                                            color: colors.primary,
                                          }}
                                        >
                                          {ex.duration_minutes}p
                                        </Text>
                                      </View>
                                    ) : null}
                                  </View>

                                  {ex.short_description ? (
                                    <Text
                                      style={{
                                        fontSize: 12,
                                        color: colors.inkMuted,
                                        lineHeight: 17,
                                        marginTop: 4,
                                      }}
                                      numberOfLines={2}
                                    >
                                      {ex.short_description}
                                    </Text>
                                  ) : null}

                                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginTop: 9 }}>
                                    <BouncyPressable
                                      onPress={() =>
                                        router.push(
                                          `/(user)/explore?segment=wellness&exerciseId=${encodeURIComponent(
                                            ex.id || ex.title
                                          )}` as any
                                        )
                                      }
                                      style={{
                                        flex: 1,
                                        minWidth: 96,
                                        flexDirection: "row",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: 4,
                                        paddingVertical: 8,
                                        paddingHorizontal: 8,
                                        borderRadius: 11,
                                        backgroundColor: colors.primary,
                                      }}
                                    >
                                      <Play size={12} color="#FFFFFF" fill="#FFFFFF" />
                                      <Text
                                        numberOfLines={1}
                                        style={{
                                          fontSize: 11.5,
                                          fontWeight: "800",
                                          color: "#FFFFFF",
                                        }}
                                      >
                                        Tập ngay
                                      </Text>
                                    </BouncyPressable>

                                    <BouncyPressable
                                      disabled={isAdded || isAdding}
                                      onPress={() => void handleAddSuggestedExercise(ex)}
                                      style={{
                                        flexDirection: "row",
                                        alignItems: "center",
                                        justifyContent: "center",
                                        gap: 4,
                                        paddingVertical: 8,
                                        paddingHorizontal: 9,
                                        borderRadius: 11,
                                        borderWidth: 1,
                                        borderColor: isAdded ? colors.primary : colors.border,
                                        backgroundColor: isAdded
                                          ? colors.primarySoft
                                          : colors.card,
                                      }}
                                    >
                                      {isAdded ? (
                                        <Check size={12} color={colors.primary} />
                                      ) : (
                                        <Plus size={12} color={colors.ink} />
                                      )}
                                      <Text
                                        numberOfLines={1}
                                        style={{
                                          fontSize: 11.5,
                                          fontWeight: "800",
                                          color: isAdded ? colors.primary : colors.ink,
                                        }}
                                      >
                                        {isAdded
                                          ? "Đã thêm"
                                          : isAdding
                                          ? "Đang lưu..."
                                          : "Lộ trình"}
                                      </Text>
                                    </BouncyPressable>
                                  </View>
                                </View>
                              );
                            })}
                          </View>
                        )}

                      {!isUser &&
                        Array.isArray(item.suggested_actions) &&
                        item.suggested_actions.length > 0 && (
                          <View
                            style={{
                              marginTop: 12,
                              paddingTop: 10,
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: colors.border,
                              gap: 8,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                              <Compass size={13} color={colors.primary} />
                              <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary, flex: 1 }}>
                                {item.roadmap_updated
                                  ? "Lộ trình Sáng · Trưa · Tối mới đã sẵn sàng"
                                  : "Hoàn thành thêm bước nhẹ để AI tạo lộ trình chuẩn"}
                              </Text>
                            </View>
                            {item.suggested_actions.map((act) => (
                              <BouncyPressable
                                key={act.id}
                                onPress={() => act.mobile_route && router.push(act.mobile_route as any)}
                                style={{
                                  padding: 11,
                                  borderRadius: 14,
                                  borderWidth: 1,
                                  borderColor: colors.primary + "55",
                                  backgroundColor: colors.primarySoft,
                                  flexDirection: "row",
                                  alignItems: "center",
                                  gap: 8,
                                }}
                              >
                                <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.ink }}>
                                    {act.title}
                                  </Text>
                                  <Text style={{ fontSize: 11, color: colors.textSecondary, lineHeight: 16 }}>
                                    {act.subtitle}
                                  </Text>
                                </View>
                                <View
                                  style={{
                                    paddingHorizontal: 9,
                                    paddingVertical: 6,
                                    borderRadius: 10,
                                    backgroundColor: colors.primary,
                                    flexDirection: "row",
                                    alignItems: "center",
                                    gap: 3,
                                  }}
                                >
                                  <Text style={{ fontSize: 11, fontWeight: "800", color: "#FFFFFF" }}>
                                    {act.cta_label}
                                  </Text>
                                  <ArrowRight size={11} color="#FFFFFF" />
                                </View>
                              </BouncyPressable>
                            ))}
                          </View>
                        )}

                      {!isUser &&
                        Array.isArray(item.suggested_references) &&
                        item.suggested_references.length > 0 && (
                          <View
                            style={{
                              marginTop: 12,
                              paddingTop: 10,
                              borderTopWidth: StyleSheet.hairlineWidth,
                              borderTopColor: colors.border,
                              gap: 7,
                            }}
                          >
                            <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
                              <BookOpen size={13} color={colors.inkMuted} />
                              <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.inkMuted }}>
                                Góc nhìn đồng cảm &amp; Tài liệu kiểm duyệt
                              </Text>
                            </View>
                            {item.suggested_references.map((ref) => (
                              <BouncyPressable
                                key={`${ref.ref_type}-${ref.id}`}
                                onPress={() => ref.mobile_route && router.push(ref.mobile_route as any)}
                                style={{
                                  padding: 10,
                                  borderRadius: 13,
                                  borderWidth: 1,
                                  borderColor: colors.border,
                                  backgroundColor: colors.surfaceAlt,
                                  gap: 4,
                                }}
                              >
                                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                                    {ref.ref_type === "community_peer" ? (
                                      <Users size={11} color={colors.primary} />
                                    ) : (
                                      <BookOpen size={11} color={colors.primary} />
                                    )}
                                    <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                                      {ref.badge}
                                    </Text>
                                  </View>
                                  <Text style={{ fontSize: 10.5, fontWeight: "800", color: colors.primary }}>
                                    Đọc bài →
                                  </Text>
                                </View>
                                <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.ink }} numberOfLines={2}>
                                  {ref.title}
                                </Text>
                                {ref.excerpt ? (
                                  <Text style={{ fontSize: 11, color: colors.inkMuted, lineHeight: 15.5 }} numberOfLines={2}>
                                    {ref.excerpt}
                                  </Text>
                                ) : null}
                              </BouncyPressable>
                            ))}
                          </View>
                        )}
                    </View>
                  </View>
                );
              }}
            />
          )}

          {/* Composer Bar — smoothly hugs keyboard when open, floats above tab bar when closed */}
          <View
            style={[
              styles.composerWrap,
              {
                backgroundColor: colors.canvas,
                borderTopColor: colors.border,
                paddingBottom: keyboardVisible ? 10 : Math.max(insets.bottom, 10) + 92,
              },
            ]}
          >
            <TextInput
              value={input}
              onChangeText={setInput}
              multiline
              placeholder="Tâm sự cùng Mind Trace AI..."
              placeholderTextColor={colors.inkMuted}
              style={[
                styles.composerInput,
                { backgroundColor: colors.card, borderColor: colors.border, color: colors.ink },
              ]}
            />
            <BouncyPressable
              onPress={() => void handleSend()}
              disabled={sending || !input.trim()}
              style={[styles.sendBtn, { backgroundColor: colors.primary }]}
            >
              {sending ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Send size={18} color={colors.primaryForeground} />
              )}
            </BouncyPressable>
          </View>
        </KeyboardAvoidingView>
      )}

      {/* Sessions Drawer Modal */}
      <Modal
        visible={drawerOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setDrawerOpen(false)}
      >
        <View style={styles.drawerOverlay}>
          <View style={[styles.drawerCard, { backgroundColor: colors.card }]}>
            <View style={styles.drawerHead}>
              <Text style={[styles.drawerTitle, { color: colors.ink }]}>
                Lịch sử phiên tâm sự ({sessions.length})
              </Text>
              <Pressable onPress={() => setDrawerOpen(false)}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>

            <BouncyPressable
              onPress={() => void handleNewSession()}
              style={[styles.newSessBtn, { backgroundColor: colors.primary }]}
            >
              <Plus size={16} color={colors.primaryForeground} />
              <Text style={{ fontSize: 13.5, fontWeight: "800", color: colors.primaryForeground }}>
                Bắt đầu cuộc tâm sự mới
              </Text>
            </BouncyPressable>

            <ScrollView style={{ maxHeight: 360 }} contentContainerStyle={{ gap: 8 }}>
              {sessions.map((s) => {
                const isActive = s.id === activeSession?.id;
                return (
                  <Pressable
                    key={s.id}
                    onPress={() => {
                      setDrawerOpen(false);
                      void loadSessionDetail(s.id);
                    }}
                    style={[
                      styles.sessRow,
                      {
                        backgroundColor: isActive ? colors.primarySoft : colors.surfaceAlt,
                        borderColor: isActive ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <Text
                      style={{ fontSize: 13.5, fontWeight: "800", color: colors.ink }}
                      numberOfLines={1}
                    >
                      {s.title || "Phiên tâm sự"}
                    </Text>
                    <Text style={{ fontSize: 11.5, color: colors.inkMuted, marginTop: 2 }}>
                      {s.started_at ? new Date(s.started_at).toLocaleString("vi-VN") : "Đang mở"}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderBottomWidth: 1,
    gap: 10,
  },
  aiDot: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: "center",
    justifyContent: "center",
  },
  headerTitle: { fontSize: 16, fontWeight: "900" },
  headerSub: { fontSize: 11.5, marginTop: 1 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  consentBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginHorizontal: 14,
    marginTop: 10,
    padding: 12,
    borderRadius: 18,
    borderWidth: 1,
  },
  enableBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  msgList: { padding: 16, gap: 10, paddingBottom: 16 },
  emptyBox: { alignItems: "center", paddingTop: 28, paddingHorizontal: 16, gap: 10 },
  emptyOrb: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontSize: 18, fontWeight: "900" },
  emptySub: { fontSize: 13.5, textAlign: "center", lineHeight: 20 },
  quickPrompts: { width: "100%", gap: 8, marginTop: 10 },
  promptChip: {
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1,
  },
  bubbleWrap: { width: "100%" },
  bubble: {
    maxWidth: "85%",
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 11,
  },
  exChip: {
    padding: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    borderTopWidth: 1,
  },
  composerInput: {
    flex: 1,
    minHeight: 44,
    maxHeight: 110,
    borderRadius: 22,
    borderWidth: 1,
    paddingHorizontal: 16,
    paddingVertical: 10,
    fontSize: 14.5,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  memoryScroll: { padding: 18, paddingBottom: 115, gap: 12 },
  memTitle: { fontSize: 18, fontWeight: "900" },
  memSub: { fontSize: 13, lineHeight: 19 },
  memInput: {
    flex: 1,
    height: 46,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 13.5,
  },
  addMemBtn: {
    width: 46,
    height: 46,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  memCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
  },
  drawerOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  drawerCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 34,
    gap: 12,
  },
  drawerHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  drawerTitle: { fontSize: 17, fontWeight: "900" },
  newSessBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    height: 46,
    borderRadius: 999,
  },
  sessRow: { padding: 12, borderRadius: 14, borderWidth: 1 },
});
