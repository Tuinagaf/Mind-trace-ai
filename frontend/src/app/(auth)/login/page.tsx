"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
  Stethoscope,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { AnimatedLogo3D } from "@/components/landing/AnimatedLogo3D";
import { COPY_VI } from "../../../../../shared/copy/vi";

const DEMO_UNLOCK_CODE = "11anhpham1!";

const DEMO_ACCOUNTS = {
  user: {
    email: "demo.user@mindtrace.app",
    password: "DemoPass123!",
    fallbackRoute: "/dashboard",
  },
  expert: {
    email: "demo.expert@mindtrace.app",
    password: "DemoPass123!",
    fallbackRoute: "/professional",
  },
  admin: {
    email: "demo.admin@mindtrace.app",
    password: "DemoPass123!",
    fallbackRoute: "/admin",
  },
} as const;

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showDemoQuick, setShowDemoQuick] = useState(false);
  const [demoUnlocked, setDemoUnlocked] = useState(false);
  const [demoPasscode, setDemoPasscode] = useState("");
  const [demoUnlockError, setDemoUnlockError] = useState("");
  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const resolvePostLoginTarget = (defaultTarget: string) => {
    if (typeof window !== "undefined") {
      const nextParam = new URLSearchParams(window.location.search).get("next");
      if (
        nextParam &&
        nextParam.startsWith("/") &&
        !nextParam.startsWith("//") &&
        !nextParam.startsWith("/login")
      ) {
        const isProRoute = nextParam.startsWith("/professional");
        const isAdminRoute = nextParam.startsWith("/admin");
        if (isAdminRoute && defaultTarget !== "/admin") return defaultTarget;
        if (isProRoute && defaultTarget === "/dashboard") return defaultTarget;
        return nextParam;
      }
    }
    return defaultTarget;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    if (!email.trim() || !password) {
      setError(COPY_VI.auth.missingCredentials);
      return;
    }

    setIsSubmitting(true);
    try {
      const res = await login(email.trim(), password);
      if (res.ok) {
        router.replace(resolvePostLoginTarget(res.redirectTo || "/dashboard"));
      } else {
        setError(res.message || COPY_VI.auth.loginFailed);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleUnlockDemo = () => {
    if (demoPasscode === DEMO_UNLOCK_CODE) {
      setDemoUnlocked(true);
      setDemoUnlockError("");
    } else {
      setDemoUnlockError(COPY_VI.auth.demoLockWrongError);
    }
  };

  const handleQuickLogin = async (kind: keyof typeof DEMO_ACCOUNTS) => {
    if (!demoUnlocked) return;
    const account = DEMO_ACCOUNTS[kind];
    setError("");
    setEmail(account.email);
    setPassword(account.password);
    setIsSubmitting(true);
    try {
      const res = await login(account.email, account.password);
      if (res.ok) {
        // Đăng nhập nhanh Demo luôn đi thẳng đúng không gian của tài khoản đó, bỏ qua ?next= cũ
        router.replace(res.redirectTo || account.fallbackRoute);
      } else {
        setError(res.message || COPY_VI.auth.loginFailed);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickDemo = () => handleQuickLogin("user");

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
              href="/register"
              className="min-h-[40px] sm:min-h-[44px] inline-flex items-center rounded-full px-3 sm:px-4 py-2 text-xs sm:text-sm font-semibold bg-[var(--sage-soft)] text-[var(--primary)] hover:opacity-90 transition-opacity motion-reduce:transition-none whitespace-nowrap"
            >
              {COPY_VI.auth.registerTopBtn}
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
                <span>{COPY_VI.auth.loginWelcomeBadge}</span>
              </div>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                {COPY_VI.auth.loginWelcomeDesc}
              </p>
            </div>
          </div>

          {/* Right: Clean Login Card */}
          <div className="lg:col-span-6 flex justify-center order-1 lg:order-2">
            <div className="w-full max-w-md rounded-3xl border border-[var(--border)] bg-[var(--card)] p-7 sm:p-8 shadow-sm">
              <div className="text-center mb-6">
                <h1 className="text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                  {COPY_VI.auth.loginTitle}
                </h1>
                <p className="text-sm mt-1.5 text-[var(--text-secondary)]">
                  {COPY_VI.auth.loginWelcomeSubtitle}
                </p>
              </div>

              {error && (
                <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-400/40 text-rose-600 dark:text-rose-300 text-xs font-medium">
                  {error}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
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
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] pl-10 pr-3.5 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 outline-none focus:border-[var(--primary)] focus:bg-[var(--card)] transition-colors motion-reduce:transition-none"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between items-center mb-1.5">
                    <label className="text-xs font-semibold text-[var(--text-primary)]">
                      {COPY_VI.auth.passwordLabel}
                    </label>
                  </div>
                  <div className="relative">
                    <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-secondary)]" />
                    <input
                      type={showPassword ? "text" : "password"}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      required
                      autoComplete="current-password"
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] pl-10 pr-10 py-2.5 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 outline-none focus:border-[var(--primary)] focus:bg-[var(--card)] transition-colors motion-reduce:transition-none"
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

                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="w-full min-h-[44px] h-11 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-[var(--primary-foreground)] text-sm font-semibold flex items-center justify-center gap-2 transition-colors motion-reduce:transition-none mt-2 disabled:opacity-60"
                >
                  <span>
                    {isSubmitting ? COPY_VI.auth.submittingLogin : COPY_VI.auth.loginSubmit}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </form>

              <div className="mt-6 pt-5 border-t border-[var(--border)] text-center text-sm text-[var(--text-secondary)]">
                {COPY_VI.auth.noAccount}{" "}
                <Link
                  href="/register"
                  className="min-h-[44px] inline-flex items-center font-semibold text-[var(--primary)] hover:underline"
                >
                  {COPY_VI.auth.registerFree}
                </Link>
              </div>

              <div className="mt-2 flex items-center justify-center gap-1.5 text-xs text-[var(--text-secondary)]">
                <ShieldCheck className="w-4 h-4 shrink-0 text-[var(--primary)]" />
                <span>{COPY_VI.auth.privacyNotice}</span>
              </div>

              {/* Collapsible Quick Demo Strip (keeps card clean like live workers.dev while allowing 1-click Docker testing) */}
              <div className="mt-4 pt-3 border-t border-[var(--border)]/70">
                <button
                  type="button"
                  onClick={() => setShowDemoQuick((v) => !v)}
                  className="w-full min-h-[44px] flex items-center justify-center gap-1.5 text-[11px] font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] transition-colors motion-reduce:transition-none"
                >
                  <span>{COPY_VI.auth.demoQuickToggle}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 transition-transform motion-reduce:transition-none ${
                      showDemoQuick ? "rotate-180" : ""
                    }`}
                  />
                </button>

                {showDemoQuick && !demoUnlocked && (
                  <div className="mt-2 p-3 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] space-y-2">
                    <p className="text-[11px] font-semibold text-[var(--text-primary)]">
                      {COPY_VI.auth.demoLockTitle}
                    </p>
                    <div className="flex items-center gap-2">
                      <input
                        type="password"
                        value={demoPasscode}
                        onChange={(e) => {
                          setDemoPasscode(e.target.value);
                          if (demoUnlockError) setDemoUnlockError("");
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            handleUnlockDemo();
                          }
                        }}
                        autoComplete="off"
                        placeholder={COPY_VI.auth.demoLockPlaceholder}
                        aria-label={COPY_VI.auth.demoLockAriaLabel}
                        className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 outline-none focus:border-[var(--primary)]"
                      />
                      <button
                        type="button"
                        onClick={handleUnlockDemo}
                        className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-xs font-semibold hover:opacity-90 shrink-0"
                      >
                        {COPY_VI.auth.demoUnlockBtn}
                      </button>
                    </div>
                    {demoUnlockError && (
                      <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                        {demoUnlockError}
                      </p>
                    )}
                  </div>
                )}

                {showDemoQuick && demoUnlocked && (
                  <div className="mt-2 space-y-2">
                    <div className="p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <CheckCircle2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold truncate">
                            {COPY_VI.auth.demoUserLabel}
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)] truncate">
                            {DEMO_ACCOUNTS.user.email}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={handleQuickDemo}
                        className="min-h-[44px] px-3 py-1 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-[11px] font-semibold hover:opacity-90 shrink-0 disabled:opacity-50"
                      >
                        {COPY_VI.auth.demoUserBtn}
                      </button>
                    </div>

                    <div className="p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <Stethoscope className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold truncate">
                            {COPY_VI.auth.demoExpertLabel}
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)] truncate">
                            {DEMO_ACCOUNTS.expert.email}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleQuickLogin("expert")}
                        className="min-h-[44px] px-3 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 shrink-0 disabled:opacity-50"
                      >
                        {COPY_VI.auth.demoExpertBtn}
                      </button>
                    </div>

                    <div className="p-2 rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
                        <div className="min-w-0">
                          <p className="text-[11px] font-semibold truncate">
                            {COPY_VI.auth.demoAdminLabel}
                          </p>
                          <p className="text-[10px] text-[var(--text-secondary)] truncate">
                            {DEMO_ACCOUNTS.admin.email}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isSubmitting}
                        onClick={() => handleQuickLogin("admin")}
                        className="min-h-[44px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold hover:bg-amber-500 shrink-0 disabled:opacity-50"
                      >
                        {COPY_VI.auth.demoAdminBtn}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
