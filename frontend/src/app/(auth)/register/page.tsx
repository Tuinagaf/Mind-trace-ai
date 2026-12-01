"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, ArrowRight, Lock, Mail, User } from "lucide-react";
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
          <div className="absolute -top-12 -left-12 w-36 h-36 rounded-full bg-primary/15 blur-2xl pointer-events-none" />

          <div className="text-center mb-6 flex flex-col items-center">
            <BrandLogo size="lg" showGlow className="mb-3" />
            <h2 className="text-xl font-extrabold text-ink">{COPY_VI.auth.registerTitle}</h2>
            <p className="text-xs text-ink-muted mt-1">{COPY_VI.auth.registerSubtitle}</p>
          </div>

          {error && (
            <div className="mb-4 p-3 rounded-xl bg-surface-muted border border-accent text-accent text-xs">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-3.5">
            <div>
              <label className="text-xs text-ink-muted font-medium block mb-1">{COPY_VI.auth.fullNameLabel}</label>
              <div className="relative">
                <User className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                  placeholder={COPY_VI.auth.fullNamePlaceholder}
                  className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>
            </div>

            <div>
              <label className="text-xs text-ink-muted font-medium block mb-1">{COPY_VI.auth.emailLabel}</label>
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
              <label className="text-xs text-ink-muted font-medium block mb-1">{COPY_VI.auth.passwordMinLabel}</label>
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

            <div>
              <label className="text-xs text-ink-muted font-medium block mb-1">{COPY_VI.auth.confirmPasswordLabel}</label>
              <div className="relative">
                <Lock className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  placeholder="••••••••"
                  className="w-full bg-surface-raised border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                />
              </div>
            </div>

            <div className="flex items-start gap-2 pt-1">
              <input
                type="checkbox"
                id="terms"
                checked={acceptedTerms}
                onChange={(e) => setAcceptedTerms(e.target.checked)}
                className="mt-0.5 accent-primary rounded cursor-pointer"
              />
              <label htmlFor="terms" className="text-[11px] text-ink-muted leading-snug cursor-pointer">
                {COPY_VI.auth.termsPrefix} <span className="text-primary">{COPY_VI.auth.termsLink}</span> {COPY_VI.auth.termsSuffix}
              </label>
            </div>

            <button
              type="submit"
              disabled={isLoading}
              className="w-full min-h-[44px] py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2 mt-3"
            >
              <span>{isLoading ? COPY_VI.auth.submittingRegister : COPY_VI.auth.registerSubmit}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="mt-5 pt-3 border-t border-border text-center text-xs text-ink-muted">
            {COPY_VI.auth.hasAccount}{" "}
            <Link href="/login" className="min-h-[44px] inline-flex items-center text-accent font-semibold hover:underline">
              {COPY_VI.auth.loginLink}
            </Link>
          </div>

          <div className="mt-4 p-2.5 rounded-xl bg-surface-muted border border-border flex items-start gap-2 text-[10px] text-ink-muted">
            <AlertCircle className="w-3.5 h-3.5 text-accent flex-shrink-0 mt-0.5" />
            <span>{COPY_VI.auth.expertNotice}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
