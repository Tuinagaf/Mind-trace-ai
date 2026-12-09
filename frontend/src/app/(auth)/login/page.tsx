"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Lock,
  Mail,
  ShieldCheck,
  Stethoscope,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { COPY_VI } from "../../../../../shared/copy/vi";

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
  const [email, setEmail] = useState<string>(DEMO_ACCOUNTS.user.email);
  const [password, setPassword] = useState<string>(DEMO_ACCOUNTS.user.password);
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
        router.replace(res.redirectTo || "/dashboard");
      } else {
        setError(res.message || COPY_VI.auth.loginFailed);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleQuickLogin = async (kind: keyof typeof DEMO_ACCOUNTS) => {
    const account = DEMO_ACCOUNTS[kind];
    setError("");
    setEmail(account.email);
    setPassword(account.password);
    setIsSubmitting(true);
    try {
      const res = await login(account.email, account.password);
      if (res.ok) {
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
            {COPY_VI.auth.loginTitle}
          </h2>
          <p className="text-xs text-[var(--text-secondary)] mt-1">
            {COPY_VI.auth.loginSubtitle}
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-600 dark:text-rose-400 text-xs">
            {error}
          </div>
        )}

        {/* Demo, Expert & Admin Fast Login Pills (synced with thuanga12) */}
        <div className="space-y-2 mb-5">
          <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-[var(--primary)]/35 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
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
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-[var(--primary)] text-[var(--primary-foreground)] text-[11px] font-semibold hover:opacity-90 transition-opacity motion-reduce:transition-none shrink-0 disabled:opacity-50"
            >
              {COPY_VI.auth.demoUserBtn}
            </button>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-emerald-500/35 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Stethoscope className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-[var(--text-primary)] truncate">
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
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-[11px] font-semibold hover:bg-emerald-700 transition-colors motion-reduce:transition-none shrink-0 disabled:opacity-50"
            >
              {COPY_VI.auth.demoExpertBtn}
            </button>
          </div>

          <div className="p-2.5 rounded-xl bg-[var(--surface-secondary)] border border-amber-500/45 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0" />
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 truncate">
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
              className="min-h-[44px] px-3 py-1.5 rounded-lg bg-amber-400 text-slate-950 text-[11px] font-bold hover:bg-amber-500 transition-colors motion-reduce:transition-none shrink-0 disabled:opacity-50"
            >
              {COPY_VI.auth.demoAdminBtn}
            </button>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="text-xs text-[var(--text-secondary)] font-medium block mb-1.5">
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
                className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <div className="flex justify-between items-center mb-1.5">
              <label className="text-xs text-[var(--text-secondary)] font-medium">
                {COPY_VI.auth.passwordLabel}
              </label>
              <a
                href="#"
                className="min-h-[44px] inline-flex items-center text-[11px] text-[var(--primary)] font-medium hover:underline"
              >
                {COPY_VI.auth.forgotPassword}
              </a>
            </div>
            <div className="relative">
              <Lock className="w-4 h-4 text-[var(--text-secondary)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-secondary)]/70 focus:outline-none focus:border-[var(--primary)] transition-colors motion-reduce:transition-none"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={isSubmitting}
            className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 mt-2 disabled:opacity-60"
          >
            <span>
              {isSubmitting ? COPY_VI.auth.submittingLogin : COPY_VI.auth.loginSubmit}
            </span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </form>

        <div className="mt-6 pt-4 border-t border-[var(--border)] text-center text-xs text-[var(--text-secondary)]">
          {COPY_VI.auth.noAccount}{" "}
          <Link
            href="/register"
            className="min-h-[44px] inline-flex items-center text-[var(--primary)] font-semibold hover:underline"
          >
            {COPY_VI.auth.registerFree}
          </Link>
        </div>

        <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-[var(--text-secondary)]">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
          <span>{COPY_VI.auth.privacyNotice}</span>
        </div>
      </div>
    </div>
  );
}
