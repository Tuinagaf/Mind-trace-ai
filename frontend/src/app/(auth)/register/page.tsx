"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  User,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { AnimatedLogo3D } from "@/components/landing/AnimatedLogo3D";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function RegisterPage() {
  const router = useRouter();
  const { register, isLoading } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");

    if (!fullName.trim() || !email.trim() || !password || !confirmPassword) {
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

    const res = await register(email.trim(), fullName.trim(), password);
    if (res.ok) {
      setSuccessMsg(COPY_VI.auth.registerSuccess);
      setTimeout(() => {
        router.replace("/dashboard");
      }, 900);
    } else {
      setError(res.message || COPY_VI.auth.registerFailed);
    }
  };

  const inputCls =
    "w-full rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] pl-10 pr-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 outline-none focus:border-[var(--primary)] focus:bg-[var(--card)] transition-colors motion-reduce:transition-none";

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--text-primary)] transition-colors duration-200 motion-reduce:transition-none">
      {/* Top Navigation Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]/90 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <Link
              href="/"
              className="min-h-[40px] sm:min-h-[44px] inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 sm:px-3.5 py-1.5 text-xs sm:text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--sage-soft)] hover:text-[var(--primary)] transition-colors motion-reduce:transition-none min-w-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" />
              <span className="truncate max-w-[110px] sm:max-w-none">{COPY_VI.landing.backHome}</span>
            </Link>

            <Link href="/" className="hidden sm:inline-flex items-center shrink-0">
              <BrandLogo size="sm" />
            </Link>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <ThemeSwitcher />
            <Link
              href="/login"
              className="min-h-[40px] sm:min-h-[44px] inline-flex items-center rounded-full px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[var(--sage-soft)] text-[var(--primary)] hover:opacity-90 transition-opacity motion-reduce:transition-none whitespace-nowrap"
            >
              {COPY_VI.auth.loginLink}
            </Link>
          </div>
        </div>
      </header>

      {/* Main 2-Column Split Layout */}
      <main className="flex-1 flex items-center justify-center px-4 py-8 sm:px-6 lg:px-8">
        <div className="w-full max-w-6xl grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left: Animated 3D Logo & Calm Wellness Welcome */}
          <div className="lg:col-span-6 flex flex-col items-center text-center space-y-4 order-2 lg:order-1">
            <div className="w-full max-w-[360px] sm:max-w-[420px]">
              <AnimatedLogo3D />
            </div>
            <div className="max-w-md space-y-2">
              <div className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-1 text-xs font-semibold border border-[var(--border)] bg-[var(--sage-soft)] text-[var(--primary)]">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{COPY_VI.auth.registerWelcomeBadge}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {COPY_VI.auth.registerWelcomeDesc}
              </p>
            </div>
          </div>

          {/* Right: Clean Register Card */}
          <div className="lg:col-span-6 flex justify-center order-1 lg:order-2">
            <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--card)] p-7 sm:p-8 shadow-sm">
              <div className="text-center mb-6">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  {COPY_VI.auth.registerTitle}
                </h1>
                <p className="text-sm mt-1.5 text-[var(--text-secondary)]">
                  {COPY_VI.auth.registerWelcomeSubtitle}
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-400/40 text-rose-600 dark:text-rose-300 text-xs font-medium">
                  {error}
                </div>
              )}

              {successMsg && (
                <div className="mb-4 p-3 rounded-xl bg-[var(--sage-soft)] border border-[var(--primary)]/35 text-[var(--primary)] text-xs font-semibold">
                  {successMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-3.5">
                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-[var(--text-primary)]">
                    {COPY_VI.auth.fullNameLabel}
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      required
                      autoComplete="name"
                      placeholder={COPY_VI.auth.fullNamePlaceholder}
                      className={inputCls}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-[var(--text-primary)]">
                    {COPY_VI.auth.emailLabel}
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      required
                      autoComplete="email"
                      placeholder="name@example.com"
                      className={inputCls}
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-[var(--text-primary)]">
                    {COPY_VI.auth.passwordMinLabel}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      placeholder={COPY_VI.auth.newPasswordPlaceholder}
                      className={`${inputCls} pr-10`}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword
                          ? COPY_VI.auth.hidePasswordAria
                          : COPY_VI.auth.showPasswordAria
                      }
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="text-xs font-semibold block mb-1.5 text-[var(--text-primary)]">
                    {COPY_VI.auth.confirmPasswordLabel}
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      required
                      autoComplete="new-password"
                      placeholder={COPY_VI.auth.confirmPasswordPlaceholder}
                      className={inputCls}
                    />
                  </div>
                </div>

                {/* Privacy & Terms checkbox */}
                <div className="flex items-start gap-2.5 pt-1">
                  <input
                    type="checkbox"
                    id="terms"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--primary)] rounded cursor-pointer"
                  />
                  <label
                    htmlFor="terms"
                    className="text-xs leading-snug text-[var(--text-secondary)] cursor-pointer"
                  >
                    {COPY_VI.auth.termsPrefix}{" "}
                    <span className="font-semibold text-[var(--primary)]">
                      {COPY_VI.auth.termsLink}
                    </span>{" "}
                    {COPY_VI.auth.termsSuffix}
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={isLoading}
                  className="w-full min-h-[44px] h-11 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--primary-foreground)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none mt-2 disabled:opacity-60"
                >
                  <span>
                    {isLoading
                      ? COPY_VI.auth.submittingRegister
                      : COPY_VI.auth.registerSubmit}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-5 pt-4 border-t border-[var(--border)] text-center text-sm text-[var(--text-secondary)]">
                {COPY_VI.auth.hasAccount}{" "}
                <Link
                  href="/login"
                  className="min-h-[44px] inline-flex items-center font-semibold text-[var(--primary)] hover:underline"
                >
                  {COPY_VI.auth.loginLink}
                </Link>
              </div>

              {/* Professional onboarding notice */}
              <div className="mt-3 p-3 rounded-xl border border-sky-500/25 bg-sky-500/10 flex items-start gap-2 text-xs text-sky-900 dark:text-sky-200">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-sky-600 dark:text-sky-300" />
                <span>{COPY_VI.auth.expertNotice}</span>
              </div>

              <div className="mt-3.5 flex items-center justify-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--primary)]" />
                <span>{COPY_VI.auth.privacyNotice}</span>
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
