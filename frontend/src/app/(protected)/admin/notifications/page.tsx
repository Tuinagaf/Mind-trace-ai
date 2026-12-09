"use client";

import React, { useState } from "react";
import { Bell, Send } from "lucide-react";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { apiClient, ApiError } from "@/lib/apiClient";

export default function AdminNotificationsBroadcastPage() {
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetRole, setTargetRole] = useState<"ALL" | "USER" | "PROFESSIONAL">("ALL");
  const [sending, setSending] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    try {
      const res = await apiClient.post<{ sent_count: number }>(
        "/api/v1/admin/notifications/broadcast",
        { title, message, target_role: targetRole }
      );
      setNotice(`Đã phát thông báo thành công tới ${res.sent_count} tài khoản.`);
      setTitle("");
      setMessage("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể phát thông báo.");
    } finally {
      setSending(false);
    }
  };

  return (
    <AdminSubpageLayout
      title="Phát thông báo hệ thống (Broadcast)"
      subtitle="Gửi thông báo trực tiếp tới chuông thông báo của toàn bộ người dùng hoặc nhóm chuyên gia."
      requiredRoles={["ops_admin"]}
    >
      <Card className="p-6 max-w-2xl space-y-4">
        <h2 className="text-base font-bold text-ink flex items-center gap-2">
          <Bell className="w-4 h-4 text-primary" />
          <span>Soạn thông báo phát rộng</span>
        </h2>

        {error && <Alert variant="warning">{error}</Alert>}
        {notice && <Alert variant="info">{notice}</Alert>}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs font-semibold text-ink-muted block mb-1">Đối tượng nhận:</label>
            <select
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value as "ALL" | "USER" | "PROFESSIONAL")}
              className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
            >
              <option value="ALL">Tất cả tài khoản đang hoạt động</option>
              <option value="USER">Chỉ Người dùng (USER)</option>
              <option value="PROFESSIONAL">Chỉ Chuyên gia (PROFESSIONAL)</option>
            </select>
          </div>

          <div>
            <label className="text-xs font-semibold text-ink-muted block mb-1">Tiêu đề:</label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={160}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="VD: Thông báo nâng cấp trải nghiệm mới"
              className="w-full min-h-[42px] bg-surface-muted border border-border rounded-xl px-3 text-xs text-ink"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-ink-muted block mb-1">Nội dung:</label>
            <textarea
              rows={4}
              required
              minLength={2}
              maxLength={1000}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Nhập nội dung thông báo gửi tới người dùng..."
              className="w-full bg-surface-muted border border-border rounded-xl p-3 text-xs text-ink"
            />
          </div>

          <button
            type="submit"
            disabled={sending}
            className="min-h-[42px] px-5 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-60"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{sending ? "Đang gửi..." : "Phát thông báo ngay"}</span>
          </button>
        </form>
      </Card>
    </AdminSubpageLayout>
  );
}
