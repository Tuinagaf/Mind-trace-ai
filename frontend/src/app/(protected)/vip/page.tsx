"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Crown, CheckCircle2, Sparkles, Receipt, XCircle, Clock } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";

interface VipPlan {
  code: "monthly" | "quarterly" | "yearly";
  name: string;
  amount_vnd: number;
  duration_days: number;
  perks: string[];
}

interface VipStatus {
  is_vip: boolean;
  is_demo_mode: boolean;
  active_plan: string | null;
  expires_at: string | null;
  plans: VipPlan[];
}

interface VipOrderItem {
  id: string;
  plan_code: string;
  amount_vnd: number;
  status: "pending" | "paid" | "cancelled" | string;
  payment_ref: string;
  expires_at: string | null;
  created_at: string | null;
}

const PLAN_LABELS: Record<string, string> = {
  monthly: "Gói Đồng Hành 1 Tháng",
  quarterly: "Gói Tĩnh Tâm 3 Tháng",
  yearly: "Gói Bình An 12 Tháng",
};

const ORDER_STATUS_META: Record<string, { label: string; cls: string }> = {
  paid: { label: "Đã kích hoạt", cls: "bg-primary/10 text-primary border-primary/30" },
  pending: { label: "Chờ xử lý", cls: "bg-surface-muted text-accent border-accent/60" },
  cancelled: { label: "Đã hủy", cls: "bg-surface-muted text-ink-muted border-border" },
};

