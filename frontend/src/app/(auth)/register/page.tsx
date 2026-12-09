"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Lock,
  Mail,
  User,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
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
  const [successMsg, setSuccessMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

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
      setSuccessMsg(COPY_VI.auth.registerSuccess);
      setTimeout(() => {
        router.replace("/dashboard");
      }, 900);
    } else {
      setError(res.message || COPY_VI.auth.registerFailed);
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text-primary)] flex items-center justify-center p-4 relative transition-colors duration-200 motion-reduce:transition-none">
      <div className="fixed top-4 left-4 z-20">
        <Link
          href="/"
          className="min-h-[44px] px-3 py-1.5 rounded-xl bg-[var(--card)]/90 border border-[var(--border)] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--primary)]/40 transition-colors motion-reduce:transition-none backdrop-blur-sm"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{COPY_VI.landing.backHome}</span>
        </Link>
      </div>

      <div className="fixed top-4 right-4 z-20">
        <ThemeSwitcher />
      </div>

      <div className="w-full max-w-md astra-card p-7 sm:p-8 relative overflow-hidden my-14">
        <div className="text-center mb-6 flex flex-col items-center">
          <div className="inline-flex w-16 h-16 mb-3 items-center justify-center">
            <BrandLogo size="lg" />
          </div>
          <h2 className="text-xl font-bold text-[var(--text-primary)]">
            {COPY_VI.auth.registerTitle}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {COPY_VI.auth.registerSubtitle}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs">
            {error}
          </div>
        )}

        {successMsg && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-700 dark:text-emerald-400 text-xs font-semibold">
            {successMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">
              {COPY_VI.auth.fullNameLabel}
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                placeholder={COPY_VI.auth.fullNamePlaceholder}
                className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">
              {COPY_VI.auth.emailLabel}
            </label>
            <div className="relative">
              <Mail className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                placeholder="name@example.com"
                className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">
              {COPY_VI.auth.passwordMinLabel}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1">
              {COPY_VI.auth.confirmPasswordLabel}
            </label>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors motion-reduce:transition-none"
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
              className="mt-0.5 accent-[var(--primary)] rounded cursor-pointer"
            />
            <label
              htmlFor="terms"
              className="text-[11px] text-[var(--text-secondary)] leading-snug cursor-pointer"
            >
              {COPY_VI.auth.termsPrefix}{" "}
              <span className="text-[var(--primary)] font-medium">
                {COPY_VI.auth.termsLink}
              </span>{" "}
              {COPY_VI.auth.termsSuffix}
            </label>
          </div>

          <button
            type="submit"
            disabled={isLoading}
            className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 mt-3 disabled:opacity-60"
          >
            <span>
              {isLoading ? COPY_VI.auth.submittingRegister : COPY_VI.auth.registerSubmit}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-5 pt-3 border-t border-[var(--border)] text-center text-xs text-[var(--text-secondary)]">
          {COPY_VI.auth.hasAccount}{" "}
          <Link
            href="/login"
            className="min-h-[44px] inline-flex items-center text-[var(--primary)] font-semibold hover:underline"
          >
            {COPY_VI.auth.loginLink}
          </Link>
        </div>

        {/* Professional onboarding notice */}
        <div className="mt-4 p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-start gap-2 text-[10px] text-[var(--text-secondary)]">
          <AlertCircle className="w-3.5 h-3.5 text-amber-500 flex-shrink-0 mt-0.5" />
          <span>{COPY_VI.auth.expertNotice}</span>
        </div>
      </div>
    </div>
  );
}
