"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, CheckCircle2, Lock, Mail, ShieldCheck } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function LoginPage() {
  const router = useRouter();
  const { login } = useAuth();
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
        router.replace(res.redirectTo || "/dashboard");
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
      router.replace("/dashboard");
    } else {
      setError(res.message || COPY_VI.auth.loginFailed);
    }
  };

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <div className="max-w-5xl w-full mx-auto px-4 pt-4 flex items-center justify-between">
        <Link
          href="/"
          className="min-h-[44px] inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink transition-colors motion-reduce:transition-none"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{COPY_VI.landing.backHome}</span>
        </Link>
        <ThemeSwitcher />
      </div>

      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md astra-card p-8 relative overflow-hidden">
          <div className="absolute -top-12 -right-12 w-36 h-36 rounded-full bg-primary/15 blur-2xl pointer-events-none" />

          <div className="text-center mb-6 flex flex-col items-center">
            <BrandLogo size="lg" showGlow className="mb-3" />
            <h2 className="text-xl font-extrabold text-ink">{COPY_VI.auth.loginTitle}</h2>
            <p className="text-xs text-ink-muted mt-1">{COPY_VI.auth.loginSubtitle}</p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-surface-muted border border-accent text-accent text-xs">
              {error}
            </div>
          )}

          {/* Demo Fast Login Pill - dev only */}
          {process.env.NODE_ENV !== "production" && (
            <div className="mb-5 p-3 rounded-xl bg-surface-muted border border-border flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold text-ink truncate">{COPY_VI.auth.demoButton}</p>
                  <p className="text-[10px] text-ink-muted truncate">{COPY_VI.auth.demoDevOnly}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleQuickDemo}
                className="min-h-[44px] px-3 py-1 rounded-lg bg-primary text-white text-[11px] font-medium hover:opacity-90 transition-opacity motion-reduce:transition-none shrink-0"
              >
                {COPY_VI.auth.demoButton}
              </button>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-xs text-ink-muted font-medium block mb-1.5">{COPY_VI.auth.emailLabel}</label>
              <div className="relative">
                <Mail className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  placeholder="name@example.com"
                  className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>
            </div>

            <div>
              <div className="flex justify-between items-center mb-1.5">
                <label className="text-xs text-ink-muted font-medium">{COPY_VI.auth.passwordLabel}</label>
                <a href="#" className="min-h-[44px] inline-flex items-center text-[11px] text-primary hover:underline">
                  {COPY_VI.auth.forgotPassword}
                </a>
              </div>
              <div className="relative">
                <Lock className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 mt-2"
            >
              <span>{isSubmitting ? COPY_VI.auth.submittingLogin : COPY_VI.auth.loginSubmit}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-border text-center text-xs text-ink-muted">
            {COPY_VI.auth.noAccount}{" "}
            <Link href="/register" className="min-h-[44px] inline-flex items-center text-accent font-semibold hover:underline">
              {COPY_VI.auth.registerFree}
            </Link>
          </div>

          <div className="mt-4 flex items-center justify-center gap-1.5 text-[10px] text-ink-muted">
            <ShieldCheck className="w-3.5 h-3.5 text-primary" />
            <span>{COPY_VI.auth.privacyNotice}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
