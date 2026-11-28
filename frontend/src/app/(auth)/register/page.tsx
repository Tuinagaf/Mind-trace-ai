"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Lock, Mail, User, ArrowRight, ShieldCheck, AlertCircle } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function RegisterPage() {
  const router = useRouter();
  const { register, isLoading } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");

    if (!fullName || !email || !password || !confirmPassword) {
      setError(COPY_VI.auth.missingFields);
      return;
    }

    if (password !== confirmPassword) {
      setError(COPY_VI.auth.passwordMismatch);
      return;
    }

    if (password.length < 8) {
      setError(COPY_VI.auth.passwordTooShort);
      return;
    }

    if (!acceptedTerms) {
      setError(COPY_VI.auth.mustAcceptTerms);
      return;
    }

    const res = await register(email, fullName, password);
    if (res.ok) {
      router.replace("/dashboard");
    } else {
      setError(res.message || COPY_VI.auth.registerFailed);
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center p-4">
      <div className="w-full max-w-md astra-card p-8 relative overflow-hidden">
        {/* Glow accent */}
        <div className="absolute -top-12 -left-12 w-36 h-36 rounded-full bg-[#6B8CAE]/20 blur-2xl pointer-events-none" />

        <div className="text-center mb-6">
          <div className="inline-flex w-12 h-12 rounded-2xl bg-gradient-to-br from-[#4A6B5D] to-[#6B8CAE] p-[1px] mb-3">
            <div className="w-full h-full bg-[#FAF8F5] rounded-2xl flex items-center justify-center">
              <Sparkles className="w-6 h-6 text-[#4A6B5D]" />
            </div>
          </div>
          <h2 className="text-xl font-extrabold text-[#232925]">{COPY_VI.auth.registerTitle}</h2>
          <p className="text-xs text-[#646D67] mt-1">{COPY_VI.auth.registerSubtitle}</p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-[#F3EFE9] border border-[#9A5D3F] text-[#9A5D3F] text-xs">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs text-[#646D67] font-medium block mb-1">{COPY_VI.auth.fullNameLabel}</label>
            <div className="relative">
              <User className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder={COPY_VI.auth.fullNamePlaceholder}
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#646D67] font-medium block mb-1">{COPY_VI.auth.emailLabel}</label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="name@example.com"
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#646D67] font-medium block mb-1">{COPY_VI.auth.passwordMinLabel}</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#646D67] font-medium block mb-1">{COPY_VI.auth.confirmPasswordLabel}</label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>
          </div>

          {/* Privacy & Terms checkbox */}
          <div className="flex items-start gap-2 pt-1">
            <input
              type="checkbox"
              id="terms"
              checked={acceptedTerms}
              onChange={(e) => setAcceptedTerms(e.target.checked)}
              className="mt-0.5 accent-[#4A6B5D] rounded cursor-pointer"
            />
            <label htmlFor="terms" className="text-[11px] text-[#646D67] leading-snug cursor-pointer">
              {COPY_VI.auth.termsPrefix} <span className="text-[#4A6B5D]">{COPY_VI.auth.termsLink}</span> {COPY_VI.auth.termsSuffix}
            </label>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 mt-3"
          >
            <span>{isLoading ? COPY_VI.auth.submittingRegister : COPY_VI.auth.registerSubmit}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-5 pt-3 border-t border-[#E6E1D8] text-center text-xs text-[#646D67]">
          {COPY_VI.auth.hasAccount}{" "}
          <Link href="/login" className="text-[#9A5D3F] font-semibold hover:underline">
            {COPY_VI.auth.loginLink}
          </Link>
        </div>

        {/* Professional onboarding notice */}
        <div className="mt-4 p-2.5 rounded-xl bg-[#F3EFE9] border border-[#E6E1D8] flex items-start gap-2 text-[10px] text-[#646D67]">
          <AlertCircle className="w-3.5 h-3.5 text-[#9A5D3F] flex-shrink-0 mt-0.5" />
          <span>
            {COPY_VI.auth.expertNotice}
          </span>
        </div>
      </div>
    </div>
  );
}

