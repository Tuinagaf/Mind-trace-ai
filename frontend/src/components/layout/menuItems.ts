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
  BotMessageSquare,
  HeartHandshake,
  MessageSquare,
  Shield,
  ShieldCheck,
  FileWarning,
  Scale,
  BookMarked,
  ScrollText,
  CalendarClock,
  BarChart3,
  Bell,
  Crown,
  SlidersHorizontal,
  Timer,
} from "lucide-react";
import type React from "react";
import { COPY_VI } from "../../../../shared/copy/vi";

export type MenuRoleScope = "user" | "professional" | "admin";
export type BadgeTone = "primary" | "mint" | "info" | "amber";

export type ExpertApplicationStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "cancelled"
  | "suspended"
  | null;

export interface RoleNavContext {
  adminRoles: string[];
  expertApplicationStatus: ExpertApplicationStatus | undefined;
  userRole?: string | null;
}

export interface MenuItem {
  name: string;
  href: string;
  icon: React.ElementType;
  section: string;
  badge?: string;
  badgeTone?: BadgeTone;
  roleScope?: MenuRoleScope;
  allowedAdminRoles?: string[];
}

export const SIDEBAR_SECTIONS = {
  today: "Hôm nay",
  insights: "Đánh giá & Theo dõi",
  careAndSupport: "Chuyên gia & Hỗ trợ",
  community: "Cộng đồng & Kết nối",
  exploreAndAccount: "Khám phá & Tài khoản",
  expertWorkspace: COPY_VI.nav.sectionCommunityExperts,
  adminWorkspace: COPY_VI.nav.sectionOverview,
} as const;

const ADMIN_ROLE_SET = new Set([
  "ops_admin",
  "moderator",
  "content_editor",
  "expert_reviewer",
]);

export function hasAdminRole(adminRoles: string[] | undefined | null): boolean {
  if (!adminRoles || adminRoles.length === 0) return false;
  return adminRoles.some((r) => ADMIN_ROLE_SET.has(r));
}

export function isApprovedProfessional(
  expertApplicationStatus?: ExpertApplicationStatus,
  userRole?: string | null
): boolean {
  if (expertApplicationStatus === "approved") return true;
  if (
    expertApplicationStatus === "pending" ||
    expertApplicationStatus === "rejected" ||
    expertApplicationStatus === "cancelled" ||
    expertApplicationStatus === "suspended"
  ) {
    return false;
  }
  return (userRole || "").toLowerCase() === "professional";
}

export function canShowApplyExpertButton(
  expertApplicationStatus?: ExpertApplicationStatus
): boolean {
  return (
    !expertApplicationStatus ||
    expertApplicationStatus === "cancelled" ||
    expertApplicationStatus === "rejected"
  );
}

export function filterMenuItemsByRole(
  items: MenuItem[],
  ctx: RoleNavContext
): MenuItem[] {
  const showPro = isApprovedProfessional(ctx.expertApplicationStatus, ctx.userRole);
  const showAdmin = hasAdminRole(ctx.adminRoles);
  return items.filter((item) => {
    const scope = item.roleScope ?? "user";
    if (scope === "professional") return showPro;
    if (scope === "admin") {
      if (!showAdmin) return false;
      if (item.allowedAdminRoles && item.allowedAdminRoles.length > 0) {
        return item.allowedAdminRoles.some((r) => ctx.adminRoles.includes(r));
      }
      return true;
    }
    return true;
  });
}

export function getMenuItemsForSpace(
  space: "user" | "expert" | "admin",
  ctx: RoleNavContext,
  items: MenuItem[] = MENU_ITEMS
): MenuItem[] {
  const roleAllowed = filterMenuItemsByRole(items, ctx);
  if (space === "expert") {
    return roleAllowed.filter((item) => item.roleScope === "professional");
  }
  if (space === "admin") {
    return roleAllowed.filter((item) => item.roleScope === "admin");
  }
  return roleAllowed.filter((item) => (item.roleScope ?? "user") === "user");
}

