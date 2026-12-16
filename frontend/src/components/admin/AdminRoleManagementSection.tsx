"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Search, Check, Plus } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/apiClient";
import {
  grantUserAdminRole,
  listAdminUsers,
  revokeUserAdminRole,
  type AdminRoleName,
  type AdminUserItem,
} from "@/lib/adminUsersApi";

const ROLE_OPTIONS: Array<{
  role: AdminRoleName;
  label: string;
  desc: string;
}> = [
  { role: "ops_admin", label: "Quản trị vận hành", desc: "Toàn quyền KPI, phân quyền & Audit" },
  { role: "expert_reviewer", label: "Thẩm định chuyên gia", desc: "Duyệt / từ chối hồ sơ chuyên gia" },
  { role: "moderator", label: "Kiểm duyệt cộng đồng", desc: "Xử lý báo cáo bài viết vi phạm" },
  { role: "content_editor", label: "Biên tập kiến thức", desc: "Tạo & xuất bản bài viết kiến thức" },
];

export function AdminRoleManagementSection() {
  const { user: currentUser } = useAuth();
  const [search, setSearch] = useState("");
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const loadUsers = useCallback(async (q: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await listAdminUsers(q, 50, 0);
      setUsers(Array.isArray(res?.items) ? res.items : []);
      setTotal(res?.total ?? 0);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể tải danh sách tài khoản lúc này."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadUsers("");
  }, [loadUsers]);

  const handleToggleRole = async (target: AdminUserItem, role: AdminRoleName) => {
    const key = `${target.id}:${role}`;
    if (busyKey) return;
    const hasRoleNow = target.admin_roles.includes(role);
    setBusyKey(key);
    setError(null);
    setNotice(null);
    try {
      const res = hasRoleNow
        ? await revokeUserAdminRole(target.id, role)
        : await grantUserAdminRole(target.id, role);
      setUsers((prev) =>
        prev.map((u) =>
          u.id === target.id ? { ...u, admin_roles: res.admin_roles } : u
        )
      );
      setNotice(
        hasRoleNow
          ? `Đã thu hồi quyền "${role}" của ${target.full_name}.`
          : `Đã cấp quyền "${role}" cho ${target.full_name}.`
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể cập nhật phân quyền cho tài khoản này."
      );
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Card className="p-6 space-y-5" data-testid="admin-role-management-section">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary" />
            <span>Phân quyền Tài khoản (RBAC)</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Cấp hoặc thu hồi vai trò quản trị cho từng tài khoản ({total} tài khoản). Mọi thay đổi đều được ghi vào Nhật ký Audit.
          </p>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void loadUsers(search);
          }}
          className="flex items-center gap-2 w-full sm:w-auto"
        >
          <div className="relative flex-1 sm:flex-initial min-w-0">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm theo tên, email, vai trò..."
              className="min-h-[40px] w-full sm:w-56 bg-surface-muted border border-border rounded-xl pl-9 pr-3 text-xs text-ink focus:outline-none focus:border-primary"
            />
          </div>
          <button
            type="submit"
            className="min-h-[40px] px-3.5 rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 transition-opacity motion-reduce:transition-none"
          >
            Tìm
          </button>
        </form>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-2">
        {ROLE_OPTIONS.map((opt) => (
          <div
            key={opt.role}
            className="p-3 rounded-xl bg-surface-muted border border-border space-y-0.5"
          >
            <p className="text-xs font-semibold text-ink">{opt.label}</p>
            <p className="text-[11px] text-ink-muted">{opt.desc}</p>
          </div>
        ))}
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {notice && <Alert variant="info">{notice}</Alert>}

      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : users.length === 0 ? (
        <EmptyState
          title="Không tìm thấy tài khoản"
          description="Thử nhập từ khóa khác để tìm kiếm tài khoản."
        />
      ) : (
        <div className="space-y-3">
          {users.map((u) => {
            const isSelf = currentUser?.id === u.id;
            return (
              <div
                key={u.id}
                className="p-4 rounded-xl bg-surface-muted border border-border flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
              >
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-ink truncate">
                      {u.full_name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface border border-border text-ink-muted">
                      {u.base_role}
                    </span>
                    {isSelf && (
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-primary/15 text-primary border border-primary/30">
                        Tài khoản của bạn
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink-muted">{u.email_masked}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {ROLE_OPTIONS.map((opt) => {
                    const active = u.admin_roles.includes(opt.role);
                    const lockedSelfOps = isSelf && opt.role === "ops_admin";
                    const key = `${u.id}:${opt.role}`;
                    return (
                      <button
                        key={opt.role}
                        type="button"
                        disabled={Boolean(busyKey) || lockedSelfOps}
                        onClick={() => handleToggleRole(u, opt.role)}
                        title={
                          lockedSelfOps
                            ? "Không thể tự thu hồi quyền ops_admin của chính bạn"
                            : active
                            ? `Thu hồi ${opt.label}`
                            : `Cấp ${opt.label}`
                        }
                        className={`min-h-[36px] px-3 py-1.5 rounded-xl text-xs font-semibold border inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none disabled:opacity-50 ${
                          active
                            ? "bg-primary text-white border-primary"
                            : "bg-surface text-ink-muted border-border hover:border-primary hover:text-ink"
                        }`}
                      >
                        {active ? (
                          <Check className="w-3.5 h-3.5" />
                        ) : (
                          <Plus className="w-3.5 h-3.5" />
                        )}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Card>
  );
}
