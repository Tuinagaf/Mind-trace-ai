import React from "react";
import { cn } from "@/lib/utils";

export interface CardProps extends React.HTMLAttributes<HTMLDivElement> {}

export function Card({ className, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        "rounded-[20px] bg-[var(--surface)] border border-[var(--border-token)] shadow-[0_1px_2px_rgba(46,58,51,0.06)] p-6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  );
}
