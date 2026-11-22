import React from "react";
import { cn } from "@/lib/utils";

export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "rounded-[20px] bg-[var(--surface)] border border-[var(--border-token)] p-8 text-center space-y-2",
        className
      )}
    >
      <h3 className="text-base font-bold text-[var(--sage-800)]">{title}</h3>
      {description && <p className="text-sm text-[var(--text-muted)]">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}

export interface LoadingSkeletonProps {
  lines?: number;
  className?: string;
}

export function LoadingSkeleton({ lines = 3, className }: LoadingSkeletonProps) {
  return (
    <div aria-busy="true" aria-live="polite" className={cn("space-y-3", className)}>
      {Array.from({ length: lines }).map((_, idx) => (
        <div
          key={idx}
          className="h-4 rounded-[12px] bg-[var(--surface-muted)] animate-pulse"
        />
      ))}
    </div>
  );
}