export const MENU_ITEMS: MenuItem[] = [
  // 1. HÔM NAY (Nhịp chăm sóc hằng ngày)
  {
    name: COPY_VI.nav.dashboard,
    href: "/dashboard",
    icon: LayoutDashboard,
    section: SIDEBAR_SECTIONS.today,
  },
  {
    name: COPY_VI.nav.companion,
    href: "/companion",
    icon: BotMessageSquare,
    section: SIDEBAR_SECTIONS.today,
    badge: "AI",
    badgeTone: "primary",
  },
  {
    name: COPY_VI.nav.wellnessPlan,
    href: "/wellness-plan",
    icon: HeartHandshake,
    section: SIDEBAR_SECTIONS.today,
    badge: COPY_VI.nav.wellnessBadge,
    badgeTone: "mint",
  },
  {
    name: COPY_VI.nav.journal,
    href: "/journal",
    icon: BookOpen,
    section: SIDEBAR_SECTIONS.today,
  },

  // 2. ĐÁNH GIÁ & THEO DÕI (Sàng lọc & Phân tích cảm xúc)
  {
    name: COPY_VI.nav.screening,
    href: "/screening",
    icon: ClipboardList,
    section: SIDEBAR_SECTIONS.insights,
    badge: "DASS-21",
    badgeTone: "primary",
  },
  {
    name: COPY_VI.nav.aiAnalysis,
    href: "/ai-analysis",
    icon: Sparkles,
    section: SIDEBAR_SECTIONS.insights,
  },
  {
    name: COPY_VI.nav.history,
    href: "/history",
    icon: History,
    section: SIDEBAR_SECTIONS.insights,
  },

  // 3. CHUYÊN GIA & HỖ TRỢ (Tư vấn 1-1 & Y tế chính thống)
  {
    name: COPY_VI.nav.experts,
    href: "/experts",
    icon: UserCheck,
    section: SIDEBAR_SECTIONS.careAndSupport,
    badge: "1-1",
    badgeTone: "amber",
  },
  {
    name: COPY_VI.nav.appointments,
    href: "/appointments",
    icon: Calendar,
    section: SIDEBAR_SECTIONS.careAndSupport,
  },
  {
    name: "Tổng quan phiên",
    href: "/sessions",
    icon: Timer,
    section: SIDEBAR_SECTIONS.careAndSupport,
    badge: "Chi tiết",
    badgeTone: "mint",
  },
  {
    name: COPY_VI.nav.consultationChat,
    href: "/consultation-chat",
    icon: MessageSquare,
    section: SIDEBAR_SECTIONS.careAndSupport,
    badge: COPY_VI.nav.consultationChatBadge,
    badgeTone: "info",
  },
  {
    name: "Cơ sở hỗ trợ tâm lý",
    href: "/support-centers",
    icon: ShieldCheck,
    section: SIDEBAR_SECTIONS.careAndSupport,
    badge: "Xác minh",
    badgeTone: "mint",
  },

  // 4. CỘNG ĐỒNG & KẾT NỐI (Mạng xã hội tích cực)
  {
    name: COPY_VI.nav.community,
    href: "/community",
    icon: Users,
    section: SIDEBAR_SECTIONS.community,
  },
  {
    name: "Tin nhắn & Bạn bè",
    href: "/messages",
    icon: MessageSquare,
    section: SIDEBAR_SECTIONS.community,
    badge: "MỚI",
    badgeTone: "info",
  },

  // 5. KHÁM PHÁ & TÀI KHOẢN
  {
    name: COPY_VI.nav.tarot,
    href: "/tarot",
    icon: Layers,
    section: SIDEBAR_SECTIONS.exploreAndAccount,
  },
  {
    name: COPY_VI.nav.numerology,
    href: "/numerology",
    icon: Compass,
    section: SIDEBAR_SECTIONS.exploreAndAccount,
  },
  {
    name: "Nâng cấp VIP",
    href: "/vip",
    icon: Crown,
    section: SIDEBAR_SECTIONS.exploreAndAccount,
    badge: "VIP",
    badgeTone: "amber",
  },
  {
    name: COPY_VI.nav.profile,
    href: "/profile",
    icon: User,
    section: SIDEBAR_SECTIONS.exploreAndAccount,
  },
  {
    name: COPY_VI.nav.settings,
    href: "/settings",
    icon: Settings,
    section: SIDEBAR_SECTIONS.exploreAndAccount,
  },

  // KHÔNG GIAN CHUYÊN GIA
  {
    name: COPY_VI.nav.professional,
    href: "/professional",
    icon: HeartHandshake,
    section: SIDEBAR_SECTIONS.expertWorkspace,
    roleScope: "professional",
  },
  {
    name: "Hồ sơ & Ngày nghỉ",
    href: "/professional/profile",
    icon: UserCheck,
    section: SIDEBAR_SECTIONS.expertWorkspace,
    roleScope: "professional",
  },
  {
    name: "Lịch rảnh / Cố định",
    href: "/professional/availability",
    icon: CalendarClock,
    section: SIDEBAR_SECTIONS.expertWorkspace,
    roleScope: "professional",
  },
  {
    name: "Phân tích khách hàng",
    href: "/professional/clients",
    icon: BarChart3,
    section: SIDEBAR_SECTIONS.expertWorkspace,
    roleScope: "professional",
  },
  {
    name: "Tổng quan phiên",
    href: "/sessions",
    icon: Timer,
    section: SIDEBAR_SECTIONS.expertWorkspace,
    roleScope: "professional",
    badge: "Chi tiết",
    badgeTone: "mint",
  },
  {
    name: "Tin nhắn khách hàng",
    href: "/professional/messages",
    icon: MessageSquare,
    section: SIDEBAR_SECTIONS.expertWorkspace,
    roleScope: "professional",
    badge: "1-1",
    badgeTone: "info",
  },

  // KHÔNG GIAN QUẢN TRỊ
  {
    name: COPY_VI.admin.pageTitle,
    href: "/admin",
    icon: Shield,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
  },
  {
    name: "Phân quyền tài khoản",
    href: "/admin/users",
    icon: ShieldCheck,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin"],
  },
  {
    name: "Thẩm định chuyên gia",
    href: "/admin/experts",
    icon: UserCheck,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin", "expert_reviewer"],
  },
  {
    name: "Xử lý kháng cáo",
    href: "/admin/appeals",
    icon: Scale,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin"],
  },
  {
    name: "Kiểm duyệt báo cáo",
    href: "/admin/reports",
    icon: FileWarning,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin", "moderator"],
  },
  {
    name: "Phát thông báo",
    href: "/admin/notifications",
    icon: Bell,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin"],
  },
  {
    name: "Vận hành & Khẩn cấp",
    href: "/admin/operations",
    icon: SlidersHorizontal,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin"],
  },
  {
    name: "Quản lý kiến thức",
    href: "/admin/knowledge",
    icon: BookMarked,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin", "content_editor"],
  },
  {
    name: "Nhật ký Audit",
    href: "/admin/audit",
    icon: ScrollText,
    section: SIDEBAR_SECTIONS.adminWorkspace,
    roleScope: "admin",
    allowedAdminRoles: ["ops_admin"],
  },
];
