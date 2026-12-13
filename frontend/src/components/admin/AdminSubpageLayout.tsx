"use client";

import React from "react";
import { hasAdminRole } from "@/components/layout/menuItems";
import { useSpace } from "@/components/layout/SpaceContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/features/auth/AuthContext";
import { COPY_VI } from "../../../../shared/copy/vi";

interface AdminSubpageLayoutProps {
  title: string;
  subtitle: string;
  requiredRoles?: string[];
  children: React.ReactNode;
}

export function AdminSubpageLayout({
  title,
  subtitle,
  requiredRoles,
  children,
}: AdminSubpageLayoutProps) {
  const { adminRoles } = useAuth();
  const { activeSpace, setSpace } = useSpace();

  const canAccessAdmin = hasAdminRole(adminRoles);
  const hasSpecificRole =
    !requiredRoles ||
    requiredRoles.length === 0 ||
    requiredRoles.some((r) => adminRoles.includes(r));

  if (!canAccessAdmin || !hasSpecificRole) {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <EmptyState
          title={COPY_VI.admin.noAccessTitle}
          description={COPY_VI.admin.noAccessDesc}
        />
      </main>
    );
  }

  if (activeSpace !== "admin") {
    return (
      <main className="mx-auto max-w-4xl px-4 py-8">
        <Card className="space-y-4 p-6">
          <h1 className="text-xl font-bold text-ink">{COPY_VI.admin.wrongSpaceTitle}</h1>
          <p className="text-sm text-ink-muted">{COPY_VI.admin.wrongSpaceDesc}</p>
          <Button
            type="button"
            variant="primary"
            onClick={() => setSpace("admin")}
            className="motion-reduce:transition-none"
          >
            {COPY_VI.admin.switchToAdminSpaceBtn}
          </Button>
        </Card>
      </main>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6 min-w-0">
      <header className="flex items-start sm:items-center gap-3 border-b border-border pb-4 min-w-0">
        <BrandLogo size="sm" showGlow />
        <div className="space-y-0.5 min-w-0">
          <h1 className="text-xl sm:text-2xl font-bold text-ink break-words">{title}</h1>
          <p className="text-xs sm:text-sm text-ink-muted leading-relaxed break-words">{subtitle}</p>
        </div>
      </header>
      <div className="min-w-0 space-y-6">{children}</div>
    </div>
  );
}
