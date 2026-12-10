"use client";

import React from "react";
import { AdminExpertReviewSection } from "@/components/admin/AdminExpertReviewSection";
import { AdminProProfileChangesSection } from "@/components/admin/AdminProProfileChangesSection";
import { AdminSubpageLayout } from "@/components/admin/AdminSubpageLayout";

export default function AdminExpertsPage() {
  return (
    <AdminSubpageLayout
      title="Thẩm định & Duyệt Hồ sơ Chuyên gia"
      subtitle="Xem minh chứng hành nghề, phê duyệt hồ sơ đăng ký mới và kiểm duyệt thay đổi thông tin hồ sơ công khai của chuyên gia."
      requiredRoles={["ops_admin", "expert_reviewer"]}
    >
      <div className="space-y-6">
        <AdminProProfileChangesSection />
        <AdminExpertReviewSection />
      </div>
    </AdminSubpageLayout>
  );
}
