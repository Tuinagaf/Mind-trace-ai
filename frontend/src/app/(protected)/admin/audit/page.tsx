"use client";

import React from "react";
import { AdminAuditLogsSection } from "@/components/admin/AdminAuditLogsSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminAuditPage() {
  return (
    <AdminSubpageLayout
      title="Nhật ký kiểm toán (Audit Logs)"
      subtitle="Theo dõi toàn bộ thao tác phân quyền, kiểm duyệt và xuất bản trên hệ thống."
      requiredRoles={["ops_admin"]}
    >
      <AdminAuditLogsSection />
    </AdminSubpageLayout>
  );
}
