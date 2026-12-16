"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Eye, Globe, Lock, Save, Shield, Users } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { apiRequest } from "@/lib/apiClient";
import { useAuth } from "@/features/auth/AuthContext";
import { cn } from "@/lib/utils";

interface ProfilePrivacyFields {
  show_bio: boolean;
  show_birth_date: boolean;
  show_gender: boolean;
  show_posts: boolean;
  show_role: boolean;
}

interface FriendPrivacyItem {
  friend_user_id: string;
  display_name: string;
  avatar_url: string | null;
  has_custom_override: boolean;
  can_view_profile: boolean;
  show_bio: boolean;
  show_birth_date: boolean;
  show_gender: boolean;
  show_posts: boolean;
}

export function ProfilePrivacySettingsSection() {
  const { user } = useAuth();
  const [visibility, setVisibility] = useState<"public" | "friends_only" | "private">("public");
  const [fields, setFields] = useState<ProfilePrivacyFields>({
    show_bio: true,
    show_birth_date: false,
    show_gender: true,
    show_posts: true,
    show_role: true,
  });
  const [friends, setFriends] = useState<FriendPrivacyItem[]>([]);
  const [savingGeneral, setSavingGeneral] = useState(false);
  const [savingFriendId, setSavingFriendId] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [privRes, friendsRes] = await Promise.allSettled([
        apiRequest<{ profile_visibility: "public" | "friends_only" | "private"; fields: ProfilePrivacyFields }>(
          "/api/v1/social/privacy/profile"
        ),
        apiRequest<FriendPrivacyItem[]>("/api/v1/social/privacy/friends"),
      ]);
      if (privRes.status === "fulfilled" && privRes.value) {
        setVisibility(privRes.value.profile_visibility || "public");
        if (privRes.value.fields) setFields(privRes.value.fields);
      }
      if (friendsRes.status === "fulfilled" && Array.isArray(friendsRes.value)) {
        setFriends(friendsRes.value);
      }
    } catch {
      // Ignore if unauthenticated in isolated test
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveGeneral = async () => {
    setSavingGeneral(true);
    setNotice(null);
    setError(null);
    try {
      await apiRequest("/api/v1/social/privacy/profile", {
        method: "PUT",
        body: { profile_visibility: visibility, ...fields },
      });
      setNotice("Đã lưu cài đặt quyền riêng tư trang cá nhân!");
    } catch {
      setError("Không thể cập nhật quyền riêng tư trang cá nhân lúc này.");
    } finally {
      setSavingGeneral(false);
    }
  };

  const handleSaveFriend = async (f: FriendPrivacyItem) => {
    setSavingFriendId(f.friend_user_id);
    setNotice(null);
    setError(null);
    try {
      await apiRequest(`/api/v1/social/privacy/friends/${encodeURIComponent(f.friend_user_id)}`, {
        method: "PUT",
        body: {
          can_view_profile: f.can_view_profile,
          show_bio: f.show_bio,
          show_birth_date: f.show_birth_date,
          show_gender: f.show_gender,
          show_posts: f.show_posts,
        },
      });
      setNotice(`Đã cập nhật quyền xem trang cá nhân riêng cho ${f.display_name}.`);
    } catch {
      setError(`Không thể lưu quyền riêng cho ${f.display_name}.`);
    } finally {
      setSavingFriendId(null);
    }
  };

  const updateFriendToggle = (
    friendId: string,
    key: keyof Pick<FriendPrivacyItem, "can_view_profile" | "show_bio" | "show_birth_date" | "show_gender" | "show_posts">,
    val: boolean
  ) => {
    setFriends((prev) =>
      prev.map((item) => (item.friend_user_id === friendId ? { ...item, [key]: val } : item))
    );
  };

  return (
    <div className="astra-card p-6 space-y-6 border border-border bg-surface">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Shield className="w-4 h-4 text-primary" />
            <span>Quyền riêng tư Trang cá nhân & Phân quyền từng Bạn bè</span>
          </h2>
          <p className="text-xs text-ink-muted">
            Chọn ai được xem trang cá nhân của bạn, ẩn/hiện từng mục thông tin, và tùy chỉnh quyền riêng cho từng người bạn.
          </p>
        </div>
        {user?.id && (
          <Link
            href={`/users/${user.id}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-primary/40 bg-[var(--sage-soft)] text-primary text-xs font-bold hover:opacity-90 shrink-0"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Xem trang cá nhân của tôi</span>
            <ExternalLink className="w-3 h-3" />
          </Link>
        )}
      </div>

      {notice && <Alert variant="info">{notice}</Alert>}
      {error && <Alert variant="warning">{error}</Alert>}

      {/* 1. Overall Profile Visibility */}
      <div className="space-y-2.5">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
          1. Mức độ hiển thị toàn trang cá nhân
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
          {(
            [
              {
                val: "public",
                label: "Công khai",
                desc: "Mọi thành viên nhấn vào tên bạn đều xem được các mục bạn cho phép.",
                Icon: Globe,
              },
              {
                val: "friends_only",
                label: "Chỉ bạn bè",
                desc: "Người lạ không xem được; chỉ người đã kết bạn mới thấy trang cá nhân.",
                Icon: Users,
              },
              {
                val: "private",
                label: "Ẩn hoàn toàn",
                desc: "Khóa toàn bộ trang cá nhân — không ai khác có thể đọc hồ sơ của bạn.",
                Icon: Lock,
              },
            ] as const
          ).map(({ val, label, desc, Icon }) => {
            const active = visibility === val;
            return (
              <button
                key={val}
                type="button"
                onClick={() => setVisibility(val)}
                className={cn(
                  "text-left p-3.5 rounded-2xl border transition-all space-y-1",
                  active
                    ? "bg-[var(--sage-soft)] border-primary text-ink"
                    : "bg-[var(--surface-secondary)] border-border text-ink-muted hover:text-ink"
                )}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold text-ink">
                  <Icon className="w-4 h-4 text-primary" />
                  <span>{label}</span>
                </div>
                <p className="text-[11px] leading-relaxed">{desc}</p>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. Per-Field Visibility Toggles */}
      <div className="space-y-2.5">
        <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
          2. Chọn thông tin được phép hiển thị mặc định
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {(
            [
              ["show_bio", "Hiển thị tiểu sử (Bio)"],
              ["show_birth_date", "Hiển thị ngày sinh công khai"],
              ["show_gender", "Hiển thị giới tính công khai"],
              ["show_posts", "Hiển thị bài viết đã đăng"],
              ["show_role", "Hiển thị vai trò tài khoản"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between gap-2 p-3 rounded-xl border border-border bg-[var(--surface-secondary)]/60 cursor-pointer text-xs font-medium text-ink"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={fields[key]}
                onChange={(e) => setFields((prev) => ({ ...prev, [key]: e.target.checked }))}
                className="h-4 w-4 accent-[var(--primary)]"
              />
            </label>
          ))}
        </div>

        <div className="flex justify-end pt-1">
          <Button
            type="button"
            variant="primary"
            disabled={savingGeneral}
            onClick={() => void handleSaveGeneral()}
            className="text-xs px-4 py-2"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingGeneral ? "Đang lưu..." : "Lưu cài đặt chung"}</span>
          </Button>
        </div>
      </div>

      {/* 3. Per-Friend Visibility Overrides */}
      <div className="space-y-3 border-t border-border pt-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
            3. Tùy chỉnh quyền xem riêng cho từng người bạn ({friends.length})
          </p>
          <p className="text-[11px] text-ink-muted mt-0.5">
            Thiết lập này sẽ ghi đè cài đặt mặc định chỉ đối với người bạn tương ứng (ví dụ: cho bạn thân xem Ngày sinh nhưng ẩn với người khác).
          </p>
        </div>

        {friends.length === 0 ? (
          <p className="text-xs text-ink-muted rounded-xl border border-border bg-[var(--surface-secondary)]/45 p-4">
            Bạn chưa có bạn bè nào. Khi kết bạn ở mục <Link href="/messages" className="text-primary font-semibold hover:underline">Tin nhắn & Bạn bè</Link>, bạn có thể phân quyền riêng cho từng người tại đây.
          </p>
        ) : (
          <div className="space-y-3">
            {friends.map((f) => (
              <div
                key={f.friend_user_id}
                className="rounded-2xl border border-border bg-[var(--surface-secondary)]/55 p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link
                    href={`/users/${f.friend_user_id}`}
                    className="text-sm font-bold text-ink hover:text-primary hover:underline min-w-0 truncate"
                  >
                    {f.display_name}
                  </Link>
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={savingFriendId === f.friend_user_id}
                    onClick={() => void handleSaveFriend(f)}
                    className="text-xs px-3 py-1.5 border border-strong"
                  >
                    <Save className="w-3 h-3" />
                    <span>{savingFriendId === f.friend_user_id ? "Đang lưu..." : "Lưu cho bạn này"}</span>
                  </Button>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-xs">
                  {(
                    [
                      ["can_view_profile", "Xem hồ sơ"],
                      ["show_bio", "Xem Bio"],
                      ["show_birth_date", "Ngày sinh"],
                      ["show_gender", "Giới tính"],
                      ["show_posts", "Bài viết"],
                    ] as const
                  ).map(([k, lbl]) => (
                    <label
                      key={k}
                      className="flex items-center gap-1.5 rounded-lg border border-border bg-[var(--card)] px-2.5 py-1.5 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={f[k]}
                        onChange={(e) => updateFriendToggle(f.friend_user_id, k, e.target.checked)}
                        className="h-3.5 w-3.5 accent-[var(--primary)]"
                      />
                      <span className="truncate">{lbl}</span>
                    </label>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
