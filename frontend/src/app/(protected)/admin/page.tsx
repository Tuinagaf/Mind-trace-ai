"use client";

import React, { useState } from "react";
import { AdminAuditLogsSection } from "@/components/admin/AdminAuditLogsSection";
import { AdminCommunityKnowledgePublisher } from "@/components/admin/AdminCommunityKnowledgePublisher";
import { AdminExpertReviewSection } from "@/components/admin/AdminExpertReviewSection";
import { AdminFinanceEscrowSection } from "@/components/admin/AdminFinanceEscrowSection";
import { AdminKnowledgeSection } from "@/components/admin/AdminKnowledgeSection";
import { AdminOverviewSection } from "@/components/admin/AdminOverviewSection";
import { AdminReportsSection } from "@/components/admin/AdminReportsSection";
import { AdminWellnessExercisesSection } from "@/components/admin/AdminWellnessExercisesSection";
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
  const [activeTab, setActiveTab] = useState<"all" | "finance" | "knowledge" | "exercises" | "audit">("all");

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
  const isContentEditor = adminRoles.includes("content_editor");

  return (
    <div className="mx-auto max-w-6xl space-y-6 min-w-0">
      <header className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4 border-b border-border pb-4 min-w-0">
        <div className="flex items-start sm:items-center gap-3 min-w-0">
          <BrandLogo size="sm" showGlow />
          <div className="space-y-0.5 min-w-0">
            <h1 className="text-xl sm:text-2xl font-bold text-ink break-words">{COPY_VI.admin.pageTitle}</h1>
            <p className="text-xs sm:text-sm text-ink-muted break-words">{COPY_VI.admin.pageSubtitle}</p>
          </div>
        </div>

        {(isOpsAdmin || isContentEditor) && (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab("all")}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                activeTab === "all"
                  ? "bg-primary text-white border-primary"
                  : "bg-surface-muted text-ink border-border hover:border-primary"
              }`}
            >
              Tổng hợp
            </button>
            {isOpsAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab("finance")}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                  activeTab === "finance"
                    ? "bg-primary text-white border-primary"
                    : "bg-surface-muted text-ink border-border hover:border-primary"
                }`}
              >
                Tài chính & Escrow
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab("knowledge")}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                activeTab === "knowledge"
                  ? "bg-primary text-white border-primary"
                  : "bg-surface-muted text-ink border-border hover:border-primary"
              }`}
            >
              Kiến thức
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("exercises")}
              className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                activeTab === "exercises"
                  ? "bg-primary text-white border-primary"
                  : "bg-surface-muted text-ink border-border hover:border-primary"
              }`}
            >
              Bài tập Lộ trình
            </button>
            {isOpsAdmin && (
              <button
                type="button"
                onClick={() => setActiveTab("audit")}
                className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
                  activeTab === "audit"
                    ? "bg-primary text-white border-primary"
                    : "bg-surface-muted text-ink border-border hover:border-primary"
                }`}
              >
                Audit Logs
              </button>
            )}
          </div>
        )}
      </header>

      <div key={activeTab} className="space-y-6 tab-panel-enter">
        {activeTab === "all" && (
          <>
            {isOpsAdmin && <AdminOverviewSection />}
            {!isOpsAdmin && isExpertReviewer && <AdminExpertReviewSection />}
            {!isOpsAdmin && isModerator && <AdminReportsSection />}
            {!isOpsAdmin && isContentEditor && <AdminKnowledgeSection />}
          </>
        )}

        {activeTab === "finance" && isOpsAdmin && <AdminFinanceEscrowSection />}

        {activeTab === "knowledge" && (isOpsAdmin || isContentEditor) && (
          <div className="space-y-6">
            <AdminCommunityKnowledgePublisher />
            <AdminKnowledgeSection />
          </div>
        )}

        {activeTab === "exercises" && (isOpsAdmin || isContentEditor) && (
          <AdminWellnessExercisesSection />
        )}

        {activeTab === "audit" && isOpsAdmin && <AdminAuditLogsSection />}
      </div>
    </div>
  );
}
