"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BadgeCheck,
  Calendar,
  Flag,
  Lock,
  MessageSquare,
  Settings,
  Shield,
  UserPlus,
  Users,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { ReportUserModal } from "@/components/social/ReportUserModal";
import { getTopicLabel } from "@/components/community/communityUtils";
import { ApiError, apiRequest } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";

interface PublicUserPostItem {
  id: string;
  title: string;
  content: string;
  topic_code: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string | null;
}

interface PublicUserProfile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  relation: "self" | "friends" | "sent" | "received" | "none";
  is_self: boolean;
  is_profile_hidden: boolean;
  hidden_reason?: string | null;
  role?: string | null;
  professional_id?: string | null;
  professional_title?: string | null;
  bio?: string | null;
  gender?: string | null;
  birth_date?: string | null;
  joined_at?: string | null;
  posts_visible?: boolean;
  posts: PublicUserPostItem[];
}

function genderLabelVi(g?: string | null): string {
  if (!g) return "";
  const map: Record<string, string> = {
    male: "Nam",
    female: "Nữ",
    non_binary: "Phi nhị nguyên",
    other: "Khác",
    prefer_not_to_say: "Không tiết lộ",
  };
  return map[g] || g;
}

export default function UserPublicProfilePage() {
  const params = useParams<{ id: string }>();
  const targetId = typeof params?.id === "string" ? params.id : "";

  const [profile, setProfile] = useState<PublicUserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);
  const [friendNotice, setFriendNotice] = useState<string | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const loadProfile = useCallback(async () => {
    if (!targetId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<PublicUserProfile>(
        `/api/v1/social/users/${encodeURIComponent(targetId)}/profile`
      );
      setProfile(data);
    } catch (err) {
      setError(
        err instanceof ApiError && err.message
          ? err.message
          : "Không thể tải trang cá nhân này."
      );
      setProfile(null);
    } finally {
      setLoading(false);
    }
  }, [targetId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  const handleSendFriendRequest = async () => {
    if (!profile) return;
    setFriendBusy(true);
    setFriendNotice(null);
    try {
      await apiRequest("/api/v1/social/friends/request", {
        method: "POST",
        body: { receiver_id: profile.id },
      });
      setProfile((prev) => (prev ? { ...prev, relation: "sent" } : prev));
      setFriendNotice("Đã gửi lời mời kết bạn!");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Không thể gửi lời mời kết bạn.");
    } finally {
      setFriendBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-14">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/community"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Quay lại Cộng đồng</span>
        </Link>
        <Link
          href="/messages"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-primary transition-colors"
        >
          <Users className="w-4 h-4" />
          <span>Tin nhắn & Bạn bè</span>
        </Link>
      </div>

      {loading ? (
        <Card className="p-6">
          <LoadingSkeleton lines={5} />
        </Card>
      ) : error || !profile ? (
        <Card className="p-6">
          <EmptyState
            title="Không thể hiển thị trang cá nhân"
            description={error || "Tài khoản không tồn tại hoặc không khả dụng."}
          />
        </Card>
      ) : (
        <div className="space-y-6">
          {friendNotice && <Alert variant="info">{friendNotice}</Alert>}

          {/* Hero Banner Card */}
          <Card className="p-0 overflow-hidden">
            <div className="h-28 sm:h-36 bg-gradient-to-r from-[var(--primary)] via-[var(--blue-accent)] to-[var(--primary)]/80" />
            <div className="px-6 pb-6">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 -mt-12 mb-4">
                {profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name}
                    className="w-24 h-24 rounded-full object-cover border-4 border-[var(--card)] shadow-md bg-[var(--surface-secondary)]"
                  />
                ) : (
                  <div className="w-24 h-24 rounded-full border-4 border-[var(--card)] shadow-md bg-[var(--sage-soft)] text-primary flex items-center justify-center text-3xl font-extrabold">
                    {profile.display_name.charAt(0).toUpperCase()}
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {profile.is_self ? (
                    <Link
                      href="/profile"
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-strong bg-[var(--surface-secondary)] hover:border-primary text-xs font-semibold text-ink"
                    >
                      <Settings className="w-3.5 h-3.5 text-primary" />
                      <span>Chỉnh sửa hồ sơ & Quyền riêng tư</span>
                    </Link>
                  ) : (
                    <>
                      {profile.relation === "friends" ? (
                        <Link
                          href="/messages"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full gradient-btn-primary text-xs font-semibold"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Nhắn tin</span>
                        </Link>
                      ) : profile.relation === "sent" ? (
                        <span className="px-4 py-2 rounded-full bg-[var(--surface-secondary)] border border-border text-xs font-semibold text-ink-muted">
                          Đã gửi lời mời kết bạn
                        </span>
                      ) : profile.relation === "received" ? (
                        <Link
                          href="/messages"
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full gradient-btn-primary text-xs font-semibold"
                        >
                          <span>Phản hồi lời mời kết bạn</span>
                        </Link>
                      ) : (
                        <Button
                          type="button"
                          variant="primary"
                          disabled={friendBusy}
                          onClick={() => void handleSendFriendRequest()}
                          className="rounded-full text-xs px-4 py-2"
                        >
                          <UserPlus className="w-3.5 h-3.5" />
                          <span>{friendBusy ? "Đang gửi..." : "Kết bạn"}</span>
                        </Button>
                      )}

                      <button
                        type="button"
                        onClick={() => setReportOpen(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-rose-500/35 bg-rose-500/10 text-rose-600 text-xs font-semibold hover:bg-rose-500/15 transition-colors"
                      >
                        <Flag className="w-3.5 h-3.5" />
                        <span>Báo cáo</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-2xl font-extrabold text-ink">{profile.display_name}</h1>
                  {profile.professional_id && (
                    <Link
                      href={`/experts/${profile.professional_id}`}
                      className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold hover:underline"
                    >
                      <BadgeCheck className="w-3.5 h-3.5" />
                      <span>{profile.professional_title || "Chuyên gia đã xác minh"} →</span>
                    </Link>
                  )}
                  {profile.role === "ADMIN" && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[var(--soft-blue)] text-[var(--soft-blue-text)] text-xs font-bold">
                      <Shield className="w-3 h-3" />
                      <span>Quản trị viên</span>
                    </span>
                  )}
                </div>
                {profile.joined_at && !profile.is_profile_hidden && (
                  <p className="text-xs text-ink-muted inline-flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Tham gia Mind Trace từ {formatDateVi(profile.joined_at)}</span>
                  </p>
                )}
              </div>
            </div>
          </Card>

          {/* Locked / Private Profile State */}
          {profile.is_profile_hidden ? (
            <Card className="p-8 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-[var(--surface-secondary)] text-ink-muted mx-auto flex items-center justify-center">
                <Lock className="w-6 h-6" />
              </div>
              <h2 className="text-base font-bold text-ink">Trang cá nhân đang được bảo vệ</h2>
              <p className="text-xs text-ink-muted max-w-md mx-auto leading-relaxed">
                {profile.hidden_reason || "Người dùng đã giới hạn quyền xem trang cá nhân."}
              </p>
            </Card>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* About Info Column */}
              <Card className="lg:col-span-4 p-5 space-y-3">
                <h2 className="text-sm font-bold text-ink">Thông tin hiển thị</h2>
                {profile.bio ? (
                  <p className="text-xs text-ink/90 leading-relaxed whitespace-pre-line">{profile.bio}</p>
                ) : (
                  <p className="text-xs text-ink-muted italic">Chưa chia sẻ giới thiệu hoặc mục này đang ẩn.</p>
                )}

                <div className="space-y-1.5 pt-2 border-t border-border text-xs text-ink-muted">
                  {profile.gender && (
                    <p>
                      Giới tính: <strong className="text-ink">{genderLabelVi(profile.gender)}</strong>
                    </p>
                  )}
                  {profile.birth_date && (
                    <p>
                      Ngày sinh: <strong className="text-ink">{profile.birth_date}</strong>
                    </p>
                  )}
                  <p>
                    Quan hệ:{" "}
                    <strong className="text-ink">
                      {profile.is_self
                        ? "Trang của bạn"
                        : profile.relation === "friends"
                        ? "Bạn bè"
                        : "Thành viên cộng đồng"}
                    </strong>
                  </p>
                </div>
              </Card>

              {/* Public Posts Column */}
              <div className="lg:col-span-8 space-y-4">
                <Card className="p-5 space-y-4">
                  <h2 className="text-sm font-bold text-ink">
                    Bài viết công khai ({profile.posts.length})
                  </h2>
                  {!profile.posts_visible ? (
                    <p className="text-xs text-ink-muted">
                      Thành viên này đang ẩn danh sách bài viết đối với bạn.
                    </p>
                  ) : profile.posts.length === 0 ? (
                    <p className="text-xs text-ink-muted">
                      Chưa có bài viết công khai (không ẩn danh) nào trên Cộng đồng.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {profile.posts.map((post) => (
                        <Link
                          key={post.id}
                          href={`/community/${post.id}`}
                          className="block rounded-2xl border border-border bg-[var(--surface-secondary)]/60 hover:border-primary/50 p-4 space-y-1.5 transition-colors"
                        >
                          <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                            {post.topic_code && (
                              <span className="px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary font-semibold">
                                #{getTopicLabel(post.topic_code)}
                              </span>
                            )}
                            {post.created_at && <span>{formatDateVi(post.created_at)}</span>}
                          </div>
                          <h3 className="text-sm font-bold text-ink">{post.title}</h3>
                          <p className="text-xs text-ink-muted line-clamp-2">{post.content}</p>
                        </Link>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </div>
          )}

          <ReportUserModal
            open={reportOpen}
            targetUserId={profile.id}
            targetDisplayName={profile.display_name}
            canGrantChatAccess={profile.relation === "friends"}
            onClose={() => setReportOpen(false)}
          />
        </div>
      )}
    </div>
  );
}
