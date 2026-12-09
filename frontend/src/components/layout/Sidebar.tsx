"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/lib/utils";
import {
  type BadgeTone,
  filterMenuItemsByRole,
  getMenuItemsForSpace,
  MENU_ITEMS,
  SIDEBAR_SECTIONS,
} from "@/components/layout/menuItems";
import { useSpace } from "@/components/layout/SpaceContext";
import { EmptyState } from "@/components/ui/EmptyState";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { COPY_VI } from "../../../../shared/copy/vi";

function getBadgeToneClasses(tone?: BadgeTone): string {
  switch (tone) {
    case "mint":
      return "bg-[var(--sage-soft)] text-[var(--primary)] border border-[var(--primary)]/20";
    case "info":
      return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border border-sky-500/25";
    case "amber":
      return "bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/25";
    case "primary":
    default:
      return "bg-[var(--primary)] text-[var(--primary-foreground)]";
  }
}

export function Sidebar() {
  const pathname = usePathname();
  const { user, adminRoles, expertApplicationStatus, logout } = useAuth();
  const { activeSpace } = useSpace();

  const roleCtx = {
    adminRoles,
    expertApplicationStatus,
    userRole: user?.role,
  };
  const roleAllowedItems = filterMenuItemsByRole(MENU_ITEMS, roleCtx);
  const visibleItems = getMenuItemsForSpace(activeSpace, roleCtx, roleAllowedItems);

  const sectionOrder = [
    SIDEBAR_SECTIONS.overview,
    SIDEBAR_SECTIONS.mentalHealth,
    SIDEBAR_SECTIONS.community,
    SIDEBAR_SECTIONS.tarotAndConsult,
    SIDEBAR_SECTIONS.account,
    SIDEBAR_SECTIONS.expertWorkspace,
  ];

  return (
    <aside className="fixed inset-y-0 left-0 w-64 bg-[var(--sidebar)] border-r border-border flex flex-col z-30 select-none transition-colors duration-200 motion-reduce:transition-none">
      {/* Brand */}
      <Link
        href="/dashboard"
        className="px-5 py-4 flex items-center gap-3 border-b border-border hover:bg-surface-muted/60 transition-colors motion-reduce:transition-none"
      >
        <BrandLogo size="md" />
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="font-bold text-sm tracking-wider text-ink">
              {COPY_VI.nav.brandName}
            </span>
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded border bg-primary/10 text-primary border-primary/25">
              {COPY_VI.nav.brandBadge}
            </span>
          </div>
          <p className="text-[11px] text-ink-muted truncate">
            {COPY_VI.nav.brandTagline}
          </p>
        </div>
      </Link>

      {/* Navigation Sections */}
      <div className="flex-1 overflow-y-auto py-4 px-3 space-y-5">
        {visibleItems.length === 0 ? (
          <EmptyState
            title={COPY_VI.space.inDevelopmentTitle}
            description={COPY_VI.space.inDevelopmentDesc}
            className="p-4"
          />
        ) : (
          sectionOrder.map((sectionTitle) => {
            const items = visibleItems.filter((item) => item.section === sectionTitle);
            if (items.length === 0) return null;
            return (
              <div key={sectionTitle} className="space-y-1">
                <p className="px-3 text-[10px] font-bold tracking-wider text-ink-muted uppercase mb-1.5">
                  {sectionTitle}
                </p>
                <div className="space-y-1">
                  {items.map((item) => {
                    const isActive = pathname === item.href;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                          "flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-medium transition-colors motion-reduce:transition-none group",
                          isActive
                            ? "bg-[var(--sage-soft)] text-ink border border-primary/35 font-semibold"
                            : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                        )}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={cn(
                              "w-4 h-4 shrink-0 transition-colors motion-reduce:transition-none",
                              isActive ? "text-primary" : "text-ink-muted group-hover:text-primary"
                            )}
                          />
                          <span className="truncate">{item.name}</span>
                        </div>
                        {item.badge && (
                          <span
                            className={cn(
                              "text-[9px] px-1.5 py-0.5 rounded font-bold uppercase shrink-0",
                              getBadgeToneClasses(item.badgeTone)
                            )}
                          >
                            {item.badge}
                          </span>
                        )}
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* User Profile Footer */}
      <div className="p-3 border-t border-border bg-[var(--bg)]/70">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-full overflow-hidden bg-surface-muted border border-primary/50 flex-shrink-0">
              {user?.avatarUrl ? (
                <img src={user.avatarUrl} alt={user.fullName} className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center text-xs font-bold text-primary">
                  {user?.fullName?.charAt(0) || "U"}
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-medium text-ink truncate">
                {user?.fullName || COPY_VI.nav.guest}
              </p>
              {user?.email && (
                <p className="text-[10px] text-ink-muted truncate">{user.email}</p>
              )}
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            title={COPY_VI.nav.logout}
            aria-label={COPY_VI.nav.logout}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors motion-reduce:transition-none shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
