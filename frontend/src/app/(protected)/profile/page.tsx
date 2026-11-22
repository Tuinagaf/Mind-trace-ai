"use client";

import React, { useState } from "react";
import { User, Mail, Shield, CheckCircle, Save, Calendar, Sparkles } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";

export default function ProfilePage() {
  const { user } = useAuth();
  const [fullName, setFullName] = useState(user?.fullName || "Nguyễn Minh Khang");
  const [email, setEmail] = useState(user?.email || "demo@mindtrace.ai");
  const [saved, setSaved] = useState(false);

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setSaved(true);
    setTimeout(() => setSaved(false), 2500);
  };

  return (
    <div className="space-y-6 max-w-3xl mx-auto pb-12">
      <div className="border-b border-[#E6E1D8] pb-4">
        <h1 className="text-2xl font-extrabold text-[#232925]">Hồ Sơ Cá Nhân</h1>
        <p className="text-xs text-[#646D67] mt-1">Quản lý thông tin định danh và tùy chọn hiển thị tài khoản</p>
      </div>

      <div className="astra-card p-6 md:p-8 space-y-6">
        <div className="flex items-center gap-4 pb-6 border-b border-[#E6E1D8]">
          <div className="w-16 h-16 rounded-full overflow-hidden bg-[#F3EFE9] border-2 border-[#4A6B5D] flex items-center justify-center text-xl font-bold text-[#4A6B5D]">
            {user?.avatarUrl ? (
              <img src={user.avatarUrl} alt={fullName} className="w-full h-full object-cover" />
            ) : (
              fullName.charAt(0)
            )}
          </div>
          <div>
            <h2 className="text-base font-bold text-[#232925]">{fullName}</h2>
            <div className="flex items-center gap-2 mt-1">
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold bg-[#4A6B5D]/20 text-[#4A6B5D] border border-[#4A6B5D]/40">
                Vai trò: {user?.role || "USER"}
              </span>
              <span className="text-[11px] text-[#4A6B5D] flex items-center gap-1">
                <CheckCircle className="w-3.5 h-3.5" /> Đã xác thực
              </span>
            </div>
          </div>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="text-xs text-[#646D67] font-semibold block mb-1">Họ và tên:</label>
            <div className="relative">
              <User className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#232925] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#646D67] font-semibold block mb-1">Email:</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                disabled
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#646D67] cursor-not-allowed"
              />
            </div>
          </div>

          <div className="flex justify-end pt-4">
            <button
              type="submit"
              className="gradient-btn-primary px-6 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>{saved ? "Đã lưu thay đổi!" : "Cập nhật hồ sơ"}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

