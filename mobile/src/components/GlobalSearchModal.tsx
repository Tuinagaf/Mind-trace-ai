import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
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
import * as Haptics from "expo-haptics";
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  HeartHandshake,
  NotebookPen,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react-native";
import { api } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { BouncyPressable } from "@/components/MotionPrimitives";

type SearchType = "features" | "experts" | "exercises" | "knowledge" | "community" | "journals";

interface SearchItem {
  id: string;
  type: SearchType;
  title: string;
  subtitle: string;
  badge?: string | null;
  web_route: string;
  mobile_route?: string | null;
}

interface SearchPayload {
  query: string;
  total: number;
  is_suggestions: boolean;
  groups: Record<SearchType, SearchItem[]>;
  items: SearchItem[];
}

const FILTER_CHIPS: Array<{ key: "all" | SearchType; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "experts", label: "Chuyên gia" },
  { key: "exercises", label: "Bài tập" },
  { key: "knowledge", label: "Kiến thức" },
  { key: "community", label: "Cộng đồng" },
  { key: "journals", label: "Nhật ký" },
  { key: "features", label: "Tính năng" },
];

const GROUP_ORDER: SearchType[] = [
  "experts",
  "exercises",
  "knowledge",
  "community",
  "journals",
  "features",
];

const GROUP_LABELS: Record<SearchType, string> = {
  features: "Tính năng & Công cụ",
  experts: "Chuyên gia Tâm lý",
  exercises: "Bài tập Lộ trình",
  knowledge: "Thư viện Kiến thức",
  community: "Cộng đồng Chia sẻ",
  journals: "Nhật ký Riêng tư",
};

function renderTypeIcon(type: SearchType, color: string) {
  switch (type) {
    case "experts":
      return <HeartHandshake size={16} color={color} />;
    case "exercises":
      return <Sparkles size={16} color={color} />;
    case "knowledge":
      return <BookOpen size={16} color={color} />;
    case "community":
      return <Users size={16} color={color} />;
    case "journals":
      return <NotebookPen size={16} color={color} />;
    default:
      return <Compass size={16} color={color} />;
  }
}

