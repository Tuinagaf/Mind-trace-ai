import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  Brain,
  Calendar,
  ChevronLeft,
  ClipboardList,
  Clock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Trash2,
  Users,
} from "lucide-react-native";
import { api, resolveMediaUrl } from "@/api/client";
import { useTheme } from "@/theme/ThemeContext";
import { useToast } from "@/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "@/components/MotionPrimitives";

function fmtDateTime(iso?: string | null): string {
  if (!iso) return "Chưa có lịch";
  const d = new Date(iso);
  return d.toLocaleString("vi-VN", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function ProClientsScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast } = useToast();

  const [selectedClient, setSelectedClient] = useState<any>(null);
  const [noteText, setNoteText] = useState("");

  const clientsQ = useQuery({
    queryKey: ["pro-clients"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/clients");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const clientId = selectedClient?.user_id || selectedClient?.id;

  const detailQ = useQuery({
    queryKey: ["pro-client-detail", clientId],
    enabled: Boolean(clientId),
    queryFn: async () => api.get<any>(`/professionals/me/clients/${clientId}`),
  });

  const notesQ = useQuery({
    queryKey: ["pro-client-notes", clientId],
    enabled: Boolean(clientId),
    queryFn: async () => {
      const res = await api.get<any>(`/professionals/me/clients/${clientId}/notes`);
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const addNoteMut = useMutation({
    mutationFn: async () =>
      api.post(`/professionals/me/clients/${clientId}/notes`, {
        content: noteText.trim(),
        category: "clinical",
      }),
    onSuccess: () => {
      setNoteText("");
      qc.invalidateQueries({ queryKey: ["pro-client-notes", clientId] });
      showToast({ title: "Đã lưu ghi chú riêng tư", variant: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không lưu được ghi chú."),
  });

  const delNoteMut = useMutation({
    mutationFn: async (noteId: string) => api.delete(`/professionals/me/clients/notes/${noteId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pro-client-notes", clientId] }),
  });

  // CLIENT CLINICAL ANALYTICS DETAIL VIEW
  if (selectedClient) {
    const d = detailQ.data;
    const wm = d?.wellness_metrics || {};
    const nextApt = d?.next_appointment || selectedClient.next_appointment;
    const screenings: any[] = d?.shared_screenings || [];
    const insights: any[] = d?.shared_ai_insights || [];
    const moods: any[] = d?.daily_moods || [];
    const displayName = d?.display_name || selectedClient.display_name || "Khách hàng";
    const avatarUri = resolveMediaUrl(d?.avatar_url || selectedClient.avatar_url);

    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
        <View style={[styles.detailHeader, { backgroundColor: colors.card, borderBottomColor: colors.border }]}>
          <BouncyPressable
            onPress={() => setSelectedClient(null)}
            style={[styles.backBtn, { backgroundColor: colors.surfaceAlt }]}
          >
            <ChevronLeft size={20} color={colors.ink} />
          </BouncyPressable>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={styles.detailAvatar} />
          ) : (
            <View style={[styles.detailAvatar, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
              <Text style={{ fontWeight: "900", color: colors.primary }}>
                {displayName.charAt(0).toUpperCase()}
              </Text>
            </View>
          )}
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 17, fontWeight: "900", color: colors.ink }} numberOfLines={1}>
              {displayName}
            </Text>
            <Text style={{ fontSize: 11.5, color: colors.primary, fontWeight: "700" }}>
              Đã đồng ý chia sẻ tóm tắt cảm xúc
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {detailQ.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
          ) : (
            <>
              {/* UPCOMING APPOINTMENT BANNER */}
              <FadeSlideView>
                <View
                  style={[
                    styles.nextAptCard,
                    {
                      backgroundColor: nextApt ? colors.primarySoft : colors.surfaceAlt,
                      borderColor: nextApt ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Calendar size={18} color={nextApt ? colors.primary : colors.inkMuted} />
                    <Text
                      style={{
                        fontSize: 14,
                        fontWeight: "900",
                        color: nextApt ? colors.primary : colors.ink,
                        flex: 1,
                      }}
                    >
                      {nextApt ? "Lịch hẹn sắp tới với khách hàng này" : "Chưa có lịch hẹn sắp tới"}
                    </Text>
                  </View>

                  {nextApt ? (
                    <>
                      <Text style={{ fontSize: 16, fontWeight: "900", color: colors.ink }}>
                        {fmtDateTime(nextApt.scheduled_at)} •{" "}
                        {nextApt.format === "offline" ? "Trực tiếp" : "Trực tuyến"}
                      </Text>
                      {nextApt.reason_topic ? (
                        <Text style={{ fontSize: 13, color: colors.textSecondary }}>
                          Chủ đề: “{nextApt.reason_topic}”
                        </Text>
                      ) : null}
                      <BouncyPressable
                        onPress={() => router.push(`/consultation/${nextApt.id}` as any)}
                        style={[styles.chatJumpBtn, { backgroundColor: colors.primary }]}
                      >
                        <MessageSquare size={15} color="#FFFFFF" />
                        <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 13 }}>
                          Mở phòng Chat 1-1 buổi hẹn này
                        </Text>
                      </BouncyPressable>
                    </>
                  ) : (
                    <Text style={{ fontSize: 12.5, color: colors.inkMuted }}>
                      Đã hoàn tất {d?.completed_sessions ?? 0} buổi tham vấn trước đây.
                    </Text>
                  )}
                </View>
              </FadeSlideView>

              {/* 4-KPI CLINICAL METRICS GRID */}
              <FadeSlideView delay={40}>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <Activity size={17} color={colors.primary} />
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>
                      Chỉ số Sức khỏe Tinh thần (7–14 ngày)
                    </Text>
                  </View>

                  <View style={styles.kpiGrid}>
                    <View style={[styles.kpiTile, { backgroundColor: colors.primarySoft }]}>
                      <Text style={{ fontSize: 19, fontWeight: "900", color: colors.primary }}>
                        {wm.avg_mood_7d != null ? `${Number(wm.avg_mood_7d).toFixed(1)}/5` : "—"}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                        Cảm xúc TB 7N
                      </Text>
                    </View>
                    <View style={[styles.kpiTile, { backgroundColor: colors.warmSoft }]}>
                      <Text style={{ fontSize: 19, fontWeight: "900", color: colors.warm }}>
                        {wm.avg_stress_7d != null ? `${Number(wm.avg_stress_7d).toFixed(1)}/5` : "—"}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                        Căng thẳng TB
                      </Text>
                    </View>
                    <View style={[styles.kpiTile, { backgroundColor: colors.sunSoft }]}>
                      <Text style={{ fontSize: 19, fontWeight: "900", color: colors.sun }}>
                        {wm.avg_energy_7d != null ? `${Number(wm.avg_energy_7d).toFixed(1)}/5` : "—"}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                        Năng lượng TB
                      </Text>
                    </View>
                    <View style={[styles.kpiTile, { backgroundColor: colors.coolSoft }]}>
                      <Text style={{ fontSize: 19, fontWeight: "900", color: colors.cool }}>
                        {wm.completion_rate_pct != null ? `${wm.completion_rate_pct}%` : "—"}
                      </Text>
                      <Text style={{ fontSize: 11, fontWeight: "700", color: colors.inkMuted }}>
                        Hoàn thành Wellness
                      </Text>
                    </View>
                  </View>

                  {/* 7-day Mood Trend Mini Chart */}
                  {moods.length > 0 && (
                    <View style={styles.chartRow}>
                      {moods.slice(-7).map((m: any, i: number) => {
                        const score = Math.max(1, Math.min(5, Number(m.label ?? 3)));
                        return (
                          <View key={i} style={styles.chartCol}>
                            <View style={[styles.chartTrack, { backgroundColor: colors.surfaceAlt }]}>
                              <View
                                style={[
                                  styles.chartBar,
                                  {
                                    height: `${(score / 5) * 100}%`,
                                    backgroundColor: score >= 4 ? colors.primary : score === 3 ? colors.sun : colors.warm,
                                  },
                                ]}
                              />
                            </View>
                            <Text style={{ fontSize: 10, color: colors.inkMuted, fontWeight: "700" }}>
                              {m.day ? m.day.slice(-2) : `N${i + 1}`}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  )}
                </View>
              </FadeSlideView>

              {/* SCREENING HISTORY */}
              <FadeSlideView delay={80}>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <ClipboardList size={17} color={colors.cool} />
                    <Text style={[styles.cardTitle, { color: colors.ink }]}>
                      Kết quả Sàng lọc Tâm lý ({screenings.length})
                    </Text>
                  </View>
                  {screenings.length === 0 ? (
                    <Text style={{ fontSize: 13, color: colors.inkMuted }}>
                      Khách hàng chưa có kết quả sàng lọc gần đây.
                    </Text>
                  ) : (
                    screenings.slice(0, 4).map((s: any) => (
                      <View key={s.id} style={[styles.subCard, { backgroundColor: colors.surfaceAlt }]}>
                        <View style={styles.rowBetween}>
                          <Text style={{ fontWeight: "800", color: colors.ink, fontSize: 14 }}>
                            {s.questionnaire_code}
                          </Text>
                          <Text style={{ fontWeight: "900", color: colors.primary }}>
                            {s.score}/{s.max_score || "—"} • {s.severity_level || "Ổn định"}
                          </Text>
                        </View>
                        {s.interpretation ? (
                          <Text style={{ fontSize: 12.5, color: colors.textSecondary, marginTop: 3 }}>
                            {s.interpretation}
                          </Text>
                        ) : null}
                      </View>
                    ))
                  )}
                </View>
              </FadeSlideView>

              {/* AI INSIGHTS */}
              {insights.length > 0 && (
                <FadeSlideView delay={110}>
                  <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 7 }}>
                      <Brain size={17} color={colors.warm} />
                      <Text style={[styles.cardTitle, { color: colors.ink }]}>
                        Tóm tắt Xu hướng AI ({insights.length})
                      </Text>
                    </View>
                    {insights.slice(0, 3).map((ins: any) => (
                      <View key={ins.id} style={[styles.subCard, { backgroundColor: colors.warmSoft }]}>
                        <Text style={{ fontSize: 13.5, color: colors.ink, lineHeight: 20 }}>
                          {ins.summary || "Đã ghi nhận xu hướng cảm xúc."}
                        </Text>
                        {Array.isArray(ins.topics) && ins.topics.length > 0 && (
                          <Text style={{ fontSize: 11.5, fontWeight: "800", color: colors.warm, marginTop: 4 }}>
                            Chủ đề: {ins.topics.join(" • ")}
                          </Text>
                        )}
                      </View>
                    ))}
                  </View>
                </FadeSlideView>
              )}

              {/* ENCRYPTED PRIVATE CLINICAL NOTES */}
              <FadeSlideView delay={140}>
                <View style={[styles.card, { backgroundColor: colors.card, borderColor: colors.border }]}>
                  <Text style={[styles.cardTitle, { color: colors.ink }]}>
                    Ghi chú chuyên môn cá nhân (Mã hóa)
                  </Text>
                  <TextInput
                    value={noteText}
                    onChangeText={setNoteText}
                    placeholder="Ghi chú diễn biến, mục tiêu buổi tới..."
                    placeholderTextColor={colors.inkMuted}
                    multiline
                    style={[styles.input, { backgroundColor: colors.surfaceAlt, color: colors.ink }]}
                  />
                  <BouncyPressable
                    disabled={!noteText.trim() || addNoteMut.isPending}
                    onPress={() => addNoteMut.mutate()}
                    style={[
                      styles.primaryBtn,
                      { backgroundColor: noteText.trim() ? colors.primary : colors.border },
                    ]}
                  >
                    <Plus size={16} color="#FFFFFF" />
                    <Text style={{ color: "#FFFFFF", fontWeight: "800" }}>Thêm ghi chú</Text>
                  </BouncyPressable>

                  <View style={{ gap: 8 }}>
                    {(notesQ.data || []).map((n: any) => (
                      <View key={n.id} style={[styles.noteCard, { backgroundColor: colors.surfaceAlt }]}>
                        <Text style={{ flex: 1, color: colors.ink, fontSize: 13.5, lineHeight: 19 }}>
                          {n.content}
                        </Text>
                        <BouncyPressable onPress={() => delNoteMut.mutate(n.id)}>
                          <Trash2 size={15} color={colors.inkMuted} />
                        </BouncyPressable>
                      </View>
                    ))}
                  </View>
                </View>
              </FadeSlideView>
            </>
          )}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // CLIENTS LIST VIEW (RICH IDENTITY + UPCOMING APPOINTMENT PREVIEW)
  const clients: any[] = clientsQ.data || [];

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.canvas }]} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={clientsQ.isRefetching}
            onRefresh={() => {
              void clientsQ.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        <Text style={[styles.heading, { color: colors.ink }]}>Khách hàng & Phân tích</Text>
        <Text style={{ fontSize: 13, color: colors.inkMuted, marginTop: -6 }}>
          Nhấn vào khách hàng để xem chỉ số cảm xúc, sàng lọc & ngày lịch hẹn sắp tới
        </Text>

        {clientsQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 32 }} />
        ) : clients.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: colors.card, borderColor: colors.border }]}>
            <Users size={30} color={colors.inkMuted} />
            <Text style={{ color: colors.inkMuted, textAlign: "center", lineHeight: 20 }}>
              Chưa có khách hàng nào bật “Đồng ý chia sẻ tóm tắt”. Khi khách hàng cấp quyền, hồ sơ phân tích sẽ hiển thị đầy đủ tại đây.
            </Text>
          </View>
        ) : (
          clients.map((c: any, idx: number) => {
            const shortCode = String(c.user_id || c.id || "").slice(0, 6).toUpperCase();
            const cname = c.display_name || c.full_name || `Khách hàng #${shortCode || idx + 1}`;
            const av = resolveMediaUrl(c.avatar_url);
            return (
              <FadeSlideView key={c.user_id || c.id} delay={Math.min(idx * 40, 180)}>
                <BouncyPressable
                  onPress={() => setSelectedClient(c)}
                  style={[styles.clientCard, { backgroundColor: colors.card, borderColor: colors.border }]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    {av ? (
                      <Image source={{ uri: av }} style={styles.clientAvatar} />
                    ) : (
                      <View style={[styles.clientAvatar, { backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" }]}>
                        <Text style={{ color: colors.primary, fontWeight: "900", fontSize: 18 }}>
                          {cname.charAt(0).toUpperCase()}
                        </Text>
                      </View>
                    )}

                    <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                      <Text style={{ fontWeight: "900", color: colors.ink, fontSize: 16 }} numberOfLines={1}>
                        {cname}
                      </Text>
                      <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                        <ShieldCheck size={13} color={colors.primary} />
                        <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700", flex: 1 }}>
                          {c.completed_sessions ?? 0} buổi hoàn tất
                          {c.avg_mood_7d != null ? ` • Cảm xúc ${Number(c.avg_mood_7d).toFixed(1)}/5` : ""}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Upcoming appointment preview strip */}
                  <View
                    style={[
                      styles.aptStrip,
                      {
                        backgroundColor: c.next_appointment ? colors.primarySoft : colors.surfaceAlt,
                      },
                    ]}
                  >
                    <Clock size={13.5} color={c.next_appointment ? colors.primary : colors.inkMuted} />
                    <Text
                      style={{
                        flex: 1,
                        fontSize: 12.5,
                        fontWeight: "700",
                        color: c.next_appointment ? colors.primary : colors.inkMuted,
                      }}
                      numberOfLines={1}
                    >
                      {c.next_appointment
                        ? `Lịch sắp tới: ${fmtDateTime(c.next_appointment.scheduled_at)}`
                        : "Chưa có lịch hẹn sắp tới"}
                    </Text>
                    {c.latest_screening?.code ? (
                      <View style={[styles.scrPill, { backgroundColor: colors.card }]}>
                        <Text style={{ fontSize: 11, fontWeight: "800", color: colors.warm }}>
                          {c.latest_screening.code}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </BouncyPressable>
              </FadeSlideView>
            );
          })
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 118, gap: 12 },
  heading: { fontSize: 24, fontWeight: "900", letterSpacing: -0.4 },
  emptyCard: {
    padding: 24,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  clientCard: { padding: 15, borderRadius: 22, borderWidth: 1, gap: 11 },
  clientAvatar: { width: 50, height: 50, borderRadius: 20 },
  aptStrip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 12,
  },
  scrPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderBottomWidth: 1,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  detailAvatar: { width: 40, height: 40, borderRadius: 16 },
  nextAptCard: { padding: 16, borderRadius: 22, borderWidth: 1.5, gap: 8 },
  chatJumpBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    height: 44,
    borderRadius: 14,
    marginTop: 4,
  },
  card: { padding: 16, borderRadius: 22, borderWidth: 1, gap: 11 },
  cardTitle: { fontSize: 15.5, fontWeight: "800", flex: 1 },
  kpiGrid: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-between", rowGap: 8 },
  kpiTile: { width: "48.5%", padding: 13, borderRadius: 16, alignItems: "center", gap: 3 },
  chartRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-between",
    height: 82,
    gap: 8,
    paddingTop: 6,
  },
  chartCol: { flex: 1, alignItems: "center", gap: 5, height: "100%" },
  chartTrack: {
    flex: 1,
    width: "100%",
    maxWidth: 24,
    borderRadius: 999,
    justifyContent: "flex-end",
    overflow: "hidden",
  },
  chartBar: { width: "100%", borderRadius: 999 },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 8 },
  subCard: { padding: 12, borderRadius: 14 },
  input: { borderRadius: 14, padding: 12, minHeight: 74, textAlignVertical: "top", fontSize: 14 },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    height: 44,
    borderRadius: 14,
  },
  noteCard: { flexDirection: "row", alignItems: "flex-start", gap: 10, padding: 12, borderRadius: 14 },
});
