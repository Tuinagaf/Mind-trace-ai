"use client";

import React, { useState } from "react";
import { BookOpen, Dumbbell, Hash } from "lucide-react";
import { AdminCommunityKnowledgeApprovalCard } from "@/components/admin/AdminCommunityKnowledgeApprovalCard";
import { AdminCommunityKnowledgePublisher } from "@/components/admin/AdminCommunityKnowledgePublisher";
import { AdminKnowledgeSection } from "@/components/admin/AdminKnowledgeSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";
import { AdminWellnessExercisesSection } from "@/components/admin/AdminWellnessExercisesSection";
import { cn } from "@/lib/utils";

type KnowledgeStudioTab = "exercises" | "community_knowledge" | "rag_library";

export default function AdminKnowledgePage() {
  const [activeTab, setActiveTab] = useState<KnowledgeStudioTab>("exercises");

  return (
    <AdminSubpageLayout
      title="Trung tâm Biên tập Bài tập & Kiến thức"
      subtitle="Tạo và quản lý bài tập lộ trình cảm xúc kèm video YouTube, đăng bài #Kiến thức lên Cộng đồng và xuất bản thư viện tri thức AI."
      requiredRoles={["ops_admin", "content_editor", "moderator"]}
    >
      <div className="space-y-6">
        {/* Studio Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-2 p-1.5 rounded-2xl bg-[var(--surface-secondary)] border border-border">
          <button
            type="button"
            onClick={() => setActiveTab("exercises")}
            className={cn(
              "min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors",
              activeTab === "exercises"
                ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                : "text-ink-muted hover:text-ink hover:bg-[var(--card)]"
            )}
          >
            <Dumbbell className="w-4 h-4 shrink-0" />
            <span>Bài tập Lộ trình cảm xúc</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("community_knowledge")}
            className={cn(
              "min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors",
              activeTab === "community_knowledge"
                ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                : "text-ink-muted hover:text-ink hover:bg-[var(--card)]"
            )}
          >
            <Hash className="w-4 h-4 shrink-0" />
            <span>Đăng & Duyệt bài #Kiến thức Cộng đồng</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("rag_library")}
            className={cn(
              "min-h-[42px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors",
              activeTab === "rag_library"
                ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                : "text-ink-muted hover:text-ink hover:bg-[var(--card)]"
            )}
          >
            <BookOpen className="w-4 h-4 shrink-0" />
            <span>Thư viện Kiến thức AI (RAG)</span>
          </button>
        </div>

        {/* Tab Panels */}
        <div key={activeTab} className="tab-panel-enter space-y-6">
          {activeTab === "exercises" && <AdminWellnessExercisesSection />}

          {activeTab === "community_knowledge" && (
            <div className="space-y-6">
              <AdminCommunityKnowledgePublisher />
              <AdminCommunityKnowledgeApprovalCard />
            </div>
          )}

          {activeTab === "rag_library" && <AdminKnowledgeSection />}
        </div>
      </div>
    </AdminSubpageLayout>
  );
}