export function GlobalSearchModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const router = useRouter();
  const inputRef = useRef<any>(null);
  const reqSeqRef = useRef(0);

  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | SearchType>("all");
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<SearchPayload | null>(null);

  useEffect(() => {
    if (!visible) return;
    const t = setTimeout(() => inputRef.current?.focus(), 140);
    return () => clearTimeout(t);
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const seq = ++reqSeqRef.current;
    const delay = query.trim() ? 220 : 0;
    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (query.trim()) params.set("q", query.trim());
        if (filter !== "all") params.set("types", filter);
        params.set("limit", filter === "all" ? "4" : "10");
        const data = await api.get<SearchPayload>(`/search?${params.toString()}`);
        if (seq === reqSeqRef.current) {
          setResult(data);
        }
      } catch {
        if (seq === reqSeqRef.current) {
          setResult(null);
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    }, delay);
    return () => clearTimeout(timer);
  }, [visible, query, filter]);

  const handleSelect = (item: SearchItem) => {
    void Haptics.selectionAsync().catch(() => {});
    onClose();
    setQuery("");
    if (item.mobile_route) {
      router.push(item.mobile_route as any);
    }
  };

  const groupsToRender = GROUP_ORDER.map((typeKey) => ({
    type: typeKey,
    items: (result?.groups?.[typeKey] || []).filter((it) => Boolean(it.mobile_route)),
  })).filter((g) => g.items.length > 0);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle={Platform.OS === "ios" ? "pageSheet" : "fullScreen"}
      onRequestClose={onClose}
    >
      <SafeAreaView style={{ flex: 1, backgroundColor: colors.canvas }} edges={["top", "bottom"]}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === "ios" ? "padding" : "height"}
        >
          {/* Search Input Header */}
          <View
            style={[
              styles.header,
              { borderBottomColor: colors.border, backgroundColor: colors.card },
            ]}
          >
            <View
              style={[
                styles.inputWrap,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              ]}
            >
              {loading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Search size={17} color={colors.inkMuted} />
              )}
              <TextInput
                ref={inputRef}
                value={query}
                onChangeText={setQuery}
                placeholder="Tìm chuyên gia, bài tập, nhật ký, kiến thức..."
                placeholderTextColor={colors.inkMuted}
                returnKeyType="search"
                style={[styles.input, { color: colors.ink }]}
              />
              {query.length > 0 && (
                <Pressable onPress={() => setQuery("")} hitSlop={8}>
                  <X size={16} color={colors.inkMuted} />
                </Pressable>
              )}
            </View>
            <Pressable onPress={onClose} hitSlop={8} style={{ paddingVertical: 8, paddingLeft: 4 }}>
              <Text style={{ fontSize: 14.5, fontWeight: "800", color: colors.primary }}>Đóng</Text>
            </Pressable>
          </View>

          {/* Filter Pills */}
          <View style={{ backgroundColor: colors.card, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={{ paddingHorizontal: 14, paddingVertical: 10, gap: 7 }}
            >
              {FILTER_CHIPS.map((c) => {
                const active = filter === c.key;
                return (
                  <BouncyPressable
                    key={c.key}
                    onPress={() => setFilter(c.key)}
                    style={[
                      styles.chip,
                      {
                        backgroundColor: active ? colors.primary : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Text
                      style={{
                        fontSize: 12.5,
                        fontWeight: "800",
                        color: active ? "#FFFFFF" : colors.inkMuted,
                      }}
                    >
                      {c.label}
                    </Text>
                  </BouncyPressable>
                );
              })}
            </ScrollView>
          </View>

          {/* Results Body */}
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={{ padding: 16, paddingBottom: 40, gap: 16 }}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="interactive"
            showsVerticalScrollIndicator={false}
          >
            {loading && !result ? (
              <View style={{ paddingVertical: 40, alignItems: "center", gap: 8 }}>
                <ActivityIndicator color={colors.primary} />
                <Text style={{ fontSize: 13, color: colors.inkMuted }}>
                  Đang tìm kiếm trên toàn hệ thống...
                </Text>
              </View>
            ) : groupsToRender.length === 0 ? (
              <View style={{ paddingVertical: 44, alignItems: "center", gap: 6 }}>
                <Search size={28} color={colors.inkMuted} />
                <Text style={{ fontSize: 15, fontWeight: "800", color: colors.ink }}>
                  Không tìm thấy kết quả phù hợp
                </Text>
                <Text style={{ fontSize: 12.5, color: colors.inkMuted, textAlign: "center", lineHeight: 18 }}>
                  Thử tìm: chuyên gia, hít thở, DASS-21, giấc ngủ, lo âu hoặc nhật ký...
                </Text>
              </View>
            ) : (
              groupsToRender.map((grp) => (
                <View key={grp.type} style={{ gap: 8 }}>
                  <Text
                    style={{
                      fontSize: 11.5,
                      fontWeight: "900",
                      color: colors.inkMuted,
                      letterSpacing: 0.4,
                      textTransform: "uppercase",
                    }}
                  >
                    {result?.is_suggestions ? "Truy cập nhanh" : GROUP_LABELS[grp.type]}
                  </Text>
                  <View style={{ gap: 8 }}>
                    {grp.items.map((item) => (
                      <BouncyPressable
                        key={`${item.type}-${item.id}`}
                        onPress={() => handleSelect(item)}
                        style={[
                          styles.resultCard,
                          { backgroundColor: colors.card, borderColor: colors.border },
                        ]}
                      >
                        <View style={[styles.iconBox, { backgroundColor: colors.primarySoft }]}>
                          {renderTypeIcon(item.type, colors.primary)}
                        </View>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <View style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                            <Text
                              style={{ fontSize: 14, fontWeight: "800", color: colors.ink, flexShrink: 1 }}
                              numberOfLines={1}
                            >
                              {item.title}
                            </Text>
                            {item.badge ? (
                              <View
                                style={{
                                  paddingHorizontal: 7,
                                  paddingVertical: 2,
                                  borderRadius: 999,
                                  backgroundColor: colors.surfaceAlt,
                                }}
                              >
                                <Text style={{ fontSize: 10.5, fontWeight: "700", color: colors.inkMuted }}>
                                  {item.badge}
                                </Text>
                              </View>
                            ) : null}
                          </View>
                          {item.subtitle ? (
                            <Text
                              style={{ fontSize: 12, color: colors.inkMuted, lineHeight: 17 }}
                              numberOfLines={1}
                            >
                              {item.subtitle}
                            </Text>
                          ) : null}
                        </View>
                        <ArrowUpRight size={15} color={colors.inkMuted} />
                      </BouncyPressable>
                    ))}
                  </View>
                </View>
              ))
            )}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  inputWrap: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    height: 44,
    borderRadius: 15,
    borderWidth: 1,
  },
  input: {
    flex: 1,
    fontSize: 14,
    fontWeight: "600",
    paddingVertical: 0,
  },
  chip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 999,
  },
  resultCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 11,
    padding: 12,
    borderRadius: 16,
    borderWidth: 1,
  },
  iconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
});
