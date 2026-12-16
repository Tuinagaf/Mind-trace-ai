"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ChevronDown,
  Menu,
  X,
  LayoutDashboard,
  LogIn,
  ArrowRight,
  Brain,
  Sparkles,
  BookOpen,
  UserCheck,
  ClipboardList,
  BotMessageSquare,
  Layers,
  Eye,
  Heart,
  Zap,
  Activity,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { BrandLogo } from "@/components/ui/BrandLogo";

const KNOWLEDGE_ITEMS = [
  { label: "Hiệu ứng tâm lý", href: "/knowledge", desc: "Thiên kiến nhận thức & quy luật tâm lý", icon: Zap },
  { label: "Khoa học thần kinh", href: "/knowledge", desc: "Cơ chế não bộ, cortisol và giấc ngủ", icon: Brain },
  { label: "Nhận thức & Chú ý", href: "/knowledge", desc: "Tư duy, trí nhớ và cách diễn giải thế giới", icon: Eye },
  { label: "Hành vi & Cảm xúc", href: "/knowledge", desc: "Điều hòa cảm xúc, thói quen và stress", icon: Heart },
];

const TOOL_ITEMS = [
  { label: "Trợ lý AI Tâm sự", href: "/companion", desc: "Lắng nghe 24/7 đồng cảm, không phán xét", icon: BotMessageSquare },
  { label: "Đánh giá DASS-21", href: "/screening", desc: "21 câu chuẩn hóa Trầm cảm · Lo âu · Stress", icon: ClipboardList },
  { label: "Lộ trình thích ứng", href: "/wellness-plan", desc: "Tự điều chỉnh theo cảm xúc & năng lượng", icon: Activity },
  { label: "Rút bài Tarot 3D", href: "/tarot", desc: "Chiêm nghiệm nội tâm hàng ngày", icon: Layers },
  { label: "Kết nối Chuyên gia", href: "/experts", desc: "Đặt lịch & tư vấn 1-1 mã hóa", icon: UserCheck },
];

export function LandingHeader({
  themeSwitcher,
}: {
  themeSwitcher?: React.ReactNode;
} = {}) {
  const { isAuthenticated, adminRoles, expertApplicationStatus } = useAuth();
  const [openMenu, setOpenMenu] = useState<"knowledge" | "tools" | null>(null);
  const [mobileOpen, setMobileOpen] = useState(false);

  const dashboardHref =
    (adminRoles ?? []).length > 0
      ? "/admin"
      : expertApplicationStatus === "approved"
      ? "/professional"
      : "/dashboard";

  return (
    <header className="sticky top-0 z-40 bg-surface/95 backdrop-blur-md border-b border-border">
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
        <Link href="/" className="flex items-center gap-2 sm:gap-2.5 min-w-0 shrink">
          <BrandLogo size="sm" className="sm:hidden" />
          <BrandLogo size="md" className="hidden sm:flex" />
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-xs sm:text-sm tracking-wider text-ink truncate">MIND TRACE</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/15 text-primary border border-primary/30 shrink-0">
                AI
              </span>
            </div>
            <p className="text-[10px] text-ink-muted hidden sm:block truncate">
              Tâm Trí & Sức Khỏe Tinh Thần
            </p>
          </div>
        </Link>

        {/* Desktop Nav */}
        <nav className="hidden lg:flex items-center gap-1" onMouseLeave={() => setOpenMenu(null)}>
          <Link
            href="/"
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
          >
            Trang chủ
          </Link>

          {/* Knowledge Dropdown */}
          <div className="relative" onMouseEnter={() => setOpenMenu("knowledge")}>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "knowledge" ? null : "knowledge"))}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-1 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              <span>Kiến thức tâm lý</span>
              <ChevronDown className="w-3.5 h-3.5 text-ink-muted" />
            </button>
            {openMenu === "knowledge" && (
              <div className="absolute left-0 top-full pt-2 w-80 z-50">
                <div className="astra-card p-2 space-y-1">
                  {KNOWLEDGE_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        onClick={() => setOpenMenu(null)}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-surface-muted transition-colors"
                      >
                        <Icon className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-ink">{item.label}</p>
                          <p className="text-[11px] text-ink-muted">{item.desc}</p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Tools Dropdown */}
          <div className="relative" onMouseEnter={() => setOpenMenu("tools")}>
            <button
              type="button"
              onClick={() => setOpenMenu((m) => (m === "tools" ? null : "tools"))}
              className="px-3.5 py-2 rounded-xl text-xs font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-1 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-primary" />
              <span>Công cụ tâm lý</span>
              <ChevronDown className="w-3.5 h-3.5 text-ink-muted" />
            </button>
            {openMenu === "tools" && (
              <div className="absolute left-0 top-full pt-2 w-80 z-50">
                <div className="astra-card p-2 space-y-1">
                  {TOOL_ITEMS.map((item) => {
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.label}
                        href={item.href}
                        onClick={() => setOpenMenu(null)}
                        className="flex items-start gap-2.5 p-2.5 rounded-xl hover:bg-surface-muted transition-colors"
                      >
                        <Icon className="w-4 h-4 text-primary mt-0.5 shrink-0" />
                        <div>
                          <p className="text-xs font-semibold text-ink">{item.label}</p>
                          <p className="text-[11px] text-ink-muted">{item.desc}</p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          <Link
            href="/community"
            className="px-3.5 py-2 rounded-xl text-xs font-semibold text-ink hover:bg-surface-muted transition-colors"
          >
            Cộng đồng
          </Link>
        </nav>

        {/* Right Actions */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {themeSwitcher ?? <ThemeSwitcher />}
          {isAuthenticated ? (
            <Link
              href={dashboardHref}
              className="min-h-[40px] px-2.5 sm:px-4 rounded-full bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
            >
              <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Vào không gian</span>
              <span className="sm:hidden">Mở app</span>
            </Link>
          ) : (
            <>
              <Link
                href="/login"
                className="hidden sm:inline-flex min-h-[40px] px-4 rounded-full border border-border bg-surface-muted text-ink text-xs font-semibold items-center gap-1.5 hover:border-primary transition-colors whitespace-nowrap"
              >
                <LogIn className="w-3.5 h-3.5 shrink-0" />
                <span>Đăng nhập</span>
              </Link>
              <Link
                href="/register"
                className="min-h-[40px] px-2.5 sm:px-4 rounded-full bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 transition-opacity whitespace-nowrap"
              >
                <span>Bắt đầu</span>
                <ArrowRight className="w-3.5 h-3.5 shrink-0" />
              </Link>
            </>
          )}

          <button
            type="button"
            aria-label="Mở menu di động"
            onClick={() => setMobileOpen((v) => !v)}
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl border border-border text-ink"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="lg:hidden border-t border-border bg-surface px-4 py-3 space-y-2">
          <Link href="/knowledge" onClick={() => setMobileOpen(false)} className="block py-2 text-xs font-semibold text-ink">
            Thư viện Kiến thức Tâm lý
          </Link>
          <Link href="/screening" onClick={() => setMobileOpen(false)} className="block py-2 text-xs font-semibold text-ink">
            Đánh giá DASS-21
          </Link>
          <Link href="/tarot" onClick={() => setMobileOpen(false)} className="block py-2 text-xs font-semibold text-ink">
            Rút bài Tarot 3D hàng ngày
          </Link>
          <Link href="/login" onClick={() => setMobileOpen(false)} className="block py-2 text-xs font-semibold text-primary">
            Đăng nhập / Đăng ký
          </Link>
        </div>
      )}
    </header>
  );
}
