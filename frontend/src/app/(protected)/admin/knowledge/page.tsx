"use client";

import React from "react";
import { AdminCommunityKnowledgeApprovalCard } from "@/components/admin/AdminCommunityKnowledgeApprovalCard";
import { AdminKnowledgeSection } from "@/components/admin/AdminKnowledgeSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminKnowledgePage() {
  return (
    <AdminSubpageLayout
      title="Quản lý Thư viện Kiến thức & Duyệt bài Cộng đồng"
      subtitle="Phê duyệt bài viết #Kiến thức từ Chuyên gia/Thành viên và biên tập thư viện tri thức."
      requiredRoles={["ops_admin", "content_editor", "moderator"]}
    >
      <div className="space-y-6">
        <AdminCommunityKnowledgeApprovalCard />
        <AdminKnowledgeSection />
      </div>
    </AdminSubpageLayout>
  );
}
