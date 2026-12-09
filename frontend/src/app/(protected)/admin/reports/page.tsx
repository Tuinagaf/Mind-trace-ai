"use client";

import React from "react";
import { AdminAiSafetyAndUserReportsPanel } from "@/components/admin/AdminAiSafetyAndUserReportsPanel";
import { AdminReportsSection } from "@/components/admin/AdminReportsSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminReportsPage() {
  return (
    <AdminSubpageLayout
      title="Kiểm duyệt An toàn AI, Báo cáo Cộng đồng & Người dùng"
      subtitle="Quét bài viết độc hại bằng AI (có công tắc tiết kiệm quota), xử lý báo cáo người dùng kiểu Messenger và kiểm duyệt cộng đồng."
      requiredRoles={["ops_admin", "moderator"]}
    >
      <div className="space-y-6">
        <AdminAiSafetyAndUserReportsPanel />
        <AdminReportsSection />
      </div>
    </AdminSubpageLayout>
  );
}
