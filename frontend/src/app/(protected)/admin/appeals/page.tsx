"use client";

import React from "react";
import { AdminAppealsSection } from "@/components/admin/AdminAppealsSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminAppealsPage() {
  return (
    <AdminSubpageLayout
      title="Xử lý kháng cáo chuyên gia"
      subtitle="Tiếp nhận và ra quyết định đối với các hồ sơ chuyên gia tạm ngưng gửi kháng cáo."
      requiredRoles={["ops_admin"]}
    >
      <AdminAppealsSection />
    </AdminSubpageLayout>
  );
}
