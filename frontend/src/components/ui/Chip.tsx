import React from "react";
import { cn } from "@/lib/utils";

export interface ChipProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: "sage" | "terra";
}

export function Chip({ tone = "sage", className, children, ...props }: ChipProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-[999px] px-3 py-1 text-sm font-semibold text-[var(--sage-800)]",
        tone === "terra" ? "bg-[var(--terra-soft)]" : "bg-[var(--sage-soft)]",
        className
      )}
      {...props}
    >
      {children}
    </span>
  );
}
