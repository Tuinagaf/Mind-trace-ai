"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  LayoutDashboard,
  ClipboardList,
  Sparkles,
  BookOpen,
  History,
  Users,
  UserCheck,
  Calendar,
  Layers,
  Compass,
  User,
  Settings,
  LogOut,
  BotMessageSquare,
  ShieldCheck,
  HeartHandshake
} from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/lib/utils";

interface NavItem {
  name: string;
  href: string;
  icon: React.ElementType;
  badge?: string;
  badgeColor?: string;
}

interface NavSection {
  title: string;
  items: NavItem[];
}

export function Sidebar() {
  const pathname = usePathname();
  const { user, logout, setRole } = useAuth();

  const navSections: NavSection[] = [
    {
      title: "TỔNG QUAN",
      items: [
        { name: "Tổng quan", href: "/", icon: LayoutDashboard },
        { name: "Trợ lý AI Tâm sự", href: "/companion", icon: BotMessageSquare, badge: "AI", badgeColor: "bg-[#4A6B5D]" },
      ],
    },
    {
      title: "SỨC KHỎE TÂM TRÍ",
      items: [
        { name: "Kiểm tra tâm lý", href: "/screening", icon: ClipboardList, badge: "PHQ-9", badgeColor: "bg-[#6B8CAE]" },
        { name: "Phân tích cảm xúc AI", href: "/ai-analysis", icon: Sparkles },
        { name: "Nhật ký cảm xúc", href: "/journal", icon: BookOpen },
        { name: "Lịch sử phân tích", href: "/history", icon: History },
      ],
    },
    {
      title: "KẾT NỐI & HỖ TRỢ",
      items: [
        { name: "Cộng đồng chia sẻ", href: "/community", icon: Users },
        { name: "Tìm chuyên gia", href: "/experts", icon: UserCheck, badge: "Uy tín", badgeColor: "bg-[#C98A6B] text-black" },
        { name: "Lịch tư vấn", href: "/appointments", icon: Calendar },
      ],
    },
    {
      title: "TỰ KHÁM PHÁ",
      items: [
        { name: "Tarot chiêm nghiệm", href: "/tarot", icon: Layers },
        { name: "Thần số học", href: "/numerology", icon: Compass },
      ],
    },
    {
      title: "TÀI KHOẢN",
      items: [
        { name: "Hồ sơ cá nhân", href: "/profile", icon: User },
        { name: "Cài đặt & Quyền riêng tư", href: "/settings", icon: Settings },
      ],
    },
  ];

  return (
    <aside className="w-64 h-screen bg-[#FFFFFF] border-r border-[#E6E1D8] flex flex-col fixed left-0 top-0 z-40 select-none">
      {/* Brand Header */}
      <div className="p-5 border-b border-[#E6E1D8] flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#4A6B5D] via-[#6B8CAE] to-[#C98A6B] p-[1px] flex items-center justify-center">
          <div className="w-full h-full bg-[#FFFFFF] rounded-xl flex items-center justify-center">
            <Sparkles className="w-5 h-5 text-[#C98A6B] animate-pulse" />
          </div>
        </div>
        <div>
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-base tracking-wider text-[#232925]">MIND TRACE</span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[#F3EFE9] text-[#4A6B5D] border border-[#E6E1D8]">AI</span>
          </div>
          <p className="text-[11px] text-[#646D67]">Tâm Trí & Sức Khỏe Tinh Thần</p>
        </div>
      </div>

      {/* Navigation Links with custom scroll */}
      <div className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {navSections.map((section, idx) => (
          <div key={idx}>
            <p className="px-3 text-[10px] font-semibold text-[#646D67] tracking-wider uppercase mb-2">
              {section.title}
            </p>
            <div className="space-y-1">
              {section.items.map((item) => {
                const isActive = pathname === item.href;
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    className={cn(
                      "flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-all group",
                      isActive
                        ? "bg-[#F3EFE9] text-[#232925] border border-[#4A6B5D]/40"
                        : "text-[#646D67] hover:bg-[#F3EFE9] hover:text-[#232925]"
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <Icon
                        className={cn(
                          "w-4 h-4 transition-colors",
                          isActive ? "text-[#4A6B5D]" : "text-[#646D67] group-hover:text-[#232925]"
                        )}
                      />
                      <span>{item.name}</span>
                    </div>
                    {item.badge && (
                      <span
                        className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase bg-[#4A6B5D] text-white"
                      >
                        {item.badge}
                      </span>
                    )}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </div>

      {/* Role Switcher & User Profile Footer */}
      <div className="p-3 border-t border-[#E6E1D8] bg-[#FAF8F5] space-y-2.5">
        {/* Role perspective selector for demo */}
        <div className="flex items-center justify-between px-2 py-1 bg-[#FFFFFF] rounded border border-[#E6E1D8] text-[10px]">
          <span className="text-[#646D67] flex items-center gap-1">
            <ShieldCheck className="w-3 h-3 text-[#4A6B5D]" /> Vai trò:
          </span>
          <select
            value={user?.role || "USER"}
            onChange={(e) => setRole(e.target.value as any)}
            className="bg-transparent text-[#9A5D3F] font-medium outline-none cursor-pointer"
          >
            <option value="USER" className="bg-[#FFFFFF] text-[#232925]">Người dùng (USER)</option>
            <option value="PROFESSIONAL" className="bg-[#FFFFFF] text-[#232925]">Chuyên gia (PRO)</option>
            <option value="MODERATOR" className="bg-[#FFFFFF] text-[#232925]">Điều hành (MOD)</option>
            <option value="ADMIN" className="bg-[#FFFFFF] text-[#232925]">Quản trị (ADMIN)</option>
          </select>
        </div>

        {/* User preview */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full overflow-hidden bg-[#F3EFE9] border border-[#4A6B5D]/50 flex-shrink-0">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.fullName} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs font-bold text-[#4A6B5D]">
                  {user?.fullName.charAt(0) || "U"}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#232925] truncate">{user?.fullName || "Khách"}</p>
              <p className="text-[10px] text-[#646D67] truncate">{user?.email || "demo@mindtrace.ai"}</p>
            </div>
          </div>
          <button
            onClick={logout}
            title="Đăng xuất"
            className="p-1.5 rounded-lg text-[#646D67] hover:text-[#9A5D3F] hover:bg-[#F3EFE9] transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}

