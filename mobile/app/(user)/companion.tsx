import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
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
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  Bookmark,
  History,
  Plus,
  Send,
  Sparkles,
  Trash2,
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
  suggested_exercises?: Array<{ id: string; title: string; duration_minutes?: number }>;
  created_at?: string;
}

export default function CompanionScreen() {
  const { colors } = useTheme();
  const { showToast } = useToast();
  const router = useRouter();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"chat" | "memory">("chat");
  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [activeSession, setActiveSession] = useState<ChatSessionItem | null>(null);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [loading, setLoading] = useState(true);
  const [drawerOpen, setDrawerOpen] = useState(false);

  // Memory state
  const [memories, setMemories] = useState<Array<{ id: string; content: string }>>([]);
  const [newMemory, setNewMemory] = useState("");

  const listRef = useRef<FlatList<ChatMsg>>(null);

  const loadSessionDetail = useCallback(async (sid: string) => {
    const detail = await api.get<any>(`/chat/sessions/${sid}`);
    setActiveSession(detail?.session || { id: sid, title: "Phiên tâm sự", mode: "counsel", status: "open" });
    setMessages(Array.isArray(detail?.messages) ? detail.messages : []);
  }, []);

  const initSessions = useCallback(async () => {
    setLoading(true);
    try {
      const list = await api.get<any>("/chat/sessions?limit=20&offset=0");
      const items: ChatSessionItem[] = Array.isArray(list) ? list : list?.items || [];
      setSessions(items);
      const openSession = items.find((s) => s.status === "open") || items[0];
      if (openSession) {
        await loadSessionDetail(openSession.id);
      } else {
        const created = await api.post<ChatSessionItem>("/chat/sessions", { mode: "counsel" });
        setSessions([created]);
        setActiveSession(created);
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
    void initSessions();
    void loadMemories();
  }, [initSessions, loadMemories]);

  const handleNewSession = async () => {
    try {
      const created = await api.post<ChatSessionItem>("/chat/sessions", { mode: "counsel" });
      setSessions((prev) => [created, ...prev]);
      setActiveSession(created);
      setMessages([]);
      setDrawerOpen(false);
    } catch (err: any) {
      showToast({ title: "Lỗi tạo phiên", body: err?.message || "Thử lại sau.", variant: "warning" });
    }
  };

  const handleSend = async () => {
    const text = input.trim();
    if (!text || sending) return;

    let sid = activeSession?.id;
    if (!sid || activeSession?.status === "closed") {
      const created = await api.post<ChatSessionItem>("/chat/sessions", { mode: "counsel" });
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

    try {
      const resp = await api.post<any>(`/chat/sessions/${sid}/messages`, { content: text });
      const userMsg = resp?.user_message || optimistic;
      const aiMsg = resp?.assistant_message || resp?.companion_message;
      setMessages((prev) => [
        ...prev.filter((m) => m.id !== optimistic.id),
        userMsg,
        ...(aiMsg ? [aiMsg] : []),
      ]);
      // Immediately refresh Dashboard stress summary (picks up stress OR relief signals!)
      void queryClient.invalidateQueries({ queryKey: ["mobile", "dashboard", "stress-summary"] });
      setTimeout(() => listRef.current?.scrollToEnd({ animated: true }), 120);
    } catch (err: any) {
      showToast({
        title: "Không gửi được tin nhắn",
        body: err?.message || "Kiểm tra quyền chia sẻ AI trong Cài đặt.",
        variant: "warning",
      });
    } finally {
      setSending(false);
    }
  };

  const handleAddMemory = async () => {
    if (!newMemory.trim()) return;
    try {
      await api.post("/chat/memory", { content: newMemory.trim() });
      setNewMemory("");
      await loadMemories();
      showToast({ title: "Đã lưu vào bộ nhớ AI", body: "AI sẽ hiểu bối cảnh của bạn tốt hơn.", variant: "success" });
    } catch (err: any) {
      showToast({ title: "Không thể lưu", body: err?.message || "Thử lại sau.", variant: "warning" });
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
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, flex: 1 }}>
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
            onPress={() => setTab(tab === "chat" ? "memory" : "chat")}
            style={[
              styles.iconBtn,
              {
                backgroundColor: tab === "memory" ? colors.primarySoft : colors.card,
                borderColor: colors.border,
              },
            ]}
          >
            <Bookmark size={18} color={tab === "memory" ? colors.primary : colors.ink} />
          </BouncyPressable>
          <BouncyPressable
            onPress={() => setDrawerOpen(true)}
            style={[styles.iconBtn, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <History size={18} color={colors.ink} />
          </BouncyPressable>
        </View>
      </View>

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
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          keyboardVerticalOffset={10}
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
              contentContainerStyle={styles.msgList}
              ListEmptyComponent={
                <View style={styles.emptyBox}>
                  <View style={[styles.emptyOrb, { backgroundColor: colors.primarySoft }]}>
                    <Sparkles size={30} color={colors.primary} />
                  </View>
                  <Text style={[styles.emptyTitle, { color: colors.ink }]}>
                    Sẵn sàng lắng nghe bạn
                  </Text>
                  <Text style={[styles.emptySub, { color: colors.inkMuted }]}>
                    Hãy chia sẻ bất kỳ điều gì đang làm bạn bận tâm. Nếu bạn đã thấy nhẹ nhõm hơn về một áp lực nào đó, cứ nói nhé — bảng tổng quan sẽ tự cập nhật theo bạn!
                  </Text>
                </View>
              }
              renderItem={({ item }) => {
                const isUser = item.sender_type === "user";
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
                        {item.content}
                      </Text>

                      {Array.isArray(item.suggested_exercises) &&
                        item.suggested_exercises.length > 0 && (
                          <View style={{ marginTop: 10, gap: 6 }}>
                            {item.suggested_exercises.map((ex) => (
                              <Pressable
                                key={ex.id}
                                onPress={() => router.push("/(user)/explore")}
                                style={[
                                  styles.exChip,
                                  {
                                    backgroundColor: colors.primarySoft,
                                    borderColor: colors.primary,
                                  },
                                ]}
                              >
                                <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                                  ▶ Bài tập gợi ý: {ex.title}
                                </Text>
                              </Pressable>
                            ))}
                          </View>
                        )}
                    </View>
                  </View>
                );
              }}
            />
          )}

          {/* Composer Bar above Floating Tab Bar */}
          <View
            style={[
              styles.composerWrap,
              { backgroundColor: colors.canvas, borderTopColor: colors.border },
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
      <Modal visible={drawerOpen} transparent animationType="slide" onRequestClose={() => setDrawerOpen(false)}>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalSheet, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <View style={styles.modalTop}>
              <Text style={[styles.modalTitle, { color: colors.ink }]}>Các phiên tâm sự</Text>
              <Pressable onPress={() => setDrawerOpen(false)}>
                <X size={20} color={colors.inkMuted} />
              </Pressable>
            </View>

            <BouncyPressable
              onPress={() => void handleNewSession()}
              style={[styles.newSessBtn, { backgroundColor: colors.primary }]}
            >
              <Plus size={16} color={colors.primaryForeground} />
              <Text style={{ color: colors.primaryForeground, fontWeight: "800", fontSize: 13.5 }}>
                Tạo phiên tâm sự mới
              </Text>
            </BouncyPressable>

            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={{ gap: 8 }}>
              {sessions.map((s) => (
                <Pressable
                  key={s.id}
                  onPress={() => {
                    setDrawerOpen(false);
                    void loadSessionDetail(s.id);
                  }}
                  style={[
                    styles.sessItem,
                    {
                      backgroundColor:
                        activeSession?.id === s.id ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: activeSession?.id === s.id ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <Text style={{ fontSize: 13.5, fontWeight: "700", color: colors.ink }} numberOfLines={1}>
                    {s.title || "Phiên tâm sự mới"}
                  </Text>
                  <Text style={{ fontSize: 11, color: colors.inkMuted }}>
                    {s.status === "open" ? "Đang mở" : "Đã kết thúc"}
                  </Text>
                </Pressable>
              ))}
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
    paddingHorizontal: 18,
    paddingVertical: 12,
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
  headerSub: { fontSize: 11.5 },
  iconBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  msgList: { padding: 16, gap: 10, paddingBottom: 20 },
  emptyBox: { alignItems: "center", paddingVertical: 54, paddingHorizontal: 20, gap: 10 },
  emptyOrb: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: { fontSize: 18, fontWeight: "800" },
  emptySub: { fontSize: 13.5, textAlign: "center", lineHeight: 20 },
  bubbleWrap: { width: "100%" },
  bubble: {
    maxWidth: "84%",
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 20,
  },
  exChip: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  composerWrap: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
    paddingBottom: 96,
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
    fontSize: 14,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  memoryScroll: { padding: 18, gap: 12, paddingBottom: 112 },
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
    borderRadius: 18,
    borderWidth: 1,
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    justifyContent: "flex-end",
  },
  modalSheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    borderWidth: 1,
    gap: 14,
  },
  modalTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  modalTitle: { fontSize: 17, fontWeight: "800" },
  newSessBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 46,
    borderRadius: 999,
  },
  sessItem: { padding: 13, borderRadius: 16, borderWidth: 1, gap: 2 },
});
