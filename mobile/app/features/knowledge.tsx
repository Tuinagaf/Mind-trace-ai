import React, { useMemo, useState } from "react";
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
import { useQuery } from "@tanstack/react-query";
import { BookOpen, Search, ShieldCheck, X } from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { ScreenHeader } from "@/components/ScreenHeader";
import {
  BouncyPressable,
  FadeSlideView,
  FormattedArticleText,
} from "@/components/MotionPrimitives";
import { AppBackground } from "@/components/AppBackground";

export default function KnowledgeLibraryScreen() {
  const { colors } = useTheme();
  const [searchQ, setSearchQ] = useState("");
  const [activeArticle, setActiveArticle] = useState<any | null>(null);

  const knowledgeQ = useQuery({
    queryKey: ["mobile", "knowledge", "articles"],
    queryFn: async () => {
      const res = await api.get<any>("/knowledge?limit=50");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const articles = useMemo(() => {
    const raw: any[] = knowledgeQ.data || [];
    const q = searchQ.trim().toLowerCase();
    if (!q) return raw;
    return raw.filter(
      (a) =>
        String(a.title || "").toLowerCase().includes(q) ||
        String(a.body || "").toLowerCase().includes(q)
    );
  }, [knowledgeQ.data, searchQ]);

  return (
    <AppBackground>
      <SafeAreaView style={[styles.safe, { backgroundColor: "transparent" }]}>
        <ScreenHeader
          title="Thư viện Kiến thức"
          subtitle="Bài viết tâm lý học chính thống đã kiểm duyệt"
        />

        <View style={{ paddingHorizontal: 16, paddingTop: 6, paddingBottom: 8 }}>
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
              placeholder="Tìm bài viết về giấc ngủ, thở, CBT, lo âu..."
              placeholderTextColor={colors.inkMuted}
              style={{ flex: 1, color: colors.ink, fontSize: 13.5 }}
            />
          </View>
        </View>

        <ScrollView
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={knowledgeQ.isRefetching}
              onRefresh={() => void knowledgeQ.refetch()}
              tintColor={colors.primary}
            />
          }
        >
          {knowledgeQ.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
          ) : articles.length === 0 ? (
            <View
              style={[
                styles.emptyCard,
                { backgroundColor: colors.card, borderColor: colors.border },
              ]}
            >
              <BookOpen size={28} color={colors.primary} />
              <Text style={{ fontWeight: "800", fontSize: 15, color: colors.ink }}>
                Chưa tìm thấy bài kiến thức phù hợp
              </Text>
              <Text style={{ color: colors.inkMuted, fontSize: 13, textAlign: "center" }}>
                Thử từ khóa khác hoặc kéo xuống để làm mới thư viện.
              </Text>
            </View>
          ) : (
            articles.map((art: any, idx: number) => (
              <FadeSlideView key={art.id || idx} delay={Math.min(idx * 35, 180)}>
                <BouncyPressable
                  onPress={() => setActiveArticle(art)}
                  style={[
                    styles.card,
                    { backgroundColor: colors.card, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.metaRow}>
                    <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
                      <ShieldCheck size={12} color={colors.primary} />
                      <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                        Đã kiểm duyệt
                      </Text>
                    </View>
                    {art.published_at ? (
                      <Text style={{ fontSize: 11.5, color: colors.inkMuted }}>
                        {new Date(art.published_at).toLocaleDateString("vi-VN")}
                      </Text>
                    ) : null}
                  </View>

                  <Text style={[styles.title, { color: colors.ink }]}>{art.title}</Text>
                  <Text
                    style={[styles.excerpt, { color: colors.textSecondary }]}
                    numberOfLines={3}
                  >
                    {art.body}
                  </Text>
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                    Đọc chi tiết →
                  </Text>
                </BouncyPressable>
              </FadeSlideView>
            ))
          )}
        </ScrollView>

        <Modal
          visible={Boolean(activeArticle)}
          animationType="slide"
          transparent
          onRequestClose={() => setActiveArticle(null)}
        >
          <View style={styles.modalBackdrop}>
            <View style={[styles.modalCard, { backgroundColor: colors.card }]}>
              <View style={styles.modalHead}>
                <Text style={[styles.modalTitle, { color: colors.ink }]} numberOfLines={2}>
                  {activeArticle?.title}
                </Text>
                <Pressable onPress={() => setActiveArticle(null)} hitSlop={10}>
                  <X size={22} color={colors.inkMuted} />
                </Pressable>
              </View>
              <ScrollView style={{ maxHeight: 520 }} showsVerticalScrollIndicator={false}>
                <FormattedArticleText content={activeArticle?.body || ""} />
              </ScrollView>
            </View>
          </View>
        </Modal>
      </SafeAreaView>
    </AppBackground>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 13,
    height: 44,
    borderRadius: 22,
    borderWidth: 1,
  },
  scroll: { padding: 16, paddingTop: 4, paddingBottom: 40, gap: 12 },
  emptyCard: {
    padding: 24,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    gap: 8,
    marginTop: 12,
  },
  card: { borderRadius: 22, borderWidth: 1, padding: 16, gap: 8 },
  metaRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  title: { fontSize: 16.5, fontWeight: "900", lineHeight: 22 },
  excerpt: { fontSize: 13.5, lineHeight: 20 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 21, 0.55)",
    justifyContent: "flex-end",
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    paddingBottom: 34,
    gap: 12,
  },
  modalHead: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 10,
  },
  modalTitle: { flex: 1, fontSize: 18, fontWeight: "900", lineHeight: 24 },
});
