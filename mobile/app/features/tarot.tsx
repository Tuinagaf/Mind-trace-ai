import React, { useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Animated,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Sparkles } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";
import { TarotCardArtwork } from "../../src/components/TarotCardArtwork";

export default function TarotScreen() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const { showToast } = useToast();
  const flipAnim = useRef(new Animated.Value(0)).current;
  const [drawnCard, setDrawnCard] = useState<any>(null);

  const statusQ = useQuery({
    queryKey: ["tarot-daily-status"],
    queryFn: async () => {
      const res = await api.get<any>("/tarot/daily/status");
      return res;
    },
  });

  const historyQ = useQuery({
    queryKey: ["tarot-history"],
    queryFn: async () => {
      const res = await api.get<any>("/tarot/history");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const drawMut = useMutation({
    mutationFn: async () => {
      const res = await api.post<any>("/tarot/daily/draw", {});
      return res;
    },
    onSuccess: (data) => {
      setDrawnCard(data);
      Animated.spring(flipAnim, {
        toValue: 1,
        tension: 40,
        friction: 7,
        useNativeDriver: true,
      }).start();
      qc.invalidateQueries({ queryKey: ["tarot-daily-status"] });
      qc.invalidateQueries({ queryKey: ["tarot-history"] });
      showToast({ title: "Thông điệp Tarot hôm nay đã mở!", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Thông báo", e?.message || "Bạn đã rút lá bài hôm nay rồi."),
  });

  const card =
    drawnCard?.card ||
    statusQ.data?.last_card ||
    statusQ.data?.today_card ||
    statusQ.data?.reading ||
    null;
  const remainingDraws =
    drawnCard?.remaining_draws !== undefined
      ? drawnCard.remaining_draws
      : statusQ.data?.remaining_draws;
  const isVip = Boolean(drawnCard?.is_vip ?? statusQ.data?.is_vip);
  const scaleInterpolate = flipAnim.interpolate({
    inputRange: [0, 0.5, 1],
    outputRange: [1, 0.94, 1],
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Tarot Tự Chiêm Nghiệm (78 Lá)"
        subtitle="Chiêm nghiệm tâm lý nhẹ nhàng mỗi ngày"
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <FadeSlideView delay={0}>
          <Animated.View
            style={[
              styles.tarotCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.primary,
                transform: [{ scale: scaleInterpolate }],
              },
            ]}
          >
            {card ? (
              <>
                <TarotCardArtwork card={card} />
                <Text style={[styles.cardBadge, { color: colors.primary, marginTop: 4 }]}>
                  {card.is_reversed ? "LÁ BÀI NGƯỢC • NHÌN LẠI BÊN TRONG" : "LÁ BÀI HÔM NAY"}
                </Text>
                <Text style={[styles.cardName, { color: colors.text }]}>
                  {card.name_vi || card.card_name_vi || card.card_name || card.name || "Thông điệp Bình an"}
                </Text>
                <Text style={[styles.cardMeaning, { color: colors.textSecondary }]}>
                  {(card.is_reversed && card.meaning_reversed) ||
                    card.meaning_upright ||
                    card.meaning_vi ||
                    card.message_vi ||
                    card.interpretation ||
                    "Hãy dành 5 phút hít thở chậm và lắng nghe nhu cầu thật sự của bản thân hôm nay."}
                </Text>
                {card.reflection_question_vi || card.reflection_prompt ? (
                  <View
                    style={[styles.promptBox, { backgroundColor: colors.surfaceAlt }]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                      Câu hỏi chiêm nghiệm:
                    </Text>
                    <Text style={{ color: colors.text, fontSize: 13.5, marginTop: 4, lineHeight: 20 }}>
                      {card.reflection_question_vi || card.reflection_prompt}
                    </Text>
                  </View>
                ) : null}
                {(isVip || remainingDraws === null || Number(remainingDraws) > 0) ? (
                  <BouncyPressable
                    disabled={drawMut.isPending}
                    onPress={() => drawMut.mutate()}
                    style={[styles.drawBtn, { backgroundColor: colors.primary }]}
                  >
                    {drawMut.isPending ? (
                      <ActivityIndicator color="#FFFFFF" />
                    ) : (
                      <Text style={styles.drawBtnText}>Rút lá bài khác ✨</Text>
                    )}
                  </BouncyPressable>
                ) : null}
              </>
            ) : (
              <>
                <TarotCardArtwork card={null} />
                <Text style={[styles.cardName, { color: colors.text }]}>
                  Rút lá bài chiêm nghiệm hôm nay
                </Text>
                <Text style={[styles.cardMeaning, { color: colors.textSecondary }]}>
                  Hít một hơi thật sâu, nghĩ về điều bạn muốn buông nhẹ hôm nay rồi chạm để lật 1 trong 78 lá bài.
                </Text>
                <BouncyPressable
                  disabled={drawMut.isPending}
                  onPress={() => drawMut.mutate()}
                  style={[styles.drawBtn, { backgroundColor: colors.primary }]}
                >
                  {drawMut.isPending ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.drawBtnText}>Lật lá bài ngay ✨</Text>
                  )}
                </BouncyPressable>
              </>
            )}
          </Animated.View>
        </FadeSlideView>

        <Text style={[styles.disclaimer, { color: colors.textMuted }]}>
          Tarot là công cụ gợi mở suy ngẫm nội tâm, không mang tính tiên tri hay chẩn đoán y khoa.
        </Text>

        {(historyQ.data || []).length > 0 ? (
          <View style={{ gap: 10 }}>
            <Text style={[styles.secHead, { color: colors.text }]}>Lịch sử gần đây</Text>
            {(historyQ.data || []).slice(0, 7).map((item: any, idx: number) => {
              const firstCard = Array.isArray(item.cards) && item.cards.length > 0 ? item.cards[0] : null;
              return (
                <View
                  key={item.id || idx}
                  style={[
                    styles.histCard,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={{ fontWeight: "800", color: colors.text }}>
                    {firstCard?.name_vi || item.card_name_vi || item.card_name || "Lá bài chiêm nghiệm"}
                  </Text>
                  <Text
                    style={{ color: colors.textSecondary, fontSize: 13, marginTop: 4 }}
                    numberOfLines={2}
                  >
                    {firstCard?.meaning_upright || item.reflection_guidance || item.meaning_vi || item.interpretation || ""}
                  </Text>
                </View>
              );
            })}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, gap: 14, paddingBottom: 40 },
  tarotCard: {
    padding: 24,
    borderRadius: 28,
    borderWidth: 1.5,
    alignItems: "center",
    gap: 10,
  },
  orb: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  cardBadge: { fontSize: 11.5, fontWeight: "800", letterSpacing: 1 },
  cardName: { fontSize: 21, fontWeight: "800", textAlign: "center" },
  cardMeaning: { fontSize: 14.5, lineHeight: 22, textAlign: "center" },
  promptBox: { width: "100%", padding: 14, borderRadius: 16, marginTop: 6 },
  drawBtn: { paddingHorizontal: 26, paddingVertical: 14, borderRadius: 16, marginTop: 8 },
  drawBtnText: { color: "#FFFFFF", fontWeight: "800", fontSize: 15 },
  disclaimer: { fontSize: 12, textAlign: "center", lineHeight: 18 },
  secHead: { fontSize: 15.5, fontWeight: "800", marginTop: 6 },
  histCard: { padding: 14, borderRadius: 16, borderWidth: 1 },
});
