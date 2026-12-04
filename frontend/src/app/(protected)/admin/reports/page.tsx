"use client";

import React from "react";
import { AdminReportsSection } from "@/components/admin/AdminReportsSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminReportsPage() {
  return (
    <AdminSubpageLayout
      title="Kiểm duyệt báo cáo cộng đồng"
      subtitle="Xử lý nhanh các báo cáo nội dung vi phạm trong khung thời gian SLA 24 giờ."
      requiredRoles={["ops_admin", "moderator"]}
    >
      <AdminReportsSection />
    </AdminSubpageLayout>
  );
}
