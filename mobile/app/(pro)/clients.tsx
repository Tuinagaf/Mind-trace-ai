import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, ChevronLeft, Plus, ShieldCheck, Trash2, Users } from "lucide-react-native";
import { api } from "../../src/api/client";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

export default function ProClientsScreen() {
  const { colors } = useTheme();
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
    queryFn: async () => {
      const res = await api.get<any>(`/professionals/me/clients/${clientId}`);
      return res;
    },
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
      showToast({ title: "Đã lưu ghi chú riêng tư", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không lưu được ghi chú."),
  });

  const delNoteMut = useMutation({
    mutationFn: async (noteId: string) => api.delete(`/professionals/me/clients/notes/${noteId}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["pro-client-notes", clientId] }),
  });

  if (selectedClient) {
    const d = detailQ.data;
    return (
      <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
        <View style={[styles.detailHeader, { borderBottomColor: colors.border }]}>
          <BouncyPressable
            onPress={() => setSelectedClient(null)}
            style={[styles.backBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <ChevronLeft size={20} color={colors.text} />
          </BouncyPressable>
          <View style={{ flex: 1 }}>
            <Text style={{ fontSize: 18, fontWeight: "800", color: colors.text }}>
              {selectedClient.display_name || selectedClient.full_name || "Khách hàng"}
            </Text>
            <Text style={{ fontSize: 12, color: colors.primary, fontWeight: "700" }}>
              Đã đồng ý chia sẻ tóm tắt cảm xúc
            </Text>
          </View>
        </View>

        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          {detailQ.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
          ) : d ? (
            <>
              {/* Metrics Overview */}
              <FadeSlideView delay={0}>
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                    <Activity size={18} color={colors.primary} />
                    <Text style={[styles.cardTitle, { color: colors.text }]}>
                      Chỉ số Cảm xúc & Sàng lọc
                    </Text>
                  </View>

                  <View style={styles.kpiRow}>
                    <View style={[styles.kpiBox, { backgroundColor: colors.surfaceAlt }]}>
                      <Text style={{ fontSize: 20, fontWeight: "900", color: colors.primary }}>
                        {d.mood_avg_7d != null ? Number(d.mood_avg_7d).toFixed(1) : "—"}/5
                      </Text>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                        Cảm xúc TB 7 ngày
                      </Text>
                    </View>
                    <View style={[styles.kpiBox, { backgroundColor: colors.surfaceAlt }]}>
                      <Text style={{ fontSize: 20, fontWeight: "900", color: colors.accent }}>
                        {d.latest_screening?.total_score ?? "—"}
                      </Text>
                      <Text style={{ fontSize: 11.5, color: colors.textMuted }}>
                        {d.latest_screening?.questionnaire_code || "Sàng lọc gần nhất"}
                      </Text>
                    </View>
                  </View>

                  {d.latest_screening?.severity_band ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                      Mức độ sàng lọc gần nhất:{" "}
                      <Text style={{ fontWeight: "800", color: colors.text }}>
                        {d.latest_screening.severity_band}
                      </Text>
                    </Text>
                  ) : null}

                  {d.ai_summary || d.wellness_summary ? (
                    <View style={[styles.summaryBox, { backgroundColor: colors.primarySoft }]}>
                      <Text style={{ fontSize: 12, fontWeight: "800", color: colors.primary }}>
                        Tóm tắt xu hướng AI (được phép chia sẻ):
                      </Text>
                      <Text style={{ color: colors.text, fontSize: 13.5, marginTop: 4, lineHeight: 20 }}>
                        {d.ai_summary || d.wellness_summary}
                      </Text>
                    </View>
                  ) : null}
                </View>
              </FadeSlideView>

              {/* Encrypted Clinical Notes */}
              <FadeSlideView delay={70}>
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.cardTitle, { color: colors.text }]}>
                    Ghi chú theo dõi cá nhân (Mã hóa)
                  </Text>
                  <TextInput
                    value={noteText}
                    onChangeText={setNoteText}
                    placeholder="Ghi chú tiến triển hoặc lưu ý cho buổi gặp tiếp theo..."
                    placeholderTextColor={colors.textMuted}
                    multiline
                    style={[
                      styles.input,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderColor: colors.border,
                        color: colors.text,
                      },
                    ]}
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

                  <View style={{ gap: 8, marginTop: 8 }}>
                    {(notesQ.data || []).map((n: any) => (
                      <View
                        key={n.id}
                        style={[
                          styles.noteCard,
                          { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
                        ]}
                      >
                        <Text style={{ flex: 1, color: colors.text, fontSize: 13.5, lineHeight: 19 }}>
                          {n.content}
                        </Text>
                        <BouncyPressable onPress={() => delNoteMut.mutate(n.id)}>
                          <Trash2 size={15} color={colors.textMuted} />
                        </BouncyPressable>
                      </View>
                    ))}
                  </View>
                </View>
              </FadeSlideView>
            </>
          ) : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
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
        <Text style={[styles.heading, { color: colors.text }]}>Khách hàng & Phân tích</Text>
        <Text style={[styles.sub, { color: colors.textMuted }]}>
          Danh sách khách hàng đã cấp quyền chia sẻ dữ liệu cảm xúc cho bạn
        </Text>

        {clientsQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
        ) : (clientsQ.data || []).length === 0 ? (
          <View style={styles.emptyWrap}>
            <Users size={30} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, marginTop: 8, textAlign: "center" }}>
              Chưa có khách hàng nào bật “Đồng ý chia sẻ tóm tắt”. Khi khách hàng bật trên lịch hẹn, hồ sơ phân tích sẽ xuất hiện ngay tại đây.
            </Text>
          </View>
        ) : (
          (clientsQ.data || []).map((c: any, idx: number) => (
            <FadeSlideView key={c.user_id || c.id} delay={idx * 45}>
              <BouncyPressable
                onPress={() => setSelectedClient(c)}
                style={[
                  styles.clientCard,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 17 }}>
                    {(c.display_name || c.full_name || "K")[0].toUpperCase()}
                  </Text>
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={{ fontWeight: "800", color: colors.text, fontSize: 15.5 }}>
                    {c.display_name || c.full_name || "Khách hàng"}
                  </Text>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 4, marginTop: 3 }}>
                    <ShieldCheck size={13} color={colors.primary} />
                    <Text style={{ color: colors.primary, fontSize: 12, fontWeight: "700" }}>
                      Đã cấp quyền xem tóm tắt & chỉ số
                    </Text>
                  </View>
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
  scroll: { padding: 16, paddingBottom: 120, gap: 12 },
  heading: { fontSize: 22, fontWeight: "800" },
  sub: { fontSize: 13, marginTop: -6 },
  emptyWrap: { alignItems: "center", paddingTop: 56, paddingHorizontal: 20 },
  clientCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 15,
    borderRadius: 20,
    borderWidth: 1,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 17,
    alignItems: "center",
    justifyContent: "center",
  },
  detailHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  card: { padding: 16, borderRadius: 20, borderWidth: 1, gap: 10 },
  cardTitle: { fontSize: 15.5, fontWeight: "800" },
  kpiRow: { flexDirection: "row", gap: 10 },
  kpiBox: { flex: 1, padding: 14, borderRadius: 16, alignItems: "center", gap: 3 },
  summaryBox: { padding: 13, borderRadius: 14 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    minHeight: 72,
    textAlignVertical: "top",
    fontSize: 14,
  },
  primaryBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderRadius: 14,
  },
  noteCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 10,
    padding: 12,
    borderRadius: 14,
    borderWidth: 1,
  },
});
