import React from "react";
import { cn } from "@/lib/utils";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {}

export function Card({ className, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[20px] bg-[var(--surface)] border border-[var(--border-token)] shadow-[var(--shadow-card)] p-6 transition-all duration-200 motion-reduce:transition-none",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
