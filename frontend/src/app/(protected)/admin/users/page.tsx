"use client";

import React from "react";
import { AdminRoleManagementSection } from "@/components/admin/AdminRoleManagementSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminUsersRolePage() {
  return (
    <AdminSubpageLayout
      title="Phân quyền tài khoản"
      subtitle="Quản lý vai trò quản trị (RBAC) cho từng tài khoản với kiểm toán đầy đủ."
      requiredRoles={["ops_admin"]}
    >
      <AdminRoleManagementSection />
    </AdminSubpageLayout>
  );
}
