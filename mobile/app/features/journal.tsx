import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Lock, Plus, Search, Trash2, X } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

const MOODS = [
  { score: 5, tag: "Bình an & Tươi sáng", emoji: "☀️" },
  { score: 4, tag: "Thư thái", emoji: "🌿" },
  { score: 3, tag: "Bình thường", emoji: "☁️" },
  { score: 2, tag: "Căng thẳng nhẹ", emoji: "🌧️" },
  { score: 1, tag: "Mệt mỏi / Quá tải", emoji: "🌙" },
];

export default function JournalScreen() {
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ entry?: string }>();
  const highlightedId = typeof params.entry === "string" ? params.entry.trim() : "";
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [composing, setComposing] = useState(false);
  const [search, setSearch] = useState("");
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [moodScore, setMoodScore] = useState(4);
  const [moodTag, setMoodTag] = useState("Thư thái");
  const [tagsText, setTagsText] = useState("");

  const listQ = useQuery({
    queryKey: ["journals"],
    queryFn: async () => {
      const res = await api.get<any>("/journals?limit=50");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const createMut = useMutation({
    mutationFn: async () => {
      const tags = tagsText
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      return api.post("/journals", {
        title: title.trim() || "Nhật ký hôm nay",
        content: content.trim(),
        mood_score: moodScore,
        mood_tag: moodTag,
        tags,
        is_private: true,
      });
    },
    onSuccess: () => {
      setTitle("");
      setContent("");
      setTagsText("");
      setComposing(false);
      qc.invalidateQueries({ queryKey: ["journals"] });
      showToast({ title: "Đã lưu nhật ký mã hóa", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không lưu được bài viết."),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => api.delete(`/journals/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["journals"] });
      showToast({ title: "Đã xóa bài nhật ký", tone: "info" });
    },
  });

  const items = (listQ.data || [])
    .filter((j: any) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        (j.title || "").toLowerCase().includes(q) ||
        (j.content || "").toLowerCase().includes(q)
      );
    })
    .sort((a: any, b: any) =>
      a.id === highlightedId ? -1 : b.id === highlightedId ? 1 : 0
    );

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Nhật ký Riêng tư"
        subtitle="Mã hóa bảo mật • Chỉ mình bạn đọc"
        right={
          <BouncyPressable
            onPress={() => setComposing((v) => !v)}
            style={[styles.addBtn, { backgroundColor: colors.primary }]}
          >
            {composing ? <X size={18} color="#FFFFFF" /> : <Plus size={18} color="#FFFFFF" />}
          </BouncyPressable>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {composing ? (
          <FadeSlideView delay={0}>
            <View
              style={[
                styles.card,
                { backgroundColor: colors.surface, borderColor: colors.primary },
              ]}
            >
              <Text style={[styles.cardTitle, { color: colors.text }]}>
                Viết dòng tâm sự mới
              </Text>
              <TextInput
                value={title}
                onChangeText={setTitle}
                placeholder="Tiêu đề (VD: Một chiều bình yên bên tách trà...)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />

              <Text style={[styles.label, { color: colors.textSecondary }]}>
                Năng lượng & Cảm xúc lúc này
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {MOODS.map((m) => {
                    const active = moodScore === m.score;
                    return (
                      <BouncyPressable
                        key={m.score}
                        onPress={() => {
                          setMoodScore(m.score);
                          setMoodTag(m.tag);
                        }}
                        style={[
                          styles.moodChip,
                          {
                            backgroundColor: active ? colors.primary : colors.surfaceAlt,
                            borderColor: active ? colors.primary : colors.border,
                          },
                        ]}
                      >
                        <Text style={{ fontSize: 13, color: active ? "#FFFFFF" : colors.text, fontWeight: "700" }}>
                          {m.emoji} {m.tag}
                        </Text>
                      </BouncyPressable>
                    );
                  })}
                </View>
              </ScrollView>

              <TextInput
                value={content}
                onChangeText={setContent}
                placeholder="Viết tự do điều bạn đang nghĩ, không phán xét..."
                placeholderTextColor={colors.textMuted}
                multiline
                style={[
                  styles.input,
                  styles.textArea,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />

              <TextInput
                value={tagsText}
                onChangeText={setTagsText}
                placeholder="Thẻ gợi nhớ (cách nhau bằng dấu phẩy: công việc, gia đình...)"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.input,
                  { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
                ]}
              />

              <BouncyPressable
                disabled={!content.trim() || createMut.isPending}
                onPress={() => createMut.mutate()}
                style={[
                  styles.saveBtn,
                  { backgroundColor: content.trim() ? colors.primary : colors.border },
                ]}
              >
                {createMut.isPending ? (
                  <ActivityIndicator color="#FFFFFF" />
                ) : (
                  <Text style={styles.saveBtnText}>Lưu vào Nhật ký</Text>
                )}
              </BouncyPressable>
            </View>
          </FadeSlideView>
        ) : null}

        <View
          style={[
            styles.searchBox,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Search size={17} color={colors.textMuted} />
          <TextInput
            value={search}
            onChangeText={setSearch}
            placeholder="Tìm trong nhật ký của bạn..."
            placeholderTextColor={colors.textMuted}
            style={{ flex: 1, color: colors.text, fontSize: 14 }}
          />
        </View>

        {listQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
        ) : items.length === 0 ? (
          <View style={styles.emptyWrap}>
            <BookOpen size={30} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, marginTop: 8 }}>
              Chưa có bài nhật ký nào. Nhấn nút + để viết dòng đầu tiên!
            </Text>
          </View>
        ) : (
          items.map((j: any, i: number) => (
            <FadeSlideView key={j.id} delay={Math.min(i * 40, 200)}>
              <View
                style={[
                  styles.card,
                  {
                    backgroundColor: colors.surface,
                    borderColor: highlightedId && j.id === highlightedId ? colors.primary : colors.border,
                    borderWidth: highlightedId && j.id === highlightedId ? 2 : 1,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <View style={[styles.tagPill, { backgroundColor: colors.primarySoft }]}>
                    <Text style={{ color: colors.primary, fontSize: 11.5, fontWeight: "700" }}>
                      {j.mood_tag || "Cảm xúc"} • {j.mood_score}/5
                    </Text>
                  </View>
                  <BouncyPressable
                    onPress={() =>
                      Alert.alert("Xóa bài nhật ký?", "Hành động này không thể hoàn tác.", [
                        { text: "Hủy", style: "cancel" },
                        { text: "Xóa", style: "destructive", onPress: () => deleteMut.mutate(j.id) },
                      ])
                    }
                  >
                    <Trash2 size={16} color={colors.textMuted} />
                  </BouncyPressable>
                </View>

                <Text style={[styles.entryTitle, { color: colors.text }]}>{j.title}</Text>
                <Text style={[styles.entryBody, { color: colors.textSecondary }]}>
                  {j.content}
                </Text>

                <View style={styles.footerRow}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                    <Lock size={11} color={colors.textMuted} />
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>Riêng tư</Text>
                  </View>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    {j.created_at ? new Date(j.created_at).toLocaleString("vi-VN") : ""}
                  </Text>
                </View>
              </View>
            </FadeSlideView>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  addBtn: {
    width: 38,
    height: 38,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { padding: 16, gap: 12, paddingBottom: 36 },
  searchBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 16,
    borderWidth: 1,
  },
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 8 },
  cardTitle: { fontSize: 16, fontWeight: "800" },
  label: { fontSize: 12.5, fontWeight: "700", marginTop: 4 },
  moodChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 11,
    fontSize: 14,
  },
  textArea: { minHeight: 110, textAlignVertical: "top" },
  saveBtn: { paddingVertical: 13, borderRadius: 15, alignItems: "center", marginTop: 4 },
  saveBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 14.5 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tagPill: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  entryTitle: { fontSize: 16, fontWeight: "800" },
  entryBody: { fontSize: 14, lineHeight: 21 },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 4,
  },
  emptyWrap: { alignItems: "center", paddingTop: 48, paddingHorizontal: 24 },
});
