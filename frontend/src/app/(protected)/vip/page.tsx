"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Crown, CheckCircle2, Sparkles } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";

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

export default function VipDemoPage() {
  const [status, setStatus] = useState<VipStatus | null>(null);
  const [busyPlan, setBusyPlan] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const data = await apiClient.get<VipStatus>("/api/v1/vip/status");
      setStatus(data);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể tải trạng thái VIP.");
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleDemoActivate = async (planCode: VipPlan["code"]) => {
    if (busyPlan) return;
    setBusyPlan(planCode);
    setError(null);
    setNotice(null);
    try {
      const order = await apiClient.post<{ order_id: string }>("/api/v1/vip/orders", {
        plan_code: planCode,
      });
      await apiClient.post("/api/v1/vip/simulate-payment", { order_id: order.order_id });
      setNotice("Đã kích hoạt gói VIP Demo thành công! Bạn đã có thể rút Tarot 3D không giới hạn.");
      await loadStatus();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể kích hoạt gói VIP Demo.");
    } finally {
      setBusyPlan(null);
    }
  };

  return (
    <div className="max-w-5xl mx-auto space-y-6 pb-12">
      <header className="border-b border-border pb-4 space-y-1">
        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 text-primary text-[11px] font-bold">
          <Crown className="w-3.5 h-3.5" />
          <span>CHẾ ĐỘ DEMO • SẴN SÀNG TÍCH HỢP CỔNG THANH TOÁN</span>
        </div>
        <h1 className="text-2xl font-extrabold text-ink">Gói Thành Viên Đồng Hành (VIP Demo)</h1>
        <p className="text-xs text-ink-muted">
          Mô phỏng luồng đặt gói & kích hoạt VIP trên backend thật (`vip_orders`), sẵn sàng thay bằng VNPay/MoMo/Stripe trong tương lai.
        </p>
      </header>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {status?.is_vip && (
        <Card className="p-5 bg-primary/10 border-primary/40 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Sparkles className="w-6 h-6 text-primary shrink-0" />
            <div>
              <p className="text-sm font-bold text-ink">
                Tài khoản của bạn đang kích hoạt gói VIP ({status.active_plan})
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
          <Card key={plan.code} className="p-6 flex flex-col justify-between space-y-5">
            <div className="space-y-3">
              <h2 className="text-base font-bold text-ink">{plan.name}</h2>
              <p className="text-2xl font-extrabold text-primary">
                {plan.amount_vnd.toLocaleString("vi-VN")}đ
                <span className="text-xs font-normal text-ink-muted">
                  {" "}
                  / {plan.duration_days} ngày
                </span>
              </p>
              <ul className="space-y-2 pt-2">
                {plan.perks.map((perk) => (
                  <li key={perk} className="flex items-start gap-2 text-xs text-ink">
                    <CheckCircle2 className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                    <span>{perk}</span>
                  </li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              disabled={Boolean(busyPlan)}
              onClick={() => handleDemoActivate(plan.code)}
              className="min-h-[42px] w-full rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
            >
              {busyPlan === plan.code ? "Đang kích hoạt..." : "Kích hoạt Demo miễn phí"}
            </button>
          </Card>
        ))}
      </div>
    </div>
  );
}
