import React from "react";
import { cn } from "@/lib/utils";

export type ButtonVariant = "primary" | "secondary" | "danger" | "ghost";

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  loading?: boolean;
  iconOnly?: boolean;
}

const VARIANT_CLASSES: Record<ButtonVariant, string> = {
  primary:
    "bg-[var(--sage-600)] text-[var(--primary-foreground)] hover:bg-[var(--primary-hover)] shadow-sm active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2",
  secondary:
    "bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border-strong)] hover:bg-[var(--sage-soft)] hover:border-[var(--primary)]/40 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2",
  danger:
    "bg-[var(--terra-600)] text-white hover:opacity-95 active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[var(--terra-600)] focus-visible:ring-offset-2",
  ghost:
    "bg-transparent text-[var(--sage-800)] hover:bg-[var(--surface-muted)] active:scale-[0.985] focus-visible:ring-2 focus-visible:ring-[var(--primary)] focus-visible:ring-offset-2",
};

export function Button({
  variant = "primary",
  loading = false,
  iconOnly = false,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  return (
    <button
      type={props.type ?? "button"}
      disabled={isDisabled}
      aria-busy={loading ? "true" : undefined}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-[14px] font-semibold transition-all duration-200 motion-reduce:transition-none focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed",
        iconOnly ? "h-10 w-10 p-0" : "px-4 py-2.5 text-sm",
        VARIANT_CLASSES[variant],
        className
      )}
      {...props}
    >
      {children}
    </button>
  );
}
