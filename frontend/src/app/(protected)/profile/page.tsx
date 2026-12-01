"use client";

import React, { useState } from "react";
import Link from "next/link";
import { User, Mail, CheckCircle, Save, HeartHandshake } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function ProfilePage() {
  const { user, canApplyAsExpert } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || COPY_VI.nav.guest);
  const [email] = useState(user?.email || "");
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div className="border-b border-border pb-4">
        <h1 className="text-2xl font-extrabold text-ink">Hồ Sơ Cá Nhân</h1>
        <p className="text-xs text-ink-muted mt-1">Quản lý thông tin định danh và tùy chọn hiển thị tài khoản</p>
      </div>

      <div className="astra-card p-6 md:p-8 space-y-6">
        <div className="flex items-center gap-4 pb-6 border-b border-border">
          <div className="w-16 h-16 rounded-full overflow-hidden bg-surface-muted border-2 border-primary flex items-center justify-center text-xl font-bold text-primary">
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={fullName} className="w-full h-full object-cover" />
            ) : (
              fullName.charAt(0)
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-ink">{fullName}</h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-primary/20 text-primary border border-primary/40">
                Vai trò: {user?.role || "USER"}
              </span>
              <span className="text-[11px] text-primary flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" /> Đã xác thực
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="text-xs text-ink-muted font-semibold block mb-1">Họ và tên:</label>
            <div className="relative">
              <User className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-ink-muted font-semibold block mb-1">Email:</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                disabled
                className="w-full bg-surface-muted border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-ink-muted cursor-not-allowed"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button
              type="submit"
              className="min-h-[44px] gradient-btn-primary px-6 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{saved ? "Đã lưu thay đổi!" : "Cập nhật hồ sơ"}</span>
            </button>
          </div>
        </form>
      </div>

      {canApplyAsExpert && (
        <div className="astra-card p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border border-border bg-surface">
          <div className="space-y-1">
            <h2 className="text-sm font-bold text-ink flex items-center gap-2">
              <HeartHandshake className="w-4 h-4 text-primary" />
              <span>{COPY_VI.profile.applyExpertTitle}</span>
            </h2>
            <p className="text-xs text-ink-muted">{COPY_VI.profile.applyExpertDesc}</p>
          </div>
          <Link
            href="/professional"
            className="inline-flex items-center justify-center px-4 py-2.5 rounded-xl text-xs font-semibold bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white transition-colors shrink-0"
          >
            {COPY_VI.profile.applyExpertBtn}
          </Link>
        </div>
      )}
    </div>
  );
}

