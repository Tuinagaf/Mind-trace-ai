"use client";

import React, { useEffect, useState } from "react";
import { ShieldAlert, Calendar, Crown, Lock } from "lucide-react";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";

export default function AdminOperationsPage() {
  const [tab, setTab] = useState<"overview" | "vip" | "emergency">("overview");
  const [appointments, setAppointments] = useState<Array<Record<string, unknown>>>([]);
  const [screening, setScreening] = useState<{
    total_submissions: number;
    crisis_signals: number;
    by_scale: Record<string, number>;
  } | null>(null);
  const [vipOrders, setVipOrders] = useState<Array<Record<string, unknown>>>([]);
  const [convs, setConvs] = useState<Array<{ id: string; status: string; message_count: number }>>([]);
  const [reason, setReason] = useState("");
  const [decryptedMsgs, setDecryptedMsgs] = useState<Array<{ id: string; sender_role: string; content: string }>>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    void Promise.allSettled([
      apiClient.get<Array<Record<string, unknown>>>("/api/v1/admin/appointments"),
      apiClient.get<{ total_submissions: number; crisis_signals: number; by_scale: Record<string, number> }>(
        "/api/v1/admin/screening/summary"
      ),
      apiClient.get<Array<Record<string, unknown>>>("/api/v1/admin/vip/orders"),
      apiClient.get<Array<{ id: string; status: string; message_count: number }>>("/api/v1/admin/conversations"),
    ]).then(([a, s, v, c]) => {
      if (a.status === "fulfilled") setAppointments(a.value || []);
      if (s.status === "fulfilled") setScreening(s.value);
      if (v.status === "fulfilled") setVipOrders(v.value || []);
      if (c.status === "fulfilled") setConvs(c.value || []);
    });
  }, []);

  const handleEmergencyAccess = async (convId: string) => {
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.post<{
        messages: Array<{ id: string; sender_role: string; content: string }>;
      }>(`/api/v1/admin/conversations/${encodeURIComponent(convId)}/emergency-access`, {
        reason,
      });
      setDecryptedMsgs(res.messages || []);
      setNotice("Đã mở truy cập khẩn cấp và ghi nhận bắt buộc vào Nhật ký Audit.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Vui lòng nhập lý do tối thiểu 10 ký tự.");
    }
  };

  return (
    <AdminSubpageLayout
      title="Vận hành mở rộng, VIP Demo & Truy cập khẩn cấp"
      subtitle="Theo dõi tổng quan lịch hẹn ẩn danh, sàng lọc, đơn hàng VIP Demo và cơ chế Emergency Access có Audit bắt buộc."
      requiredRoles={["ops_admin"]}
    >
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("overview")}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
            tab === "overview" ? "bg-primary text-white border-primary" : "bg-surface-muted text-ink border-border"
          }`}
        >
          <Calendar className="w-3.5 h-3.5" /> Lịch hẹn & Sàng lọc
        </button>
        <button
          type="button"
          onClick={() => setTab("vip")}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
            tab === "vip" ? "bg-primary text-white border-primary" : "bg-surface-muted text-ink border-border"
          }`}
        >
          <Crown className="w-3.5 h-3.5" /> Đơn hàng VIP Demo ({vipOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab("emergency")}
          className={`min-h-[40px] px-4 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 ${
            tab === "emergency" ? "bg-primary text-white border-primary" : "bg-surface-muted text-ink border-border"
          }`}
        >
          <ShieldAlert className="w-3.5 h-3.5" /> Truy cập khẩn cấp (Audit)
        </button>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      <div key={tab} className="tab-panel-enter">
      {tab === "overview" && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold text-ink">Tổng hợp sàng lọc ẩn danh</h2>
            <p className="text-xs text-ink-muted">
              Tổng lượt làm bài: <strong>{screening?.total_submissions ?? 0}</strong> • Tín hiệu khủng hoảng:{" "}
              <strong>{screening?.crisis_signals ?? 0}</strong>
            </p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(screening?.by_scale || {}).map(([k, v]) => (
                <span key={k} className="px-3 py-1 rounded-full text-xs bg-surface-muted border border-border text-ink">
                  {k}: {v}
                </span>
              ))}
            </div>
          </Card>

          <Card className="p-5 space-y-3">
            <h2 className="text-sm font-bold text-ink">Lịch hẹn gần đây ({appointments.length})</h2>
            <ul className="space-y-2 max-h-64 overflow-y-auto">
              {appointments.slice(0, 10).map((a) => (
                <li key={String(a.id)} className="p-2.5 rounded-xl bg-surface-muted border border-border text-xs flex justify-between">
                  <span className="font-semibold text-ink">{String(a.professional_title)}</span>
                  <span className="text-ink-muted">{String(a.status)}</span>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      )}

      {tab === "vip" && (
        <Card className="p-5 space-y-3">
          <h2 className="text-sm font-bold text-ink">Danh sách đơn hàng VIP Demo</h2>
          {vipOrders.length === 0 ? (
            <p className="text-xs text-ink-muted">Chưa có đơn hàng VIP nào.</p>
          ) : (
            <ul className="space-y-2">
              {vipOrders.map((o) => (
                <li key={String(o.id)} className="p-3 rounded-xl bg-surface-muted border border-border text-xs flex justify-between">
                  <span>
                    <strong>{String(o.plan_code)}</strong> • {String(o.payment_ref)}
                  </span>
                  <span className="font-semibold text-primary">
                    {Number(o.amount_vnd || 0).toLocaleString("vi-VN")}đ ({String(o.status)})
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      )}

      {tab === "emergency" && (
        <Card className="p-5 space-y-4">
          <div className="flex items-start gap-2 text-xs text-ink-muted">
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
            className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
          />
          <ul className="space-y-2">
            {convs.map((c) => (
              <li key={c.id} className="p-3 rounded-xl bg-surface-muted border border-border flex items-center justify-between gap-2 text-xs">
                <span>
                  Phòng #{c.id.slice(0, 8)} • {c.status} • {c.message_count} tin nhắn
                </span>
                <button
                  type="button"
                  onClick={() => handleEmergencyAccess(c.id)}
                  className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold"
                >
                  Mở truy cập khẩn cấp
                </button>
              </li>
            ))}
          </ul>
          {decryptedMsgs.length > 0 && (
            <div className="p-4 rounded-xl bg-surface border border-primary/40 space-y-2">
              <p className="text-xs font-bold text-primary">Nội dung giải mã (đã ghi Audit Log):</p>
              {decryptedMsgs.map((m) => (
                <p key={m.id} className="text-xs text-ink">
                  <strong>[{m.sender_role}]:</strong> {m.content}
                </p>
              ))}
            </div>
          )}
        </Card>
      )}
      </div>
    </AdminSubpageLayout>
  );
}
