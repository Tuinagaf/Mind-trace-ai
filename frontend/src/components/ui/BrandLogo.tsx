"use client";

import React from "react";
import { cn } from "@/lib/utils";
import { COPY_VI } from "../../../../shared/copy/vi";

interface BrandLogoProps {
  /**
   * Predefined sizing scales:
   * - xs: 28px (Compact mobile header / Navbar breadcrumb)
   * - sm: 34px (Compact pill / badge)
   * - md: 40px (Desktop Sidebar / MobileNav header)
   * - lg: 52px (Auth pages / Landing hero)
   * - xl: 68px (Feature showcase / Welcome)
   */
  size?: "xs" | "sm" | "md" | "lg" | "xl";
  className?: string;
  showGlow?: boolean;
}

const SIZE_MAP = {
  xs: "w-7 h-7",
  sm: "w-8 h-8",
  md: "w-10 h-10",
  lg: "w-14 h-14",
  xl: "w-16 h-16",
} as const;

export function BrandLogo({ size = "md", className, showGlow = false }: BrandLogoProps) {
  return (
    <div
      className={cn(
        "relative flex items-center justify-center shrink-0 select-none transition-transform duration-200 motion-reduce:transition-none",
        SIZE_MAP[size],
        showGlow && "rounded-2xl bg-primary/10 ring-1 ring-primary/20 p-1",
        className
      )}
    >
      <img
        src="/branding/logotachnen.png"
        alt={COPY_VI.nav.brandLogoAlt}
        className="w-full h-full object-contain drop-shadow-sm"
      />
    </div>
  );
}
