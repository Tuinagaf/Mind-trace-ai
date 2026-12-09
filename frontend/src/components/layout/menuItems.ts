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
} from "lucide-react";
import type React from "react";
import { COPY_VI } from "../../../../shared/copy/vi";

export type MenuRoleScope = "user" | "professional" | "admin";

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
  roleScope?: MenuRoleScope;
  allowedAdminRoles?: string[];
}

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
  { name: COPY_VI.nav.dashboard, href: "/dashboard", icon: LayoutDashboard, section: COPY_VI.nav.sectionOverview },
  { name: COPY_VI.nav.companion, href: "/companion", icon: BotMessageSquare, section: COPY_VI.nav.sectionOverview, badge: "AI" },
  { name: COPY_VI.nav.screening, href: "/screening", icon: ClipboardList, section: COPY_VI.nav.sectionMentalHealth, badge: "PHQ-9" },
  { name: COPY_VI.nav.wellnessPlan, href: "/wellness-plan", icon: HeartHandshake, section: COPY_VI.nav.sectionMentalHealth, badge: COPY_VI.nav.wellnessBadge },
  { name: COPY_VI.nav.aiAnalysis, href: "/ai-analysis", icon: Sparkles, section: COPY_VI.nav.sectionMentalHealth },
  { name: COPY_VI.nav.journal, href: "/journal", icon: BookOpen, section: COPY_VI.nav.sectionMentalHealth },
  { name: COPY_VI.nav.history, href: "/history", icon: History, section: COPY_VI.nav.sectionMentalHealth },
  { name: COPY_VI.nav.community, href: "/community", icon: Users, section: COPY_VI.nav.sectionCommunityExperts },
  { name: "Tin nhắn & Bạn bè", href: "/messages", icon: MessageSquare, section: COPY_VI.nav.sectionCommunityExperts, badge: "MỚI" },
  { name: COPY_VI.nav.experts, href: "/experts", icon: UserCheck, section: COPY_VI.nav.sectionCommunityExperts },
  { name: COPY_VI.nav.appointments, href: "/appointments", icon: Calendar, section: COPY_VI.nav.sectionCommunityExperts },
  { name: COPY_VI.nav.consultationChat, href: "/consultation-chat", icon: MessageSquare, section: COPY_VI.nav.sectionCommunityExperts, badge: COPY_VI.nav.consultationChatBadge },
  { name: COPY_VI.nav.professional, href: "/professional", icon: HeartHandshake, section: COPY_VI.nav.sectionCommunityExperts, roleScope: "professional" },
  { name: "Hồ sơ & Ngày nghỉ", href: "/professional/profile", icon: UserCheck, section: COPY_VI.nav.sectionCommunityExperts, roleScope: "professional" },
  { name: "Lịch rảnh / Cố định", href: "/professional/availability", icon: CalendarClock, section: COPY_VI.nav.sectionCommunityExperts, roleScope: "professional" },
  { name: "Phân tích khách hàng", href: "/professional/clients", icon: BarChart3, section: COPY_VI.nav.sectionCommunityExperts, roleScope: "professional" },
  { name: "Tin nhắn khách hàng", href: "/professional/messages", icon: MessageSquare, section: COPY_VI.nav.sectionCommunityExperts, roleScope: "professional", badge: "1-1" },
  { name: COPY_VI.admin.pageTitle, href: "/admin", icon: Shield, section: COPY_VI.nav.sectionOverview, roleScope: "admin" },
  { name: "Phân quyền tài khoản", href: "/admin/users", icon: ShieldCheck, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin"] },
  { name: "Thẩm định chuyên gia", href: "/admin/experts", icon: UserCheck, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin", "expert_reviewer"] },
  { name: "Xử lý kháng cáo", href: "/admin/appeals", icon: Scale, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin"] },
  { name: "Kiểm duyệt báo cáo", href: "/admin/reports", icon: FileWarning, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin", "moderator"] },
  { name: "Phát thông báo", href: "/admin/notifications", icon: Bell, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin"] },
  { name: "Vận hành & Khẩn cấp", href: "/admin/operations", icon: SlidersHorizontal, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin"] },
  { name: "Quản lý kiến thức", href: "/admin/knowledge", icon: BookMarked, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin", "content_editor"] },
  { name: "Nhật ký Audit", href: "/admin/audit", icon: ScrollText, section: COPY_VI.nav.sectionOverview, roleScope: "admin", allowedAdminRoles: ["ops_admin"] },
  { name: COPY_VI.nav.tarot, href: "/tarot", icon: Layers, section: COPY_VI.nav.sectionExploreAccount, badge: "3D" },
  { name: COPY_VI.nav.numerology, href: "/numerology", icon: Compass, section: COPY_VI.nav.sectionExploreAccount },
  { name: "Gói VIP (Demo)", href: "/vip", icon: Crown, section: COPY_VI.nav.sectionExploreAccount, badge: "DEMO" },
  { name: COPY_VI.nav.profile, href: "/profile", icon: User, section: COPY_VI.nav.sectionExploreAccount },
  { name: COPY_VI.nav.settings, href: "/settings", icon: Settings, section: COPY_VI.nav.sectionExploreAccount },
];
