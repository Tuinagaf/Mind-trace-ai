"use client";

import React from "react";
import { useRouter } from "next/navigation";
import { User, HeartHandshake, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSpace, type WorkspaceSpace } from "@/components/layout/SpaceContext";
import { COPY_VI } from "../../../../shared/copy/vi";

const SPACE_META: Record<
  WorkspaceSpace,
  { label: string; icon: React.ElementType; homeHref: string }
> = {
  user: { label: COPY_VI.space.userLabel, icon: User, homeHref: "/dashboard" },
  expert: { label: COPY_VI.space.expertLabel, icon: HeartHandshake, homeHref: "/professional" },
  admin: { label: COPY_VI.space.adminLabel, icon: Shield, homeHref: "/admin" },
};

export function SpaceSwitcher() {
  const router = useRouter();
  const { activeSpace, availableSpaces, setSpace } = useSpace();

  return (
    <div
      role="tablist"
      aria-label={COPY_VI.space.switcherAriaLabel}
      className="sticky top-16 z-20 flex flex-wrap items-center justify-between gap-2 px-3 sm:px-4 lg:px-8 py-2 bg-surface/95 backdrop-blur-md border-b border-border"
    >
      <div className="flex flex-wrap items-center gap-1.5 min-w-0">
        {availableSpaces.map((space) => {
          const meta = SPACE_META[space];
          const Icon = meta.icon;
          const selected = activeSpace === space;
          return (
            <button
              key={space}
              type="button"
              role="tab"
              aria-selected={selected}
              onClick={() => {
                setSpace(space);
                router.push(meta.homeHref);
              }}
              className={cn(
                "min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none whitespace-nowrap",
                selected
                  ? "bg-primary text-white border-primary"
                  : "bg-surface-muted text-ink-muted border-border hover:text-ink"
              )}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              <span>{meta.label}</span>
            </button>
          );
        })}
      </div>
      {availableSpaces.length > 1 && (
        <span className="hidden xl:inline text-[11px] text-ink-muted shrink-0">
          Chuyển chế độ linh hoạt • Thông báo đồng bộ trên toàn tài khoản
        </span>
      )}
    </div>
  );
}
