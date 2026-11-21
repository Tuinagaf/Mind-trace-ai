"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Lock, Mail, ArrowRight, ShieldCheck, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function LoginPage() {
  const router = useRouter();
  const { login, isLoading } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email || !password) {
      setError(COPY_VI.auth.missingCredentials);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(email, password);
      if (res.ok) {
        router.replace("/");
      } else {
        setError(res.message || COPY_VI.auth.loginFailed);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickDemo = async () => {
    setError("");
    const res = await login("demo@mindtrace.ai", "MindTrace@2026");
    if (res.ok) {
      router.replace("/");
    } else {
      setError(res.message || COPY_VI.auth.loginFailed);
    }
  };

  return (
    <div className="min-h-[80vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md astra-card p-8 relative overflow-hidden">
        {/* Glow accent */}
        <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-[#4A6B5D]/30 blur-2xl pointer-events-none" />

        <div className="text-center mb-6">
          <div className="inline-flex w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4A6B5D] to-[#C98A6B] p-[1px] mb-3">
            <div className="w-full h-full bg-[#090813] rounded-2xl flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-[#C98A6B]" />
            </div>
          </div>
          <h2 className="text-xl font-extrabold text-[#F7F5FF]">Đăng nhập Mind Trace AI</h2>
          <p className="text-xs text-[#A6A0BF] mt-1">Đồng hành cùng sức khỏe tâm trí và cảm xúc của bạn</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#FF4D8D]/15 border border-[#FF4D8D]/30 text-[#FF4D8D] text-xs">
            {error}
          </div>
        )}

        {/* Demo Fast Login Pill - chỉ hiển thị ở môi trường không phải production */}
        {process.env.NODE_ENV !== "production" && (
          <div className="mb-5 p-3 rounded-xl bg-[#211B38]/80 border border-[#4A6B5D]/40 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#10B981]" />
              <div>
                <p className="text-[11px] font-semibold text-[#F7F5FF]">Trải nghiệm nhanh (Demo)</p>
                <p className="text-[10px] text-[#A6A0BF]">Chỉ dùng cho môi trường dev</p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleQuickDemo}
              className="px-2.5 py-1 rounded-lg bg-[#4A6B5D] text-white text-[11px] font-medium hover:bg-[#3E5B4F] transition-colors"
            >
              Trải nghiệm nhanh (Demo)
            </button>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-[#A6A0BF] font-medium block mb-1.5">Địa chỉ Email</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#716A8E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="name@example.com"
                className="w-full bg-[#FFFFFF] border border-[#E6E1D8] rounded-xl pl-9 pr-3 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs text-[#A6A0BF] font-medium">Mật khẩu</label>
              <a href="#" className="text-[11px] text-[#6B8CAE] hover:underline">
                Quên mật khẩu?
              </a>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#716A8E] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[#FFFFFF] border border-[#E6E1D8] rounded-xl pl-9 pr-3 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 mt-2"
          >
            <span>{isSubmitting ? "Đang xử lý..." : "Đăng nhập tài khoản"}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-[#302848] text-center text-xs text-[#A6A0BF]">
          Chưa có tài khoản?{" "}
          <Link href="/register" className="text-[#C98A6B] font-semibold hover:underline">
            Đăng ký miễn phí
          </Link>
        </div>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-[#716A8E]">
          <ShieldCheck className="w-3.5 h-3.5 text-[#10B981]" />
          <span>Mã hóa bảo mật thông tin & cam kết quyền riêng tư</span>
        </div>
      </div>
    </div>
  );
}

