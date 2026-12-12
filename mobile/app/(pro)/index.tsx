import React, { useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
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
  ArrowLeftRight,
  Bell,
  Calendar,
  Check,
  CheckCircle2,
  FileEdit,
  MessageSquare,
  X,
} from "lucide-react-native";
import { api } from "../../src/api/client";
import { useAuth } from "../../src/auth/AuthContext";
import { useTheme } from "../../src/theme/ThemeContext";
import { useToast } from "../../src/components/ToastContext";
import { BouncyPressable, FadeSlideView } from "../../src/components/MotionPrimitives";

const STATUS_VI: Record<string, string> = {
  requested: "Chờ xác nhận",
  pending: "Chờ xác nhận",
  confirmed: "Đã xác nhận",
  completed: "Đã hoàn tất",
  cancelled: "Đã hủy",
  declined: "Đã từ chối",
};

export default function ProAgendaScreen() {
  const { colors } = useTheme();
  const { user, setSpace } = useAuth();
  const router = useRouter();
  const qc = useQueryClient();
  const { showToast, unreadCount } = useToast();

  const [filter, setFilter] = useState<"active" | "completed" | "all">("active");
  const [noteAppt, setNoteAppt] = useState<any>(null);
  const [summaryShareable, setSummaryShareable] = useState("");
  const [privateNotes, setPrivateNotes] = useState("");
  const [followUp, setFollowUp] = useState("");

  const apptsQ = useQuery({
    queryKey: ["pro-appointments"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/appointments?limit=100");
      return Array.isArray(res) ? res : res?.items || [];
    },
  });

  const statsQ = useQuery({
    queryKey: ["pro-stats"],
    queryFn: async () => {
      const res = await api.get<any>("/professionals/me/stats");
      return res;
    },
  });

  const actionMut = useMutation({
    mutationFn: async ({
      id,
      action,
    }: {
      id: string;
      action: "accept" | "decline" | "complete" | "cancel";
    }) => {
      const body =
        action === "accept"
          ? { location_text: "Phòng tham vấn trực tuyến Mind Trace" }
          : action === "decline"
          ? { reason: "Khung giờ này hiện không phù hợp, vui lòng chọn khung giờ khác." }
          : {};
      return api.post(`/professionals/me/appointments/${id}/${action}`, body);
    },
    onSuccess: (_, vars) => {
      qc.invalidateQueries({ queryKey: ["pro-appointments"] });
      qc.invalidateQueries({ queryKey: ["pro-stats"] });
      const label =
        vars.action === "accept"
          ? "Đã xác nhận lịch hẹn"
          : vars.action === "complete"
          ? "Đã hoàn tất buổi tham vấn"
          : "Đã cập nhật trạng thái lịch";
      showToast({ title: label, tone: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không thể cập nhật lịch hẹn."),
  });

  const saveNotesMut = useMutation({
    mutationFn: async () => {
      return api.post(`/professionals/me/appointments/${noteAppt.id}/notes`, {
        summary_shareable: summaryShareable.trim() || undefined,
        private_notes: privateNotes.trim() || undefined,
        follow_up_plan: followUp.trim() || undefined,
      });
    },
    onSuccess: () => {
      setNoteAppt(null);
      qc.invalidateQueries({ queryKey: ["pro-appointments"] });
      showToast({ title: "Đã lưu tóm tắt & ghi chú mã hóa", tone: "success" });
    },
    onError: (e: any) => Alert.alert("Lỗi", e?.message || "Không lưu được ghi chú."),
  });

  const openNotesModal = async (appt: any) => {
    setNoteAppt(appt);
    setSummaryShareable("");
    setPrivateNotes("");
    setFollowUp("");
    try {
      const res = await api.get<any>(`/professionals/me/appointments/${appt.id}/notes`);
      if (res) {
        setSummaryShareable(res.summary_shareable || "");
        setPrivateNotes(res.private_notes || "");
        setFollowUp(res.follow_up_plan || "");
      }
    } catch {
      // No notes yet
    }
  };

  const allAppts: any[] = apptsQ.data || [];
  const filtered = allAppts.filter((a) => {
    if (filter === "active") return ["requested", "pending", "confirmed"].includes(a.status);
    if (filter === "completed") return a.status === "completed";
    return true;
  });

  return (
    <SafeAreaView style={[styles.safe, { backgroundColor: colors.bg }]}>
      <ScrollView
        contentContainerStyle={styles.scroll}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={apptsQ.isRefetching}
            onRefresh={() => {
              apptsQ.refetch();
              statsQ.refetch();
            }}
            tintColor={colors.primary}
          />
        }
      >
        {/* Top Bar with Mode Switcher & Synced Bell */}
        <View style={styles.topBar}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.badgeLabel, { color: colors.primary }]}>
              KHÔNG GIAN CHUYÊN GIA
            </Text>
            <Text style={[styles.heading, { color: colors.text }]} numberOfLines={1}>
              {user?.fullName || "Chuyên gia"}
            </Text>
          </View>

          <BouncyPressable
            onPress={() => {
              setSpace("user");
              router.replace("/(user)");
            }}
            style={[styles.switchPill, { backgroundColor: colors.primarySoft }]}
          >
            <ArrowLeftRight size={14} color={colors.primary} />
            <Text style={{ color: colors.primary, fontWeight: "800", fontSize: 12 }}>
              Người dùng
            </Text>
          </BouncyPressable>

          <BouncyPressable
            onPress={() => router.push("/features/notifications")}
            style={[
              styles.bellBtn,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <Bell size={18} color={colors.text} />
            {unreadCount > 0 ? (
              <View style={[styles.bellDot, { backgroundColor: colors.danger }]}>
                <Text style={styles.bellDotText}>{unreadCount > 9 ? "9+" : unreadCount}</Text>
              </View>
            ) : null}
          </BouncyPressable>
        </View>

        {/* Stats Strip */}
        <FadeSlideView delay={0}>
          <View style={styles.statsRow}>
            {[
              {
                label: "Chờ duyệt",
                val:
                  statsQ.data?.pending_appointments ??
                  allAppts.filter((a) => ["requested", "pending"].includes(a.status)).length,
              },
              {
                label: "Đã xác nhận",
                val:
                  statsQ.data?.confirmed_appointments ??
                  allAppts.filter((a) => a.status === "confirmed").length,
              },
              {
                label: "Hoàn tất",
                val:
                  statsQ.data?.completed_appointments ??
                  allAppts.filter((a) => a.status === "completed").length,
              },
            ].map((s) => (
              <View
                key={s.label}
                style={[
                  styles.statBox,
                  { backgroundColor: colors.surface, borderColor: colors.border },
                ]}
              >
                <Text style={[styles.statVal, { color: colors.primary }]}>{s.val}</Text>
                <Text style={[styles.statLbl, { color: colors.textMuted }]}>{s.label}</Text>
              </View>
            ))}
          </View>
        </FadeSlideView>

        {/* Filter Segment */}
        <View style={[styles.segRow, { backgroundColor: colors.surfaceAlt }]}>
          {(
            [
              { k: "active", label: "Sắp tới" },
              { k: "completed", label: "Hoàn tất" },
              { k: "all", label: "Tất cả" },
            ] as const
          ).map((s) => (
            <BouncyPressable
              key={s.k}
              onPress={() => setFilter(s.k)}
              style={[styles.segBtn, filter === s.k && { backgroundColor: colors.surface }]}
            >
              <Text
                style={{
                  fontWeight: "700",
                  fontSize: 13,
                  color: filter === s.k ? colors.primary : colors.textMuted,
                }}
              >
                {s.label}
              </Text>
            </BouncyPressable>
          ))}
        </View>

        {/* Appointments List */}
        {apptsQ.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 28 }} />
        ) : filtered.length === 0 ? (
          <View style={styles.emptyWrap}>
            <Calendar size={30} color={colors.textMuted} />
            <Text style={{ color: colors.textMuted, marginTop: 8 }}>
              Không có lịch hẹn nào trong mục này.
            </Text>
          </View>
        ) : (
          filtered.map((a: any, idx: number) => {
            const when = a.starts_at || a.scheduled_at;
            return (
              <FadeSlideView key={a.id} delay={Math.min(idx * 40, 200)}>
                <View
                  style={[
                    styles.card,
                    { backgroundColor: colors.surface, borderColor: colors.border },
                  ]}
                >
                  <View style={styles.rowBetween}>
                    <Text style={{ fontWeight: "800", color: colors.text, fontSize: 15.5 }}>
                      {a.user_display_name || a.client_name || "Khách hàng"}
                    </Text>
                    <View style={[styles.statusBadge, { backgroundColor: colors.primarySoft }]}>
                      <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 11.5 }}>
                        {STATUS_VI[a.status] || a.status}
                      </Text>
                    </View>
                  </View>

                  <Text style={{ color: colors.textSecondary, fontSize: 13 }}>
                    {when ? new Date(when).toLocaleString("vi-VN") : "Chưa có giờ"} •{" "}
                    {a.format === "offline" ? "Trực tiếp" : "Trực tuyến"}
                  </Text>

                  {a.reason_topic ? (
                    <Text style={{ color: colors.textSecondary, fontSize: 13, fontStyle: "italic" }}>
                      Chủ đề: “{a.reason_topic}”
                    </Text>
                  ) : null}

                  <View style={styles.actionsWrap}>
                    {["requested", "pending"].includes(a.status) ? (
                      <>
                        <BouncyPressable
                          onPress={() => actionMut.mutate({ id: a.id, action: "accept" })}
                          style={[styles.actBtn, { backgroundColor: colors.primary }]}
                        >
                          <Check size={15} color="#FFFFFF" />
                          <Text style={styles.actBtnWhite}>Xác nhận</Text>
                        </BouncyPressable>
                        <BouncyPressable
                          onPress={() => actionMut.mutate({ id: a.id, action: "decline" })}
                          style={[styles.actBtn, { backgroundColor: colors.dangerSoft }]}
                        >
                          <X size={15} color={colors.danger} />
                          <Text style={{ color: colors.danger, fontWeight: "700", fontSize: 12.5 }}>
                            Từ chối
                          </Text>
                        </BouncyPressable>
                      </>
                    ) : null}

                    {a.status === "confirmed" ? (
                      <BouncyPressable
                        onPress={() => actionMut.mutate({ id: a.id, action: "complete" })}
                        style={[styles.actBtn, { backgroundColor: colors.primary }]}
                      >
                        <CheckCircle2 size={15} color="#FFFFFF" />
                        <Text style={styles.actBtnWhite}>Hoàn tất</Text>
                      </BouncyPressable>
                    ) : null}

                    {["confirmed", "completed"].includes(a.status) ? (
                      <>
                        <BouncyPressable
                          onPress={() => router.push(`/consultation/${a.id}` as any)}
                          style={[styles.actBtn, { backgroundColor: colors.primarySoft }]}
                        >
                          <MessageSquare size={15} color={colors.primary} />
                          <Text style={{ color: colors.primary, fontWeight: "700", fontSize: 12.5 }}>
                            Chat 1-1
                          </Text>
                        </BouncyPressable>

                        <BouncyPressable
                          onPress={() => openNotesModal(a)}
                          style={[styles.actBtn, { backgroundColor: colors.surfaceAlt }]}
                        >
                          <FileEdit size={15} color={colors.text} />
                          <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12.5 }}>
                            Ghi chú
                          </Text>
                        </BouncyPressable>
                      </>
                    ) : null}
                  </View>
                </View>
              </FadeSlideView>
            );
          })
        )}
      </ScrollView>

      {/* Appointment Notes Modal */}
      <Modal visible={Boolean(noteAppt)} animationType="slide" transparent>
        <View style={styles.modalBackdrop}>
          <View style={[styles.modalCard, { backgroundColor: colors.surface }]}>
            <View style={styles.rowBetween}>
              <Text style={[styles.modalTitle, { color: colors.text }]}>
                Ghi chú & Tóm tắt buổi hẹn
              </Text>
              <BouncyPressable onPress={() => setNoteAppt(null)}>
                <X size={22} color={colors.textMuted} />
              </BouncyPressable>
            </View>

            <Text style={[styles.lbl, { color: colors.textSecondary }]}>
              Tóm tắt chia sẻ cho khách hàng
            </Text>
            <TextInput
              value={summaryShareable}
              onChangeText={setSummaryShareable}
              placeholder="Khách hàng có thể xem lại phần tóm tắt này..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />

            <Text style={[styles.lbl, { color: colors.textSecondary }]}>
              Ghi chú chuyên môn riêng tư (Mã hóa)
            </Text>
            <TextInput
              value={privateNotes}
              onChangeText={setPrivateNotes}
              placeholder="Chỉ mình bạn thấy ghi chú này..."
              placeholderTextColor={colors.textMuted}
              multiline
              style={[
                styles.input,
                { backgroundColor: colors.surfaceAlt, borderColor: colors.border, color: colors.text },
              ]}
            />

            <Text style={[styles.lbl, { color: colors.textSecondary }]}>
              Đề xuất theo dõi tiếp theo
            </Text>
            <TextInput
              value={followUp}
              onChangeText={setFollowUp}
              placeholder="VD: Duy trì bài thở 4-7-8 trước khi ngủ..."
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  minHeight: 44,
                  backgroundColor: colors.surfaceAlt,
                  borderColor: colors.border,
                  color: colors.text,
                },
              ]}
            />

            <BouncyPressable
              disabled={saveNotesMut.isPending}
              onPress={() => saveNotesMut.mutate()}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
            >
              {saveNotesMut.isPending ? (
                <ActivityIndicator color="#FFFFFF" />
              ) : (
                <Text style={{ color: "#FFFFFF", fontWeight: "800", fontSize: 15 }}>
                  Lưu ghi chú buổi tham vấn
                </Text>
              )}
            </BouncyPressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  scroll: { padding: 16, paddingBottom: 120, gap: 14 },
  topBar: { flexDirection: "row", alignItems: "center", gap: 8 },
  badgeLabel: { fontSize: 11, fontWeight: "800", letterSpacing: 0.7 },
  heading: { fontSize: 22, fontWeight: "800" },
  switchPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 8,
    borderRadius: 999,
  },
  bellBtn: {
    width: 40,
    height: 40,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  bellDot: {
    position: "absolute",
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 4,
  },
  bellDotText: { color: "#FFFFFF", fontSize: 10, fontWeight: "800" },
  statsRow: { flexDirection: "row", gap: 10 },
  statBox: { flex: 1, padding: 14, borderRadius: 18, borderWidth: 1, alignItems: "center" },
  statVal: { fontSize: 22, fontWeight: "900" },
  statLbl: { fontSize: 12, marginTop: 2, fontWeight: "600" },
  segRow: { flexDirection: "row", padding: 4, borderRadius: 16 },
  segBtn: { flex: 1, paddingVertical: 10, borderRadius: 12, alignItems: "center" },
  card: { padding: 15, borderRadius: 20, borderWidth: 1, gap: 8 },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  statusBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999 },
  actionsWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 4 },
  actBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
  },
  actBtnWhite: { color: "#FFFFFF", fontWeight: "700", fontSize: 12.5 },
  emptyWrap: { alignItems: "center", paddingTop: 48 },
  modalBackdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.45)",
    justifyContent: "flex-end",
  },
  modalCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    padding: 20,
    gap: 10,
  },
  modalTitle: { fontSize: 18, fontWeight: "800" },
  lbl: { fontSize: 12.5, fontWeight: "700", marginTop: 4 },
  input: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    minHeight: 74,
    textAlignVertical: "top",
    fontSize: 14,
  },
  saveBtn: { paddingVertical: 14, borderRadius: 16, alignItems: "center", marginTop: 6 },
});
