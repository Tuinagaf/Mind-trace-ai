import React from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bell, CheckCheck } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { ScreenHeader } from "../../src/components/ScreenHeader";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

function mapActionToMobileRoute(actionUrl?: string): string {
  if (!actionUrl) return "/(user)";
  if (actionUrl.includes("/messages")) return "/(user)/messages";
  if (actionUrl.includes("/expert") || actionUrl.includes("/appointments")) return "/(user)/experts";
  if (actionUrl.includes("/community")) return "/(user)/explore";
  if (actionUrl.includes("/wellness")) return "/(user)/explore";
  if (actionUrl.includes("/professional")) return "/(pro)";
  return "/(user)";
}

export default function NotificationsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();

  const listQ = useQuery({
    queryKey: ["notifications-list"],
    queryFn: async () => {
      const res = await api.get<any>("/notifications?limit=50");
      return res?.items || (Array.isArray(res) ? res : []);
    },
  });

  const markReadMut = useMutation({
    mutationFn: async (id: string) => api.patch(`/notifications/${id}/read`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications-list"] }),
  });

  const readAllMut = useMutation({
    mutationFn: async () => api.post("/notifications/read-all", {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["notifications-list"] }),
  });

  const items = listQ.data || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScreenHeader
        title="Thông báo"
        subtitle="Đồng bộ giữa Người dùng & Chuyên gia"
        right={
          <BouncyPressable
            onPress={() => readAllMut.mutate()}
            style={[styles.readAllBtn, { backgroundColor: colors.primarySoft }]}
          >
            <CheckCheck size={16} color={colors.primary} />
          </BouncyPressable>
        }
      />

      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        {listQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : items.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Bell size={30} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, marginTop: 8 }}>
              Hiện bạn chưa có thông báo mới.
            </Text>
          </View>
        ) : (
          items.map((n: any, idx: number) => (
            <FadeSlideView key={n.id} delay={Math.min(idx * 35, 200)}>
              <BouncyPressable
                onPress={() => {
                  if (!n.is_read) markReadMut.mutate(n.id);
                  router.push(mapActionToMobileRoute(n.action_url) as any);
                }}
                style={[
                  styles.card,
                  {
                    backgroundColor: n.is_read ? colors.surface : colors.primarySoft,
                    borderColor: n.is_read ? colors.border : colors.primary,
                  },
                ]}
              >
                <View style={styles.rowBetween}>
                  <Text
                    style={{
                      fontWeight: "800",
                      color: colors.text,
                      fontSize: 14.5,
                      flex: 1,
                    }}
                  >
                    {n.title}
                  </Text>
                  {!n.is_read ? (
                    <View style={[styles.dot, { backgroundColor: colors.primary }]} />
                  ) : null}
                </View>
                <Text style={{ color: colors.textSecondary, fontSize: 13.5, lineHeight: 19 }}>
                  {n.message}
                </Text>
                <View style={[styles.rowBetween, { gap: 8 }]}>
                  <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700", flex: 1 }} numberOfLines={1}>
                    {n.action_label || "Xem chi tiết →"}
                  </Text>
                  <Text style={{ color: colors.textMuted, fontSize: 11, flexShrink: 0 }}>
                    {n.created_at ? new Date(n.created_at).toLocaleString("vi-VN") : ""}
                  </Text>
                </View>
              </BouncyPressable>
            </FadeSlideView>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  readAllBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: "center",
    justifyContent: "center",
  },
  scroll: { padding: 16, gap: 10, paddingBottom: 36 },
  card: { padding: 15, borderRadius: 18, borderWidth: 1, gap: 6 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  dot: { width: 9, height: 9, borderRadius: 5 },
  emptyWrap: { alignItems: "center", paddingTop: 56 },
});
