"use client";

import React from "react";
import { User, HeartHandshake, Shield } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSpace, type WorkspaceSpace } from "@/components/layout/SpaceContext";
import { COPY_VI } from "../../../../shared/copy/vi";

const SPACE_META: Record<
  WorkspaceSpace,
  { label: string; icon: React.ElementType }
> = {
  user: { label: COPY_VI.space.userLabel, icon: User },
  expert: { label: COPY_VI.space.expertLabel, icon: HeartHandshake },
  admin: { label: COPY_VI.space.adminLabel, icon: Shield },
};

export function SpaceSwitcher() {
  const { activeSpace, availableSpaces, setSpace } = useSpace();

  return (
    <div
      role="tablist"
      aria-label={COPY_VI.space.switcherAriaLabel}
      className="flex flex-wrap items-center gap-1.5 px-4 lg:px-8 py-2.5 bg-surface border-b border-border"
    >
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
            onClick={() => setSpace(space)}
            className={cn(
              "min-h-[36px] inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none",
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
  );
}
