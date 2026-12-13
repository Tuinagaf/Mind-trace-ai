"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Search,
  Sparkles,
  PhoneCall,
  Menu,
  X,
  ShieldAlert,
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { CRISIS_HOTLINE_VI } from "@/lib/utils";
import { NotificationBell } from "./NotificationBell";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { COPY_VI } from "../../../../shared/copy/vi";

interface NavbarProps {
  onToggleMobileMenu?: () => void;
}

export function Navbar({ onToggleMobileMenu }: NavbarProps) {
  const pathname = usePathname();
  const { user } = useAuth();
  const [showCrisisModal, setShowCrisisModal] = useState(false);

  // Derive breadcrumb from pathname
  const getBreadcrumbTitle = () => {
    switch (pathname) {
      case "/":
      case "/dashboard":
        return "Tổng quan";
      case "/companion":
        return "Trợ lý AI Tâm sự";
      case "/screening":
        return "Kiểm tra tâm lý chuẩn hóa";
      case "/wellness-plan":
        return COPY_VI.wellnessPlan.pageTitle;
      case "/ai-analysis":
        return "Phân tích cảm xúc & Ngôn ngữ AI";
      case "/journal":
        return "Nhật ký cảm xúc riêng tư";
      case "/history":
        return "Lịch sử phân tích & Sàng lọc";
      case "/support-centers":
        return "Tìm cơ sở hỗ trợ tâm lý";
      case "/community":
        return "Cộng đồng chia sẻ tích cực";
      case "/experts":
        return "Danh bạ chuyên gia tư vấn";
      case "/appointments":
        return "Lịch tư vấn cá nhân";
      case "/consultation-chat":
        return COPY_VI.consultationChat.pageTitle;
      case "/professional":
        return "Lịch làm việc & Cổng chuyên gia";
      case "/professional/profile":
        return "Hồ sơ chuyên môn & Ngày nghỉ";
      case "/professional/availability":
        return "Lịch rảnh / Cố định / Bận";
      case "/professional/clients":
        return "Phân tích & Chỉ số khách hàng";
      case "/professional/messages":
        return "Tin nhắn khách hàng 1-1";
      case "/messages":
        return "Tin nhắn & Bạn bè cộng đồng";
      case "/vip":
        return "Gói Thành viên VIP (Demo)";
      case "/admin":
        return "Tổng quan quản trị";
      case "/admin/users":
        return "Phân quyền tài khoản";
      case "/admin/experts":
        return "Thẩm định chuyên gia";
      case "/admin/appeals":
        return "Xử lý kháng cáo";
      case "/admin/reports":
        return "Kiểm duyệt báo cáo";
      case "/admin/notifications":
        return "Phát thông báo hệ thống";
      case "/admin/operations":
        return "Vận hành, VIP & Khẩn cấp";
      case "/admin/knowledge":
        return "Quản lý kiến thức";
      case "/admin/audit":
        return "Nhật ký kiểm toán (Audit)";
      case "/tarot":
        return "Tarot chiêm nghiệm nội tâm";
      case "/numerology":
        return "Thần số học & Khám phá bản thân";
      case "/profile":
        return "Hồ sơ cá nhân";
      case "/settings":
        return "Cài đặt & Bảo mật";
      case "/login":
        return "Đăng nhập";
      case "/register":
        return "Đăng ký";
      default:
        return COPY_VI.nav.brand;
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 h-16 bg-surface/95 backdrop-blur-md border-b border-border px-3 sm:px-4 lg:px-8 flex items-center justify-between gap-2 transition-colors duration-200 motion-reduce:transition-none">
        {/* Left: Mobile Toggle & Breadcrumb */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 xl:flex-none">
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label="Mở menu điều hướng"
            className="lg:hidden min-h-[44px] min-w-[44px] shrink-0 flex items-center justify-center p-2 text-ink-muted hover:text-ink hover:bg-surface-muted rounded-lg transition-colors motion-reduce:transition-none"
          >
            <Menu className="w-5 h-5" />
          </button>
          <div className="flex items-center gap-2 min-w-0">
            <Link
              href="/dashboard"
              className="flex items-center gap-2 hover:opacity-90 transition-opacity motion-reduce:transition-none shrink-0"
            >
              <BrandLogo size="xs" />
              <span className="text-xs font-medium text-ink-muted hidden md:inline whitespace-nowrap">
                {COPY_VI.nav.brandShort}
              </span>
            </Link>
            <span className="text-xs text-ink-muted hidden md:inline shrink-0">/</span>
            <span className="text-xs sm:text-sm font-semibold text-ink truncate">
              {getBreadcrumbTitle()}
            </span>
          </div>
        </div>

        {/* Center: Search input (desktop xl+ to avoid crowding tablet viewports) */}
        <div className="hidden xl:flex items-center flex-1 max-w-md mx-4">
          <div className="relative w-full">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Tìm kiếm nhật ký, chuyên gia, trắc nghiệm tâm lý..."
              className="w-full bg-[var(--surface-secondary)] border border-[var(--border)] text-ink placeholder:text-ink-muted text-xs rounded-full pl-10 pr-4 py-2 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-all duration-200 motion-reduce:transition-none"
            />
          </div>
        </div>

        {/* Right Action Icons */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {/* Crisis Hotline Button */}
          <button
            type="button"
            onClick={() => setShowCrisisModal(true)}
            className="min-h-[40px] sm:min-h-[44px] min-w-[40px] flex items-center justify-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-[var(--terra-soft)] border border-accent/40 text-accent text-[11px] sm:text-xs font-semibold hover:opacity-90 transition-all duration-200 motion-reduce:transition-none whitespace-nowrap"
          >
            <PhoneCall className="w-3.5 h-3.5 shrink-0 animate-pulse motion-reduce:animate-none" />
            <span className="hidden lg:inline">Khẩn cấp: 1900 599 930</span>
            <span className="hidden sm:inline lg:hidden">1900 599 930</span>
            <span className="sm:hidden">1900</span>
          </button>

          {/* AI Shortcut Button */}
          <Link
            href="/companion"
            className="hidden md:flex min-h-[44px] items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-[var(--sage-soft)] border border-primary/25 text-primary text-xs font-semibold hover:opacity-90 transition-all duration-200 motion-reduce:transition-none whitespace-nowrap"
          >
            <Sparkles className="w-3.5 h-3.5 shrink-0" />
            <span>Trợ lý AI</span>
          </Link>

          {/* Theme Switcher */}
          <ThemeSwitcher />

          {/* Notifications Dropdown */}
          <NotificationBell />

          {/* User Avatar & Menu */}
          <Link
            href="/profile"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center gap-2 pl-1.5 sm:pl-2 border-l border-border text-left hover:opacity-90 transition-opacity shrink-0"
          >
            <div className="w-8 h-8 rounded-full overflow-hidden bg-surface-muted border border-primary/60 shrink-0">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.fullName} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs font-bold text-primary">
                  {user?.fullName.charAt(0) || "U"}
                </div>
              )}
            </div>
            <div className="hidden xl:block min-w-0 max-w-[140px]">
              <p className="text-xs font-medium text-ink leading-tight truncate">{user?.fullName || "Người dùng"}</p>
              <span className="text-[10px] text-primary font-medium block truncate">{user?.role || "USER"}</span>
            </div>
          </Link>
        </div>
      </header>

      {/* Emergency Helpline Modal */}
      {showCrisisModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-surface border border-accent rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setShowCrisisModal(false)}
              className="absolute top-4 right-4 text-ink-muted hover:text-ink"
            >
              <X className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-3 text-accent mb-4">
              <ShieldAlert className="w-7 h-7" />
              <h3 className="text-lg font-bold">Hỗ trợ khẩn cấp 24/7</h3>
            </div>
            <p className="text-xs text-ink-muted leading-relaxed mb-4">
              Nếu bạn hoặc người thân đang ở trong trạng thái nguy hiểm, suy nghĩ tiêu cực nghiêm trọng hoặc có ý định tự hại, xin vui lòng KHÔNG chịu đựng một mình. Hãy liên hệ ngay:
            </p>
            <div className="space-y-3 bg-canvas p-4 rounded-xl border border-border mb-5">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-xs text-ink-muted">Đường dây nóng hỗ trợ tâm lý</p>
                  <p className="text-lg font-bold text-accent">{CRISIS_HOTLINE_VI.phone}</p>
                </div>
                <a
                  href={`tel:${CRISIS_HOTLINE_VI.phone}`}
                  className="px-3 py-1.5 rounded-lg bg-accent text-black font-semibold text-xs"
                >
                  Gọi ngay
                </a>
              </div>
              <div className="border-t border-border pt-2 flex items-center justify-between">
                <div>
                  <p className="text-xs text-ink-muted">Cấp cứu Y tế Quốc gia</p>
                  <p className="text-lg font-bold text-accent">{CRISIS_HOTLINE_VI.emergencyPhone}</p>
                </div>
                <a
                  href={`tel:${CRISIS_HOTLINE_VI.emergencyPhone}`}
                  className="px-3 py-1.5 rounded-lg bg-primary text-white font-semibold text-xs"
                >
                  Gọi 115
                </a>
              </div>
            </div>
            <p className="text-[11px] text-ink-muted text-center">
              MIND TRACE AI là công cụ hỗ trợ sức khỏe tinh thần, không thay thế cho can thiệp y tế khẩn cấp.
            </p>
          </div>
        </div>
      )}
    </>
  );
}

