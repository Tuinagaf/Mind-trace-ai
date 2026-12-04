"use client";

import React from "react";
import { AdminExpertReviewSection } from "@/components/admin/AdminExpertReviewSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminExpertsPage() {
  return (
    <AdminSubpageLayout
      title="Thẩm định hồ sơ chuyên gia"
      subtitle="Xem minh chứng hành nghề, phê duyệt hoặc từ chối hồ sơ đăng ký chuyên gia."
      requiredRoles={["ops_admin", "expert_reviewer"]}
    >
      <AdminExpertReviewSection />
    </AdminSubpageLayout>
  );
}
