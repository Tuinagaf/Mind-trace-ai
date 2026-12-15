import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Image,
  Linking,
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
import { useQuery } from "@tanstack/react-query";
import {
  ArrowLeft,
  BookOpen,
  Clock,
  ExternalLink,
  Globe2,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import {
  BouncyPressable,
  FadeSlideView,
  FormattedArticleText,
} from "@/components/MotionPrimitives";

export type KnowledgeOriginFilter = "all" | "vietnam" | "international";

export function CommunityKnowledgeTab({ initialSlug }: { initialSlug?: string } = {}) {
  const { colors } = useTheme();
  const [originFilter, setOriginFilter] = useState<KnowledgeOriginFilter>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [searchQ, setSearchQ] = useState("");
  const [activeArticle, setActiveArticle] = useState<any | null>(null);
  const handledSlugRef = useRef<string | null>(null);

  const knowledgeQ = useQuery({
    queryKey: ["mobile", "knowledge", "articles", "all"],
    queryFn: async () => {
      const res = await api.get<any>("/knowledge?limit=100");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const allArticles: any[] = knowledgeQ.data || [];

  useEffect(() => {
    const slug = (initialSlug || "").trim();
    if (!slug || handledSlugRef.current === slug || allArticles.length === 0) return;
    const matched = allArticles.find((a) => String(a.slug || "") === slug);
    if (matched) {
      handledSlugRef.current = slug;
      setActiveArticle(matched);
    }
  }, [initialSlug, allArticles]);

  const counts = useMemo(() => {
    let vn = 0;
    let intl = 0;
    for (const a of allArticles) {
      if (a.origin === "vietnam") vn += 1;
      else if (a.origin === "international") intl += 1;
    }
    return { total: allArticles.length, vn, intl };
  }, [allArticles]);

  const categories = useMemo(() => {
    const s = new Set<string>();
    for (const a of allArticles) {
      if (a.category) s.add(String(a.category));
    }
    return Array.from(s);
  }, [allArticles]);

  const articles = useMemo(() => {
    const q = searchQ.trim().toLowerCase();
    return allArticles.filter((a) => {
      if (originFilter !== "all" && a.origin !== originFilter) return false;
      if (selectedCategory !== "all" && a.category !== selectedCategory) return false;
      if (!q) return true;
      const hay = `${a.title || ""} ${a.summary || ""} ${a.source_name || ""} ${a.category || ""} ${a.body || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [allArticles, originFilter, selectedCategory, searchQ]);

  return (
    <View style={{ gap: 12 }}>
      {/* Intro Banner */}
      <View
        style={[
          styles.banner,
          { backgroundColor: colors.primarySoft, borderColor: colors.primary + "33" },
        ]}
      >
        <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
          <Sparkles size={14} color={colors.primary} />
          <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.primary }}>
            Kho tri thức chuyên sâu • Đồng bộ AI RAG
          </Text>
        </View>
        <Text style={{ fontSize: 14.5, fontWeight: "900", color: colors.ink }}>
          Tài liệu &amp; Bài báo Sức khỏe Tinh thần
        </Text>
        <Text style={{ fontSize: 12, color: colors.textSecondary, lineHeight: 17 }}>
          {counts.vn} chuyên đề Việt Nam (Vinmec, Tâm Anh, UNICEF VN, WHO VN…) và {counts.intl} chuyên đề
          Quốc tế (WHO, Stanford, Harvard, NIMH, Gottman) — 100% nguồn tham khảo đã kiểm chứng sống.
        </Text>
      </View>

      {/* Search */}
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
          placeholder="Tìm theo chủ đề, nguồn (WHO, Stanford, Vinmec...)"
          placeholderTextColor={colors.inkMuted}
          style={{ flex: 1, color: colors.ink, fontSize: 13 }}
        />
      </View>

      {/* Origin Filter Pills */}
      <View style={{ flexDirection: "row", gap: 8 }}>
        {(
          [
            { id: "all", label: `Tất cả (${counts.total})` },
            { id: "vietnam", label: `Việt Nam (${counts.vn})` },
            { id: "international", label: `Quốc tế (${counts.intl})` },
          ] as const
        ).map((opt) => {
          const active = originFilter === opt.id;
          return (
            <BouncyPressable
              key={opt.id}
              onPress={() => setOriginFilter(opt.id)}
              style={[
                styles.originPill,
                {
                  backgroundColor: active ? colors.primary : colors.card,
                  borderColor: active ? colors.primary : colors.border,
                },
              ]}
            >
              <Text
                style={{
                  fontSize: 12,
                  fontWeight: "800",
                  color: active ? "#FFFFFF" : colors.ink,
                }}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </BouncyPressable>
          );
        })}
      </View>

      {/* Category Chips */}
      {categories.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
          <BouncyPressable
            onPress={() => setSelectedCategory("all")}
            style={[
              styles.catChip,
              {
                backgroundColor: selectedCategory === "all" ? colors.primarySoft : colors.surfaceAlt,
              },
            ]}
          >
            <Text
              style={{
                fontSize: 11.5,
                fontWeight: "800",
                color: selectedCategory === "all" ? colors.primary : colors.inkMuted,
              }}
            >
              Tất cả chủ đề
            </Text>
          </BouncyPressable>
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <BouncyPressable
                key={cat}
                onPress={() => setSelectedCategory(active ? "all" : cat)}
                style={[
                  styles.catChip,
                  { backgroundColor: active ? colors.primarySoft : colors.surfaceAlt },
                ]}
              >
                <Text
                  style={{
                    fontSize: 11.5,
                    fontWeight: active ? "800" : "700",
                    color: active ? colors.primary : colors.inkMuted,
                  }}
                >
                  {cat}
                </Text>
              </BouncyPressable>
            );
          })}
        </ScrollView>
      )}

      {/* Articles List with Cover Images */}
      {knowledgeQ.isLoading ? (
        <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
      ) : articles.length === 0 ? (
        <View
          style={[
            styles.emptyCard,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <BookOpen size={26} color={colors.primary} />
          <Text style={{ fontWeight: "800", fontSize: 14.5, color: colors.ink }}>
            Chưa tìm thấy tài liệu phù hợp
          </Text>
          <Text style={{ color: colors.inkMuted, fontSize: 12.5, textAlign: "center" }}>
            Hãy thử từ khóa khác như giấc ngủ, lo âu, burnout hoặc đổi bộ lọc nguồn.
          </Text>
        </View>
      ) : (
        articles.map((art: any, idx: number) => {
          const isVn = art.origin === "vietnam";
          const isIntl = art.origin === "international";
          return (
            <FadeSlideView key={art.id || idx} delay={Math.min(idx * 25, 140)}>
              <BouncyPressable
                onPress={() => setActiveArticle(art)}
                style={[
                  styles.card,
                  { backgroundColor: colors.card, borderColor: colors.border },
                ]}
              >
                {art.cover_image_url ? (
                  <View style={styles.coverWrap}>
                    <Image
                      source={{ uri: art.cover_image_url }}
                      style={styles.coverImg}
                      resizeMode="cover"
                    />
                    <View style={styles.coverBadges}>
                      <View
                        style={[
                          styles.badge,
                          { backgroundColor: isVn ? colors.primary : "rgba(18,22,20,0.78)" },
                        ]}
                      >
                        {isVn ? (
                          <MapPin size={11} color="#FFFFFF" />
                        ) : isIntl ? (
                          <Globe2 size={11} color="#FFFFFF" />
                        ) : (
                          <ShieldCheck size={11} color="#FFFFFF" />
                        )}
                        <Text style={{ fontSize: 10.5, fontWeight: "800", color: "#FFFFFF" }}>
                          {isVn ? "Việt Nam" : isIntl ? "Quốc tế" : "Mind Trace"}
                        </Text>
                      </View>
                      {art.category ? (
                        <View style={[styles.badge, { backgroundColor: "rgba(18,22,20,0.68)" }]}>
                          <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#FFFFFF" }}>
                            {art.category}
                          </Text>
                        </View>
                      ) : null}
                    </View>
                    <View style={styles.readingBadge}>
                      <Clock size={10.5} color="#FFFFFF" />
                      <Text style={{ fontSize: 10.5, fontWeight: "700", color: "#FFFFFF" }}>
                        {art.reading_minutes || 7} phút
                      </Text>
                    </View>
                  </View>
                ) : null}

                <View style={styles.cardBody}>
                  <Text style={[styles.title, { color: colors.ink }]}>{art.title}</Text>
                  <Text
                    style={[styles.excerpt, { color: colors.textSecondary }]}
                    numberOfLines={3}
                  >
                    {art.summary || art.body}
                  </Text>

                  <View style={styles.footerRow}>
                    <Text
                      style={{ fontSize: 11.5, fontWeight: "700", color: colors.inkMuted, flex: 1 }}
                      numberOfLines={1}
                    >
                      {art.source_name || "Thư viện Mind Trace"}
                    </Text>
                    <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                      Đọc bài →
                    </Text>
                  </View>
                </View>
              </BouncyPressable>
            </FadeSlideView>
          );
        })
      )}

      {/* Full-Screen Native Safe-Area Article Reader Modal (Always dismissible!) */}
      <Modal
        visible={Boolean(activeArticle)}
        animationType="slide"
        presentationStyle="fullScreen"
        transparent={false}
        onRequestClose={() => setActiveArticle(null)}
      >
        <SafeAreaView
          style={{ flex: 1, backgroundColor: colors.canvas }}
          edges={["top", "bottom"]}
        >
          {/* Sticky Top Reader Bar — Always visible below status bar */}
          <View
            style={[
              styles.readerTopBar,
              { backgroundColor: colors.card, borderBottomColor: colors.border },
            ]}
          >
            <Pressable
              onPress={() => setActiveArticle(null)}
              hitSlop={10}
              style={styles.readerBackBtn}
            >
              <ArrowLeft size={19} color={colors.primary} />
              <Text style={{ fontSize: 14, fontWeight: "800", color: colors.primary }}>
                Quay lại
              </Text>
            </Pressable>

            <Text
              style={{ fontSize: 12, fontWeight: "700", color: colors.inkMuted, flex: 1, textAlign: "center" }}
              numberOfLines={1}
            >
              {activeArticle?.origin === "vietnam"
                ? "Tài liệu Việt Nam"
                : activeArticle?.origin === "international"
                ? "Tài liệu Quốc tế"
                : "Thư viện Kiến thức"}
            </Text>

            <Pressable
              onPress={() => setActiveArticle(null)}
              hitSlop={10}
              style={[styles.readerCloseBtn, { backgroundColor: colors.surfaceAlt }]}
              accessibilityLabel="Đóng bài viết"
            >
              <X size={18} color={colors.ink} />
            </Pressable>
          </View>

          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={styles.readerScrollContent}
            showsVerticalScrollIndicator={true}
          >
            {activeArticle?.cover_image_url ? (
              <View style={styles.modalHeroWrap}>
                <Image
                  source={{ uri: activeArticle.cover_image_url }}
                  style={styles.modalHeroImg}
                  resizeMode="cover"
                />
              </View>
            ) : null}

            <View style={styles.readerBodyWrap}>
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                <View style={[styles.readerMetaPill, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ fontSize: 11, fontWeight: "800", color: colors.primary }}>
                    {activeArticle?.origin === "vietnam"
                      ? "Việt Nam"
                      : activeArticle?.origin === "international"
                      ? "Quốc tế"
                      : "Mind Trace"}
                  </Text>
                </View>
                {activeArticle?.category ? (
                  <View style={[styles.readerMetaPill, { backgroundColor: colors.surfaceAlt }]}>
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                      {activeArticle.category}
                    </Text>
                  </View>
                ) : null}
                {activeArticle?.reading_minutes ? (
                  <View style={[styles.readerMetaPill, { backgroundColor: colors.surfaceAlt }]}>
                    <Clock size={11} color={colors.inkMuted} />
                    <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                      {activeArticle.reading_minutes} phút đọc
                    </Text>
                  </View>
                ) : null}
              </View>

              <Text style={[styles.modalTitle, { color: colors.ink }]}>
                {activeArticle?.title}
              </Text>

              {activeArticle?.source_name ? (
                <Text style={{ fontSize: 12.5, fontWeight: "700", color: colors.inkMuted }}>
                  Nguồn tham khảo: {activeArticle.source_name}
                </Text>
              ) : null}

              {activeArticle?.source_url ? (
                <BouncyPressable
                  onPress={() => void Linking.openURL(activeArticle.source_url)}
                  style={[styles.sourceBtn, { backgroundColor: colors.primarySoft }]}
                >
                  <ExternalLink size={14} color={colors.primary} />
                  <Text style={{ fontSize: 12.5, fontWeight: "800", color: colors.primary }}>
                    Mở trang nguồn tham khảo gốc
                  </Text>
                </BouncyPressable>
              ) : null}

              <View style={{ height: 1, backgroundColor: colors.border, marginVertical: 4 }} />

              <FormattedArticleText content={activeArticle?.body || ""} />

              <View
                style={{
                  marginTop: 14,
                  padding: 13,
                  borderRadius: 14,
                  backgroundColor: colors.surfaceAlt,
                }}
              >
                <Text style={{ fontSize: 12, color: colors.inkMuted, lineHeight: 18 }}>
                  Lưu ý tham khảo: Tài liệu nhằm cung cấp kiến thức chăm sóc sức khỏe tinh thần dựa trên nguồn
                  uy tín và không thay thế chẩn đoán hay điều trị y khoa chuyên sâu.
                </Text>
              </View>

              <BouncyPressable
                onPress={() => setActiveArticle(null)}
                style={[styles.readerBottomCloseBtn, { backgroundColor: colors.primary }]}
              >
                <Text style={{ fontSize: 14, fontWeight: "800", color: "#FFFFFF" }}>
                  Đóng bài viết
                </Text>
              </BouncyPressable>
            </View>
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 5,
  },
  searchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  originPill: {
    flex: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: "center",
  },
  catChip: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 999,
  },
  emptyCard: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 24,
    alignItems: "center",
    gap: 8,
  },
  card: {
    borderRadius: 20,
    borderWidth: 1,
    overflow: "hidden",
  },
  coverWrap: {
    width: "100%",
    height: 148,
    position: "relative",
    backgroundColor: "#E5EBE6",
  },
  coverImg: {
    width: "100%",
    height: "100%",
  },
  coverBadges: {
    position: "absolute",
    top: 10,
    left: 10,
    right: 10,
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  readingBadge: {
    position: "absolute",
    bottom: 8,
    right: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: "rgba(18,22,20,0.68)",
  },
  badge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
  },
  cardBody: {
    padding: 14,
    gap: 7,
  },
  title: { fontSize: 15, fontWeight: "800", lineHeight: 21 },
  excerpt: { fontSize: 13, lineHeight: 19 },
  footerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginTop: 2,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: "rgba(128,128,128,0.22)",
  },
  readerTopBar: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === "ios" ? 10 : 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  readerBackBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    minHeight: 38,
    paddingRight: 8,
  },
  readerCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  readerScrollContent: {
    paddingBottom: 44,
  },
  readerBodyWrap: {
    paddingHorizontal: 18,
    paddingTop: 16,
    gap: 10,
  },
  readerMetaPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  readerBottomCloseBtn: {
    marginTop: 12,
    height: 46,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  modalHeroWrap: {
    width: "100%",
    height: 196,
    position: "relative",
    backgroundColor: "#E5EBE6",
  },
  modalHeroImg: {
    width: "100%",
    height: "100%",
  },
  modalTitle: { fontSize: 19, fontWeight: "900", lineHeight: 26 },
  sourceBtn: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 12,
    marginTop: 2,
  },
});
