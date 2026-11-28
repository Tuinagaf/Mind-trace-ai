"use client";

import React from "react";
import Link from "next/link";
import { BookOpen, Brain, Heart, LayoutDashboard, LogIn, PhoneCall, ShieldCheck, Sparkles } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../shared/copy/vi";

export default function LandingPage() {
  const { isAuthenticated } = useAuth();

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="border-b border-border bg-surface">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 font-bold text-ink">
            <Sparkles className="w-5 h-5 text-primary" />
            <span>{COPY_VI.landing.brand}</span>
          </div>
          <nav className="flex items-center gap-3">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-1.5"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>{COPY_VI.landing.enterAppCta}</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/login"
                  className="px-4 py-2 rounded-xl border border-border bg-surface-raised text-xs font-semibold text-ink hover:bg-surface-muted flex items-center gap-1.5"
                >
                  <LogIn className="w-4 h-4" />
                  <span>{COPY_VI.landing.loginCta}</span>
                </Link>
                <Link
                  href="/register"
                  className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold"
                >
                  {COPY_VI.landing.registerCta}
                </Link>
              </>
            )}
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto px-4 py-12 space-y-10">
        <section className="text-center space-y-4 max-w-2xl mx-auto">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-surface border border-border text-xs font-semibold text-primary">
            <ShieldCheck className="w-4 h-4" />
            <span>{COPY_VI.landing.badge}</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold text-ink leading-tight">
            {COPY_VI.landing.heroTitle}
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            {COPY_VI.landing.heroSubtitle}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            {isAuthenticated ? (
              <Link
                href="/dashboard"
                className="px-5 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-2"
              >
                <LayoutDashboard className="w-4 h-4" />
                <span>{COPY_VI.landing.enterAppCta}</span>
              </Link>
            ) : (
              <>
                <Link
                  href="/register"
                  className="px-5 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold"
                >
                  {COPY_VI.landing.registerCta}
                </Link>
                <Link
                  href="/login"
                  className="px-5 py-2.5 rounded-xl border border-border bg-surface-raised text-xs font-semibold text-ink hover:bg-surface-muted"
                >
                  {COPY_VI.landing.loginCta}
                </Link>
              </>
            )}
          </div>
        </section>

        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Card className="p-5 space-y-2">
            <BookOpen className="w-5 h-5 text-primary" />
            <h2 className="text-sm font-bold text-ink">{COPY_VI.landing.featureJournalTitle}</h2>
            <p className="text-xs text-ink-muted">{COPY_VI.landing.featureJournalDesc}</p>
          </Card>
          <Card className="p-5 space-y-2">
            <Brain className="w-5 h-5 text-primary" />
            <h2 className="text-sm font-bold text-ink">{COPY_VI.landing.featureScreeningTitle}</h2>
            <p className="text-xs text-ink-muted">{COPY_VI.landing.featureScreeningDesc}</p>
          </Card>
          <Card className="p-5 space-y-2">
            <Heart className="w-5 h-5 text-primary" />
            <h2 className="text-sm font-bold text-ink">{COPY_VI.landing.featureCompanionTitle}</h2>
            <p className="text-xs text-ink-muted">{COPY_VI.landing.featureCompanionDesc}</p>
          </Card>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="max-w-5xl mx-auto px-4 py-4 flex items-center justify-center gap-2 text-xs text-ink-muted">
          <PhoneCall className="w-4 h-4 text-primary" />
          <span>{COPY_VI.landing.crisisNote}</span>
        </div>
      </footer>
    </div>
  );
}
