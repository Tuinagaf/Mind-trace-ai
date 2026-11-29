"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Sparkles } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/lib/utils";
import { filterMenuItemsByRole, getMenuItemsForSpace, MENU_ITEMS } from "@/components/layout/menuItems";
import { useSpace } from "@/components/layout/SpaceContext";
import { EmptyState } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";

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
    COPY_VI.nav.sectionOverview,
    COPY_VI.nav.sectionMentalHealth,
    COPY_VI.nav.sectionCommunityExperts,
    COPY_VI.nav.sectionExploreAccount,
  ];

  return (
    <aside className="fixed inset-y-0 left-0 w-64 bg-surface border-r border-border flex flex-col z-30">
      {/* Brand */}
      <div className="h-16 px-5 flex items-center gap-2.5 border-b border-border">
        <div className="w-8 h-8 rounded-xl bg-primary/10 border border-primary/20 flex items-center justify-center">
          <Sparkles className="w-4 h-4 text-primary" />
        </div>
        <span className="font-bold text-sm tracking-wider text-ink">{COPY_VI.nav.brand}</span>
      </div>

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
                <p className="px-3 text-[10px] font-bold tracking-wider text-ink-muted uppercase">
                  {sectionTitle}
                </p>
                <div className="space-y-0.5">
                  {items.map((item) => {
                    const isActive = pathname === item.href;
                    const Icon = item.icon;
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        className={cn(
                          "flex items-center justify-between px-3 py-2.5 rounded-lg text-xs font-medium transition-all motion-reduce:transition-none group",
                          isActive
                            ? "bg-surface-muted text-ink border border-primary"
                            : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <Icon
                            className={cn(
                              "w-4 h-4 transition-colors motion-reduce:transition-none",
                              isActive ? "text-primary" : "text-ink-muted group-hover:text-ink"
                            )}
                          />
                          <span>{item.name}</span>
                        </div>
                        {item.badge && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded font-bold uppercase bg-primary text-white">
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
      <div className="p-3 border-t border-border bg-canvas">
        <div className="flex items-center justify-between">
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
            </div>
          </div>
          <button
            type="button"
            onClick={logout}
            title={COPY_VI.nav.logout}
            aria-label={COPY_VI.nav.logout}
            className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </aside>
  );
}
