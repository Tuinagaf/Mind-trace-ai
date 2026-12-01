"use client";

import React from "react";
import { AdminAppealsSection } from "@/components/admin/AdminAppealsSection";
import { AdminExpertReviewSection } from "@/components/admin/AdminExpertReviewSection";
import { AdminOverviewSection } from "@/components/admin/AdminOverviewSection";
import { AdminReportsSection } from "@/components/admin/AdminReportsSection";
import { hasAdminRole } from "@/components/layout/menuItems";
import { useSpace } from "@/components/layout/SpaceContext";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { useAuth } from "@/features/auth/AuthContext";
import { COPY_VI } from "../../../../../shared/copy/vi";

export default function AdminPage() {
  const { adminRoles } = useAuth();
  const { activeSpace, setSpace } = useSpace();

  const canAccessAdmin = hasAdminRole(adminRoles);

  if (!canAccessAdmin) {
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

  const isOpsAdmin = adminRoles.includes("ops_admin");
  const isExpertReviewer = adminRoles.includes("expert_reviewer");
  const isModerator = adminRoles.includes("moderator");

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <header className="flex items-center gap-3 border-b border-border pb-4">
        <BrandLogo size="sm" showGlow />
        <div className="space-y-0.5">
          <h1 className="text-2xl font-bold text-ink">{COPY_VI.admin.pageTitle}</h1>
          <p className="text-sm text-ink-muted">{COPY_VI.admin.pageSubtitle}</p>
        </div>
      </header>

      {isOpsAdmin && <AdminOverviewSection />}
      {isOpsAdmin && <AdminAppealsSection />}
      {(isOpsAdmin || isExpertReviewer) && <AdminExpertReviewSection />}
      {(isOpsAdmin || isModerator) && <AdminReportsSection />}
    </main>
  );
}