export default function VipDemoPage() {
  const [status, setStatus] = useState<VipStatus | null>(null);
  const [orders, setOrders] = useState<VipOrderItem[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [statusData, orderList] = await Promise.all([
        apiClient.get<VipStatus>("/api/v1/vip/status"),
        apiClient.get<VipOrderItem[]>("/api/v1/vip/orders"),
      ]);
      setStatus(statusData);
      setOrders(Array.isArray(orderList) ? orderList : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tải trạng thái VIP.");
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleDemoActivate = async (planCode: VipPlan["code"]) => {
    if (busyKey) return;
    setBusyKey(`activate:${planCode}`);
    setError(null);
    setNotice(null);
    try {
      const order = await apiClient.post<{ order_id: string }>("/api/v1/vip/orders", {
        plan_code: planCode,
      });
      await apiClient.post("/api/v1/vip/simulate-payment", { order_id: order.order_id });
      setNotice(
        "Đã kích hoạt gói VIP Demo thành công (thời hạn được cộng dồn tự động nếu bạn đang có gói còn hiệu lực)."
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể kích hoạt gói VIP Demo.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCreatePendingOrder = async (planCode: VipPlan["code"]) => {
    if (busyKey) return;
    setBusyKey(`pending:${planCode}`);
    setError(null);
    setNotice(null);
    try {
      await apiClient.post<{ order_id: string }>("/api/v1/vip/orders", {
        plan_code: planCode,
      });
      setNotice(
        "Đã tạo đơn hàng ở trạng thái Chờ xử lý. Bạn có thể thanh toán Demo, hủy đơn hoặc chờ Quản trị viên duyệt."
      );
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tạo đơn hàng VIP.");
    } finally {
      setBusyKey(null);
    }
  };

  const handlePayExistingOrder = async (orderId: string) => {
    if (busyKey) return;
    setBusyKey(`pay:${orderId}`);
    setError(null);
    setNotice(null);
    try {
      await apiClient.post("/api/v1/vip/simulate-payment", { order_id: orderId });
      setNotice("Đơn hàng đã được thanh toán Demo và kích hoạt thành công.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể thanh toán đơn hàng.");
    } finally {
      setBusyKey(null);
    }
  };

  const handleCancelOrder = async (orderId: string) => {
    if (busyKey) return;
    setBusyKey(`cancel:${orderId}`);
    setError(null);
    setNotice(null);
    try {
      await apiClient.post(`/api/v1/vip/orders/${encodeURIComponent(orderId)}/cancel`);
      setNotice("Đã hủy đơn hàng chờ xử lý.");
      await loadAll();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể hủy đơn hàng.");
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <header className="border-b border-border pb-5 space-y-1.5">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 text-primary text-xs font-bold">
          <Crown className="w-3.5 h-3.5" />
          <span>CHẾ ĐỘ DEMO • SẴN SÀNG TÍCH HỢP CỔNG THANH TOÁN</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
          Gói Thành Viên Đồng Hành (VIP Demo)
        </h1>
        <p className="text-sm text-ink-muted leading-relaxed">
          Mô phỏng đầy đủ quy trình tạo đơn, chờ duyệt, kích hoạt cộng dồn thời hạn và hủy đơn trên backend thật (`vip_orders`).
        </p>
      </header>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {status?.is_vip && (
        <Card className="p-5 bg-primary/10 border-primary/35 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3.5">
            <Sparkles className="w-6 h-6 text-primary shrink-0" />
            <div className="space-y-0.5">
              <p className="text-sm font-bold text-ink">
                Tài khoản của bạn đang kích hoạt{" "}
                {status.active_plan ? PLAN_LABELS[status.active_plan] || status.active_plan : "VIP"}
              </p>
              {status.expires_at && (
                <p className="text-xs text-ink-muted">
                  Hiệu lực đến: {new Date(status.expires_at).toLocaleDateString("vi-VN")}
                </p>
              )}
            </div>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {(status?.plans || []).map((plan) => (
          <Card key={plan.code} className="p-6 flex flex-col justify-between gap-5">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-ink">{plan.name}</h2>
              <p className="text-2xl font-extrabold text-primary">
                {plan.amount_vnd.toLocaleString("vi-VN")}đ
                <span className="text-xs font-normal text-ink-muted">
                  {" "}
                  / {plan.duration_days} ngày
                </span>
              </p>
              <ul className="space-y-2.5 pt-2">
                {plan.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-2 text-sm text-ink leading-relaxed">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-2.5 pt-2 border-t border-border">
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => handleDemoActivate(plan.code)}
                className="min-h-[44px] w-full rounded-xl bg-primary text-white text-sm font-semibold hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                {busyKey === `activate:${plan.code}`
                  ? "Đang kích hoạt..."
                  : "Kích hoạt Demo ngay"}
              </button>
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => handleCreatePendingOrder(plan.code)}
                className="min-h-[44px] w-full rounded-xl border border-border bg-surface-muted hover:border-primary text-xs font-semibold text-ink disabled:opacity-50 transition-colors"
              >
                {busyKey === `pending:${plan.code}`
                  ? "Đang tạo đơn..."
                  : "Tạo đơn chờ thanh toán"}
              </button>
            </div>
          </Card>
        ))}
      </div>

      {/* My VIP Order History */}
      <Card className="p-6 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Receipt className="w-4 h-4 text-primary" />
            <span>Lịch sử đơn hàng của tôi ({orders.length})</span>
          </h2>
        </div>
        {orders.length === 0 ? (
          <p className="text-sm text-ink-muted">Bạn chưa có đơn hàng VIP nào.</p>
        ) : (
          <div className="space-y-3">
            {orders.map((order) => {
              const meta = ORDER_STATUS_META[order.status] ?? {
                label: order.status,
                cls: "bg-surface-muted text-ink-muted border-border",
              };
              return (
                <div
                  key={order.id}
                  className="p-4 rounded-2xl bg-surface-muted/60 border border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-bold text-ink">
                        {PLAN_LABELS[order.plan_code] || order.plan_code}
                      </span>
                      <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold border ${meta.cls}`}>
                        {meta.label}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
                      <span>Mã đơn: {order.payment_ref}</span>
                      <span>•</span>
                      <span className="font-semibold text-ink">
                        {order.amount_vnd.toLocaleString("vi-VN")}đ
                      </span>
                      {order.created_at && (
                        <>
                          <span>•</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDateVi(order.created_at)}
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {order.status === "pending" ? (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handlePayExistingOrder(order.id)}
                        className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                      >
                        {busyKey === `pay:${order.id}` ? "Đang xử lý..." : "Thanh toán Demo"}
                      </button>
                      <button
                        type="button"
                        disabled={Boolean(busyKey)}
                        onClick={() => handleCancelOrder(order.id)}
                        className="min-h-[40px] px-3.5 rounded-xl border border-border bg-surface text-xs font-semibold text-ink-muted hover:text-accent hover:border-accent inline-flex items-center gap-1 disabled:opacity-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>Hủy đơn</span>
                      </button>
                    </div>
                  ) : order.expires_at ? (
                    <span className="text-xs text-ink-muted shrink-0">
                      Hết hạn: {new Date(order.expires_at).toLocaleDateString("vi-VN")}
                    </span>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}
