import { apiClient } from "./apiClient";

export type AdminRoleName =
  | "ops_admin"
  | "expert_reviewer"
  | "moderator"
  | "content_editor";

export interface AdminUserItem {
  id: string;
  full_name: string;
  email_masked: string;
  base_role: string;
  admin_roles: AdminRoleName[];
  is_verified: boolean;
  created_at: string | null;
}

export interface AdminUsersListResponse {
  items: AdminUserItem[];
  total: number;
}

export async function listAdminUsers(
  search = "",
  limit = 50,
  offset = 0
): Promise<AdminUsersListResponse> {
  const qs = new URLSearchParams();
  qs.set("limit", String(limit));
  qs.set("offset", String(offset));
  if (search.trim()) qs.set("search", search.trim());
  return apiClient.get<AdminUsersListResponse>(
    `/api/v1/admin/users?${qs.toString()}`
  );
}

export async function grantUserAdminRole(
  userId: string,
  role: AdminRoleName
): Promise<{ user_id: string; admin_roles: AdminRoleName[] }> {
  return apiClient.post<{ user_id: string; admin_roles: AdminRoleName[] }>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/roles`,
    { role }
  );
}

export async function revokeUserAdminRole(
  userId: string,
  role: AdminRoleName
): Promise<{ user_id: string; admin_roles: AdminRoleName[] }> {
  return apiClient.delete<{ user_id: string; admin_roles: AdminRoleName[] }>(
    `/api/v1/admin/users/${encodeURIComponent(userId)}/roles/${encodeURIComponent(role)}`
  );
}
