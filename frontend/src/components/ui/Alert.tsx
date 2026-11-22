import React from "react";
import { cn } from "@/lib/utils";

export type AlertVariant = "info" | "warning" | "crisis";

export interface AlertProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: AlertVariant;
}

const ALERT_CLASSES: Record<AlertVariant, string> = {
  info: "bg-[var(--sage-soft)] border border-[var(--border-token)] text-[var(--sage-800)]",
  warning: "bg-[var(--terra-soft)] border border-[var(--terra-600)] text-[var(--sage-800)]",
  crisis: "bg-[var(--terra-soft)] border-2 border-[var(--terra-600)] text-[var(--sage-800)]",
};

export function Alert({ variant = "info", className, children, ...props }: AlertProps) {
  return (
    <div
      role={variant === "crisis" ? "alert" : "status"}
      className={cn("rounded-[12px] p-4 text-sm font-medium", ALERT_CLASSES[variant], className)}
      {...props}
    >
      {children}
    </div>
  );
}
