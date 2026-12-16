"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { formatDateVi } from "@/lib/utils";
import {
  Activity,
  ArrowLeft,
  BarChart3,
  ClipboardList,
  FileText,
  HeartPulse,
  MessageSquare,
  Sparkles,
  Users,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ApiError } from "@/lib/apiClient";
import {
  listProfessionalClients,
  type ConsentedClientItem,
} from "@/lib/appointmentsApi";
import {
  getEnrichedClientDetail,
  type EnrichedClientDetail,
} from "@/lib/expertPortalApi";

interface ExpertClientAnalyticsSectionProps {
  initialUserId?: string | null;
}

type ConsentedClientRow = ConsentedClientItem & {
  display_name?: string;
  completed_sessions?: number;
};

export function ExpertClientAnalyticsSection({
  initialUserId,
}: ExpertClientAnalyticsSectionProps) {
  const [clients, setClients] = useState<ConsentedClientRow[]>([]);
  const [clientsLoading, setClientsLoading] = useState(true);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(
    initialUserId || null
  );
  const [mobileShowDetail, setMobileShowDetail] = useState<boolean>(
    Boolean(initialUserId)
  );
  const [detail, setDetail] = useState<EnrichedClientDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setClientsLoading(true);
    listProfessionalClients(0, 50)
      .then((rows) => {
        if (!active) return;
        setClients(rows);
        if (!selectedUserId && rows.length > 0) {
          setSelectedUserId(rows[0].user_id);
        }
      })
      .catch((err) => {
        if (!active) return;
        setError(
          err instanceof ApiError
            ? err.message
            : "Không thể tải danh sách khách hàng đã cấp quyền."
        );
      })
      .finally(() => {
        if (active) setClientsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedUserId]);

  const loadClientDetail = useCallback(async (uid: string) => {
    setDetailLoading(true);
    setError(null);
    try {
      const data = await getEnrichedClientDetail(uid);
      setDetail(data);
    } catch (err) {
      setDetail(null);
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể tải chỉ số chi tiết cho khách hàng này (khách hàng cần xác nhận chia sẻ tóm tắt)."
      );
    } finally {
      setDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedUserId) {
      void loadClientDetail(selectedUserId);
    }
  }, [selectedUserId, loadClientDetail]);

  return (
    <div
      className="grid grid-cols-1 lg:grid-cols-12 gap-6"
      data-testid="expert-client-analytics"
    >
      {/* Left: Consented Client List */}
      <Card
        className={`lg:col-span-4 p-4 sm:p-5 space-y-4 ${
          mobileShowDetail && selectedUserId ? "hidden lg:block" : "block"
        }`}
      >
        <div className="space-y-0.5 border-b border-border pb-3">
          <h2 className="text-sm font-bold text-ink flex items-center gap-2">
            <Users className="w-4 h-4 text-primary" />
            <span>Khách hàng đã đồng ý chia sẻ ({clients.length})</span>
          </h2>
          <p className="text-[11px] text-ink-muted">
            Chọn từng cá nhân để xem chỉ số tâm trạng, sàng lọc và ghi chú buổi hẹn.
          </p>
        </div>

        {clientsLoading ? (
          <LoadingSkeleton lines={3} />
        ) : clients.length === 0 ? (
          <EmptyState
            title="Chưa có khách hàng chia sẻ dữ liệu"
            description="Khi khách hàng đặt lịch và xác nhận đồng ý chia sẻ tóm tắt, hồ sơ phân tích sẽ xuất hiện tại đây."
          />
        ) : (
          <ul className="space-y-2">
            {clients.map((c) => {
              const active = selectedUserId === c.user_id;
              return (
                <li key={c.user_id}>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedUserId(c.user_id);
                      setMobileShowDetail(true);
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-colors motion-reduce:transition-none ${
                      active
                        ? "bg-primary/10 border-primary text-ink"
                        : "bg-surface-muted border-border text-ink-muted hover:text-ink"
                    }`}
                  >
                    <p className="text-xs font-bold text-ink truncate">
                      {c.display_name || `Khách hàng #${c.user_id.slice(0, 6)}`}
                    </p>
                    <p className="text-[11px] text-ink-muted mt-0.5">
                      {c.completed_sessions ?? 0} buổi đã hoàn tất
                    </p>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* Right: Detailed Client Analytics & Metrics */}
      <div
        className={`lg:col-span-8 space-y-5 min-w-0 ${
          mobileShowDetail && selectedUserId ? "block" : "hidden lg:block"
        }`}
      >
        <button
          type="button"
          onClick={() => setMobileShowDetail(false)}
          className="lg:hidden inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại danh sách khách hàng</span>
        </button>
        {error && <Alert variant="warning">{error}</Alert>}

        {detailLoading ? (
          <Card className="p-6">
            <LoadingSkeleton lines={6} />
          </Card>
        ) : !detail ? (
          <Card className="p-6">
            <EmptyState
              title="Chọn một khách hàng để phân tích"
              description="Xem biểu đồ cảm xúc 7–14 ngày, năng lượng, mức độ căng thẳng, sàng lọc và lịch sử ghi chú cá nhân."
            />
          </Card>
        ) : (
          <>
            {/* Client Header + Quick Chat Link */}
            <Card className="p-5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                {detail.avatar_url ? (
                  <img
                    src={detail.avatar_url}
                    alt={detail.display_name}
                    className="h-11 w-11 rounded-2xl object-cover border border-border bg-surface-muted shrink-0"
                  />
                ) : (
                  <div className="h-11 w-11 rounded-2xl border border-border bg-primary-soft text-primary font-bold text-sm flex items-center justify-center shrink-0">
                    {(detail.display_name || "K").trim().charAt(0).toUpperCase()}
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-lg font-bold text-ink truncate">
                    {detail.display_name}
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Đã hoàn tất {detail.completed_sessions} buổi tư vấn • Chỉ số tổng hợp theo quyền đồng thuận chia sẻ
                  </p>
                </div>
              </div>
              <Link
                href="/professional/messages"
                className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 hover:opacity-90 shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Nhắn tin 1-1</span>
              </Link>
            </Card>

            {/* 4 Key Client Metric KPIs */}
            <div className="grid grid-cols-1 min-[360px]:grid-cols-2 sm:grid-cols-4 gap-3">
              <Card className="p-4 space-y-1">
                <p className="text-[11px] text-ink-muted flex items-center gap-1">
                  <HeartPulse className="w-3.5 h-3.5 text-primary" /> Tâm trạng 7 ngày
                </p>
                <p className="text-xl font-extrabold text-ink">
                  {detail.wellness_metrics.avg_mood_7d !== null
                    ? `${detail.wellness_metrics.avg_mood_7d}/5`
                    : "—"}
                </p>
              </Card>
              <Card className="p-4 space-y-1">
                <p className="text-[11px] text-ink-muted flex items-center gap-1">
                  <Activity className="w-3.5 h-3.5 text-primary" /> Năng lượng TB
                </p>
                <p className="text-xl font-extrabold text-ink">
                  {detail.wellness_metrics.avg_energy_7d !== null
                    ? `${detail.wellness_metrics.avg_energy_7d}/5`
                    : "—"}
                </p>
              </Card>
              <Card className="p-4 space-y-1">
                <p className="text-[11px] text-ink-muted flex items-center gap-1">
                  <BarChart3 className="w-3.5 h-3.5 text-accent" /> Căng thẳng TB
                </p>
                <p className="text-xl font-extrabold text-ink">
                  {detail.wellness_metrics.avg_stress_7d !== null
                    ? `${detail.wellness_metrics.avg_stress_7d}/5`
                    : "—"}
                </p>
              </Card>
              <Card className="p-4 space-y-1">
                <p className="text-[11px] text-ink-muted flex items-center gap-1">
                  <Sparkles className="w-3.5 h-3.5 text-primary" /> Hoàn thành lộ trình
                </p>
                <p className="text-xl font-extrabold text-ink">
                  {detail.wellness_metrics.completion_rate_pct !== null
                    ? `${detail.wellness_metrics.completion_rate_pct}%`
                    : "—"}
                </p>
                <p className="text-[10px] text-ink-muted">
                  {detail.wellness_metrics.completed_activities} xong /{" "}
                  {detail.wellness_metrics.skipped_activities} bỏ qua
                </p>
              </Card>
            </div>

            {/* Daily Mood Trend Visual Bar Chart */}
            <Card className="p-5 space-y-4">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <BarChart3 className="w-4 h-4 text-primary" />
                <span>Biểu đồ xu hướng cảm xúc gần đây (thang 1–5)</span>
              </h3>
              {detail.daily_moods.length === 0 ? (
                <p className="text-xs text-ink-muted">
                  Chưa có dữ liệu điểm cảm xúc theo ngày.
                </p>
              ) : (
                <div className="flex items-end gap-2 h-36 pt-4 overflow-x-auto">
                  {detail.daily_moods.map((m, idx) => {
                    const moodScale =
                      typeof m.label === "number" && m.label >= 1 && m.label <= 5
                        ? m.label
                        : Math.max(1, Math.min(5, Math.round((m.score + 1) * 2 + 1)));
                    const pct = Math.max(12, Math.min(100, Math.round((moodScale / 5) * 100)));
                    return (
                      <div
                        key={`${m.day}-${idx}`}
                        className="flex-1 min-w-[42px] flex flex-col items-center gap-1.5 h-full justify-end"
                      >
                        <span className="text-[10px] font-bold text-ink">
                          {moodScale}/5
                        </span>
                        <div className="w-full max-w-[32px] bg-surface-muted rounded-t-lg h-24 flex items-end overflow-hidden border border-border">
                          <div
                            className="w-full bg-primary rounded-t-md transition-all motion-reduce:transition-none"
                            style={{ height: `${pct}%` }}
                          />
                        </div>
                        <span className="text-[10px] text-ink-muted">
                          {m.day ? m.day.slice(5) : ""}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </Card>

            {/* Standardized Screenings & AI Insights */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Card className="p-5 space-y-3">
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <ClipboardList className="w-4 h-4 text-primary" />
                  <span>Kết quả sàng lọc chuẩn hóa</span>
                </h3>
                {detail.shared_screenings.length === 0 ? (
                  <p className="text-xs text-ink-muted">Chưa có kết quả sàng lọc.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {detail.shared_screenings.map((s) => (
                      <li
                        key={s.id}
                        className="p-3 rounded-xl bg-surface-muted border border-border space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-ink">
                            {s.questionnaire_code}
                          </span>
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary">
                            {s.score}/{s.max_score} • {s.severity_level}
                          </span>
                        </div>
                        {s.interpretation && (
                          <p className="text-[11px] text-ink-muted">
                            {s.interpretation}
                          </p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>

              <Card className="p-5 space-y-3">
                <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-primary" />
                  <span>Tóm tắt từ trợ lý AI (đã đồng ý chia sẻ)</span>
                </h3>
                {detail.shared_ai_insights.length === 0 ? (
                  <p className="text-xs text-ink-muted">Chưa có tóm tắt AI.</p>
                ) : (
                  <ul className="space-y-2.5">
                    {detail.shared_ai_insights.map((ins) => (
                      <li
                        key={ins.id}
                        className="p-3 rounded-xl bg-surface-muted border border-border space-y-1"
                      >
                        <div className="flex flex-wrap gap-1">
                          {ins.topics.map((t) => (
                            <span
                              key={t}
                              className="px-2 py-0.5 rounded-full text-[10px] bg-surface border border-border text-ink-muted"
                            >
                              {t}
                            </span>
                          ))}
                        </div>
                        {ins.summary && (
                          <p className="text-xs text-ink">{ins.summary}</p>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </Card>
            </div>

            {/* Session History & Per-Person Notes */}
            <Card className="p-5 space-y-3">
              <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                <FileText className="w-4 h-4 text-primary" />
                <span>Lịch sử buổi tư vấn & Ghi chú cá nhân</span>
              </h3>
              {detail.appointments.length === 0 ? (
                <p className="text-xs text-ink-muted">Chưa có buổi hẹn nào.</p>
              ) : (
                <ul className="space-y-2.5">
                  {detail.appointments.map((a) => (
                    <li
                      key={a.id}
                      className="p-3.5 rounded-xl bg-surface-muted border border-border space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-ink">
                          {a.scheduled_time || a.scheduled_at
                            ? formatDateVi((a.scheduled_time || a.scheduled_at) as string)
                            : "—"}{" "}
                          ({a.format})
                        </span>
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface border border-border text-ink-muted">
                          {a.status}
                        </span>
                      </div>
                      {a.summary_shareable && (
                        <p className="text-xs text-ink">
                          <span className="font-semibold">Tóm tắt chia sẻ:</span>{" "}
                          {a.summary_shareable}
                        </p>
                      )}
                      {a.private_notes && (
                        <p className="text-xs text-ink-muted">
                          <span className="font-semibold text-ink">
                            Ghi chú riêng tư (mã hóa):
                          </span>{" "}
                          {a.private_notes}
                        </p>
                      )}
                      {a.follow_up_plan && (
                        <p className="text-xs text-primary">
                          <span className="font-semibold">Kế hoạch tiếp theo:</span>{" "}
                          {a.follow_up_plan}
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </>
        )}
      </div>
    </div>
  );
}
