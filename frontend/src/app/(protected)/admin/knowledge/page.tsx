"use client";

import React from "react";
import { AdminKnowledgeSection } from "@/components/admin/AdminKnowledgeSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminKnowledgePage() {
  return (
    <AdminSubpageLayout
      title="Quản lý Thư viện Kiến thức"
      subtitle="Biên tập, lưu nháp và xuất bản bài viết tri thức sức khỏe tinh thần."
      requiredRoles={["ops_admin", "content_editor"]}
    >
      <AdminKnowledgeSection />
    </AdminSubpageLayout>
  );
}
