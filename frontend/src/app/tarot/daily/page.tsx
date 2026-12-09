"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Layers, Compass, Sparkles } from "lucide-react";
import { LandingHeader } from "@/components/landing/LandingHeader";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { DailyTarotExperience } from "@/components/tarot/DailyTarotExperience";

export default function DailyTarotPublicPage() {
  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text-primary)] relative overflow-x-hidden">
      <LandingHeader themeSwitcher={<ThemeSwitcher />} />

      <main className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10 relative z-10">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-2 text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors motion-reduce:transition-none"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Quay về Trang chủ</span>
          </Link>
        </div>

        <DailyTarotExperience variant="page" />

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-4">
          <Link
            href="/tarot"
            className="p-5 rounded-2xl bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)]/60 transition-all flex items-start gap-4 group"
          >
            <div className="w-11 h-11 rounded-xl bg-[var(--sage-soft)] border border-[var(--primary)]/25 flex items-center justify-center shrink-0">
              <Layers className="w-5 h-5 text-[var(--primary)]" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--primary)] transition-colors flex items-center gap-2">
                <span>Tarot chuyên sâu (3 lá &amp; 5 lá VIP)</span>
                <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                  USER / VIP
                </span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                Đăng nhập để lưu lịch sử trải bài và mở khóa trải bài 5 lá theo chủ đề Tình cảm, Công việc &amp; Phát triển bản thân.
              </p>
            </div>
          </Link>

          <Link
            href="/numerology"
            className="p-5 rounded-2xl bg-[var(--card)] border border-[var(--border)] hover:border-[var(--primary)]/60 transition-all flex items-start gap-4 group"
          >
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 border border-sky-500/30 flex items-center justify-center shrink-0">
              <Compass className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[var(--text-primary)] group-hover:text-[var(--primary)] transition-colors flex items-center gap-2">
                <span>Thần số học cá nhân</span>
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              </h3>
              <p className="text-xs text-[var(--text-secondary)] mt-1 leading-relaxed">
                Khám phá con số chủ đạo, sứ mệnh và biểu đồ ngày sinh để hiểu sâu hơn xu hướng năng lượng của chính mình.
              </p>
            </div>
          </Link>
        </section>
      </main>
    </div>
  );
}
