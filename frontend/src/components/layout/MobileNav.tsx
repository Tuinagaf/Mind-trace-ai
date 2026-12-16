"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/lib/utils";
import { filterMenuItemsByRole, getMenuItemsForSpace, MENU_ITEMS } from "@/components/layout/menuItems";
import { useSpace } from "@/components/layout/SpaceContext";
import { EmptyState } from "@/components/ui/EmptyState";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { COPY_VI } from "../../../../shared/copy/vi";

interface MobileNavProps {
  isOpen: boolean;
  onClose: () => void;
}

export function MobileNav({ isOpen, onClose }: MobileNavProps) {
  const pathname = usePathname();
  const { user, adminRoles, expertApplicationStatus } = useAuth();
  const { activeSpace } = useSpace();

  if (!isOpen) return null;

  const roleCtx = {
    adminRoles,
    expertApplicationStatus,
    userRole: user?.role,
  };
  const roleAllowedItems = filterMenuItemsByRole(MENU_ITEMS, roleCtx);
  const visibleItems = getMenuItemsForSpace(activeSpace, roleCtx, roleAllowedItems);

  return (
    <div className="fixed inset-0 z-50 lg:hidden flex">
      {/* Backdrop */}
      <div className="fixed inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} />

      {/* Drawer content */}
      <div className="relative w-72 max-w-[85vw] bg-surface border-r border-border h-[100dvh] flex flex-col z-10 p-4 transition-colors duration-200 motion-reduce:transition-none">
        <div className="flex items-center justify-between pb-4 border-b border-border">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" />
            <div className="min-w-0">
              <span className="font-bold text-sm tracking-wider text-ink block leading-tight">
                {COPY_VI.nav.brand}
              </span>
              <span className="text-[10px] text-ink-muted block truncate">
                {COPY_VI.nav.brandTagline}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu"
            className="p-1.5 text-ink-muted hover:text-ink rounded-lg hover:bg-surface-muted transition-colors motion-reduce:transition-none"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 space-y-1">
          {visibleItems.length === 0 ? (
            <EmptyState
              title={COPY_VI.space.inDevelopmentTitle}
              description={COPY_VI.space.inDevelopmentDesc}
              className="p-4"
            />
          ) : (
            visibleItems.map((link) => {
              const Icon = link.icon;
              const isActive = pathname === link.href;
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={onClose}
                  className={cn(
                    "flex items-center gap-3 px-3 py-2.5 rounded-xl text-xs font-medium transition-colors motion-reduce:transition-none",
                    isActive
                      ? "bg-primary/10 text-ink border border-primary/40 font-semibold"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  )}
                >
                  <Icon className={cn("w-4 h-4 shrink-0", isActive ? "text-primary" : "text-ink-muted")} />
                  <span className="truncate">{link.name}</span>
                </Link>
              );
            })
          )}
        </nav>
      </div>
    </div>
  );
}
