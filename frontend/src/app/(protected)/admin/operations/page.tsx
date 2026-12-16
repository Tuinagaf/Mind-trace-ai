"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ShieldAlert, Calendar, Crown, Lock, CheckCircle2, XCircle } from "lucide-react";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";

const APT_STATUS_VI: Record<string, string> = {
  requested: "Chờ xác nhận",
  accepted: "Đã xác nhận",
  completed: "Đã hoàn tất",
  cancelled: "Đã hủy",
  declined: "Từ chối",
};

const VIP_STATUS_VI: Record<string, string> = {
  pending: "Chờ xử lý",
  paid: "Đã kích hoạt",
  cancelled: "Đã hủy",
};

export default function AdminOperationsPage() {
  const [tab, setTab] = useState<"overview" | "vip" | "emergency">("overview");
  const [vipFilter, setVipFilter] = useState<"all" | "pending" | "paid" | "cancelled">("all");
  const [appointments, setAppointments] = useState<Array<Record<string, unknown>>>([]);
  const [screening, setScreening] = useState<{
    total_submissions: number;
    crisis_signals: number;
    by_scale: Record<string, number>;
  } | null>(null);
  const [vipOrders, setVipOrders] = useState<Array<Record<string, unknown>>>([]);
  const [convs, setConvs] = useState<
    Array<{
      id: string;
      status: string;
      format?: string;
      session_type?: string;
      client_name?: string;
      professional_name?: string;
      professional_title?: string;
      conversation_label?: string;
      scheduled_time?: string;
      message_count: number;
    }>
  >([]);
  const [reason, setReason] = useState("");
  const [activeConvLabel, setActiveConvLabel] = useState<string | null>(null);
  const [decryptedMsgs, setDecryptedMsgs] = useState<
    Array<{ id: string; sender_role: string; sender_name?: string; content: string; created_at?: string | null }>
  >([]);
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    const [a, s, v, c] = await Promise.allSettled([
      apiClient.get<Array<Record<string, unknown>>>("/api/v1/admin/appointments"),
      apiClient.get<{ total_submissions: number; crisis_signals: number; by_scale: Record<string, number> }>(
        "/api/v1/admin/screening/summary"
      ),
      apiClient.get<Array<Record<string, unknown>>>("/api/v1/admin/vip/orders"),
      apiClient.get<
        Array<{
          id: string;
          status: string;
          format?: string;
          session_type?: string;
          client_name?: string;
          professional_name?: string;
          professional_title?: string;
          conversation_label?: string;
          scheduled_time?: string;
          message_count: number;
        }>
      >("/api/v1/admin/conversations"),
    ]);
    if (a.status === "fulfilled") setAppointments(a.value || []);
    if (s.status === "fulfilled") setScreening(s.value);
    if (v.status === "fulfilled") setVipOrders(v.value || []);
    if (c.status === "fulfilled") setConvs(c.value || []);
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const filteredVipOrders = useMemo(() => {
    if (vipFilter === "all") return vipOrders;
    return vipOrders.filter((o) => String(o.status) === vipFilter);
  }, [vipOrders, vipFilter]);

  const handleReviewVipOrder = async (orderId: string, decision: "paid" | "cancelled") => {
    if (busyOrderId) return;
    setBusyOrderId(orderId);
    setError(null);
    setNotice(null);
    try {
      await apiClient.post(`/api/v1/admin/vip/orders/${encodeURIComponent(orderId)}/review`, {
        decision,
      });
      setNotice(
        decision === "paid"
          ? "Đã duyệt kích hoạt đơn hàng VIP và ghi Nhật ký Audit."
          : "Đã hủy đơn hàng VIP chờ xử lý và ghi Nhật ký Audit."
      );
      await loadData();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể xử lý đơn hàng VIP.");
    } finally {
      setBusyOrderId(null);
    }
  };

  const handleEmergencyAccess = async (convId: string, fallbackLabel?: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.post<{
        conversation_label?: string;
        messages: Array<{ id: string; sender_role: string; sender_name?: string; content: string; created_at?: string | null }>;
      }>(`/api/v1/admin/conversations/${encodeURIComponent(convId)}/emergency-access`, {
        reason,
      });
      setActiveConvLabel(res.conversation_label || fallbackLabel || null);
      setDecryptedMsgs(res.messages || []);
      setNotice("Đã mở truy cập khẩn cấp và ghi nhận bắt buộc vào Nhật ký Audit.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Vui lòng nhập lý do tối thiểu 10 ký tự.");
    }
  };

  return (
    <AdminSubpageLayout
      title="Vận hành mở rộng, VIP Demo & Truy cập khẩn cấp"
      subtitle="Theo dõi tổng quan lịch hẹn ẩn danh, sàng lọc, duyệt đơn hàng VIP Demo và cơ chế Emergency Access có Audit bắt buộc."
      requiredRoles={["ops_admin"]}
    >
      <div className="flex flex-wrap gap-2.5">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 ${
            tab === "overview" ? "bg-primary text-white border-primary" : "bg-surface-muted text-ink border-border"
          }`}
        >
          <Calendar className="w-4 h-4" /> Lịch hẹn & Sàng lọc
        </button>
        <button
          type="button"
          onClick={() => setTab("vip")}
          className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 ${
            tab === "vip" ? "bg-primary text-white border-primary" : "bg-surface-muted text-ink border-border"
          }`}
        >
          <Crown className="w-4 h-4" /> Đơn hàng VIP ({vipOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("emergency")}
          className={`min-h-[44px] px-4 rounded-xl text-sm font-semibold border inline-flex items-center gap-2 ${
            tab === "emergency" ? "bg-primary text-white border-primary" : "bg-surface-muted text-ink border-border"
          }`}
        >
          <ShieldAlert className="w-4 h-4" /> Truy cập khẩn cấp (Audit)
        </button>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      <div key={tab} className="tab-panel-enter">
      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-6 space-y-3.5">
            <h2 className="text-base font-bold text-ink">Tổng hợp sàng lọc ẩn danh</h2>
            <p className="text-sm text-ink-muted">
              Tổng lượt làm bài: <strong className="text-ink">{screening?.total_submissions ?? 0}</strong> • Tín hiệu khủng hoảng:{" "}
              <strong className="text-ink">{screening?.crisis_signals ?? 0}</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(screening?.by_scale || {}).map(([k, v]) => (
                <span key={k} className="px-3 py-1 rounded-full text-xs font-semibold bg-surface-muted border border-border text-ink">
                  {k}: {v}
                </span>
              ))}
            </div>
          </Card>

          <Card className="p-6 space-y-3.5">
            <h2 className="text-base font-bold text-ink">Lịch hẹn gần đây ({appointments.length})</h2>
            <ul className="space-y-2.5 max-h-64 overflow-y-auto">
              {appointments.slice(0, 10).map((a) => {
                const st = String(a.status || "");
                return (
                  <li key={String(a.id)} className="p-3 rounded-xl bg-surface-muted border border-border text-xs flex justify-between items-center gap-2">
                    <span className="font-semibold text-ink min-w-0 truncate">{String(a.professional_title)}</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-surface border border-border text-ink-muted font-medium shrink-0 whitespace-nowrap">
                      {APT_STATUS_VI[st] || st}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
        </div>
      )}

      {tab === "vip" && (
        <Card className="p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-ink">Quản lý đơn hàng VIP Demo</h2>
            <div className="flex flex-wrap gap-1.5">
              {(["all", "pending", "paid", "cancelled"] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setVipFilter(st)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                    vipFilter === st
                      ? "bg-primary text-white border-primary"
                      : "bg-surface-muted text-ink-muted border-border hover:text-ink"
                  }`}
                >
                  {st === "all" ? "Tất cả" : VIP_STATUS_VI[st]}
                </button>
              ))}
            </div>
          </div>

          {filteredVipOrders.length === 0 ? (
            <p className="text-sm text-ink-muted">Chưa có đơn hàng VIP nào trong mục này.</p>
          ) : (
            <ul className="space-y-2.5">
              {filteredVipOrders.map((o) => {
                const id = String(o.id);
                const statusStr = String(o.status || "");
                return (
                  <li
                    key={id}
                    className="p-4 rounded-2xl bg-surface-muted border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm"
                  >
                    <div className="space-y-0.5">
                      <p className="font-bold text-ink">
                        {String(o.plan_code)} • <span className="font-mono text-xs">{String(o.payment_ref)}</span>
                      </p>
                      <p className="text-xs text-ink-muted">
                        Số tiền: <strong className="text-primary">{Number(o.amount_vnd || 0).toLocaleString("vi-VN")}đ</strong> • Trạng thái:{" "}
                        <strong className="text-ink">{VIP_STATUS_VI[statusStr] || statusStr}</strong>
                      </p>
                    </div>

                    {statusStr === "pending" && (
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={busyOrderId === id}
                          onClick={() => handleReviewVipOrder(id, "paid")}
                          className="min-h-[40px] px-3.5 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Duyệt kích hoạt</span>
                        </button>
                        <button
                          type="button"
                          disabled={busyOrderId === id}
                          onClick={() => handleReviewVipOrder(id, "cancelled")}
                          className="min-h-[40px] px-3.5 rounded-xl border border-border bg-surface text-xs font-semibold text-ink-muted hover:text-accent hover:border-accent inline-flex items-center gap-1.5 disabled:opacity-50"
                        >
                          <XCircle className="w-3.5 h-3.5" />
                          <span>Hủy đơn</span>
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      )}

      {tab === "emergency" && (
        <Card className="p-6 space-y-4">
          <div className="flex items-start gap-2.5 text-sm text-ink-muted">
            <Lock className="w-4 h-4 text-accent shrink-0 mt-0.5" />
            <span>
              Mọi thao tác giải mã hội thoại khẩn cấp bắt buộc nhập lý do tối thiểu 10 ký tự và được lưu bất biến vào Nhật ký Audit.
            </span>
          </div>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Nhập lý do truy cập khẩn cấp (tối thiểu 10 ký tự)..."
            className="w-full min-h-[44px] bg-surface-muted border border-border rounded-xl px-4 text-sm text-ink"
          />
          <ul className="space-y-2.5">
            {convs.map((c) => {
              const title =
                c.conversation_label ||
                (c.client_name || c.professional_name
                  ? `${c.client_name || "Khách hàng"} ↔ ${c.professional_name || "Chuyên gia"}`
                  : `Hội thoại tư vấn (${c.id.slice(0, 8)})`);
              return (
                <li
                  key={c.id}
                  className="p-4 rounded-xl bg-surface-muted border border-border flex flex-wrap items-center justify-between gap-3 text-sm"
                >
                  <div className="space-y-0.5 min-w-0">
                    <p className="font-bold text-ink truncate">{title}</p>
                    <p className="text-xs text-ink-muted">
                      {APT_STATUS_VI[c.status] || c.status} •{" "}
                      {c.format === "offline" ? "Offline (Trực tiếp)" : "Online (Trực tuyến)"} •{" "}
                      <strong>{c.message_count} tin nhắn</strong>
                      {c.scheduled_time ? ` • ${formatDateVi(c.scheduled_time)}` : ""}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleEmergencyAccess(c.id, title)}
                    className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold shrink-0"
                  >
                    Mở truy cập khẩn cấp
                  </button>
                </li>
              );
            })}
          </ul>
          {decryptedMsgs.length > 0 && (
            <div className="p-4 rounded-xl bg-surface border border-primary/40 space-y-2.5">
              <p className="text-xs font-bold text-primary">
                Nội dung giải mã {activeConvLabel ? `— ${activeConvLabel}` : ""} (đã ghi Audit Log):
              </p>
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {decryptedMsgs.map((m) => {
                  const isPro = m.sender_role === "professional";
                  const roleLabel = isPro ? "Chuyên gia" : "Khách hàng";
                  const speaker = m.sender_name ? `${m.sender_name} (${roleLabel})` : roleLabel;
                  return (
                    <div
                      key={m.id}
                      className={`rounded-xl p-3 text-sm border ${
                        isPro
                          ? "bg-primary/10 border-primary/25 ml-4"
                          : "bg-surface-muted border-border mr-4"
                      }`}
                    >
                      <p className="text-xs font-bold text-ink mb-0.5">{speaker}</p>
                      <p className="text-sm text-ink whitespace-pre-wrap">{m.content}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </Card>
      )}
      </div>
    </AdminSubpageLayout>
  );
}
