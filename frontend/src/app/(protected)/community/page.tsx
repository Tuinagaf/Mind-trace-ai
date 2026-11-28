"use client";

import React, { useEffect, useState } from "react";
import {
  Users,
  Heart,
  MessageSquare,
  Flag,
  Send,
  Plus,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { apiRequest } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../../shared/copy/vi";

interface ApiCommunityPost {
  id: string;
  author_name: string;
  is_anonymous: boolean;
  anonymous_label?: string | null;
  title: string;
  content: string;
  tags: string[];
  likes_count: number;
  comments_count: number;
  created_at: string;
  content_warning?: boolean;
}

export default function CommunityPage() {
  const [posts, setPosts] = useState<ApiCommunityPost[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isPosting, setIsPosting] = useState(false);
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [commentText, setCommentText] = useState("");

  // Post creation state
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [tagInput, setTagInput] = useState<string>(COPY_VI.community.s1);

  // Report modal state
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSuccess, setReportSuccess] = useState(false);

  const loadPosts = async () => {
    setIsLoading(true);
    try {
      const data = await apiRequest<ApiCommunityPost[]>("/api/v1/community/posts");
      setPosts(Array.isArray(data) ? data : []);
    } catch {
      setPosts([]);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadPosts();
  }, []);

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    try {
      const created = await apiRequest<ApiCommunityPost>("/api/v1/community/posts", {
        method: "POST",
        body: {
          title,
          content,
          tags: tagInput.split(",").map((t) => t.trim()).filter(Boolean),
          is_anonymous: isAnonymous,
        },
      });
      setPosts((prev) => [created, ...prev]);
      setTitle("");
      setContent("");
      setIsPosting(false);
    } catch {
      // Giữ form để người dùng thử lại
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!commentText.trim()) return;
    try {
      await apiRequest(`/api/v1/community/posts/${postId}/comments`, {
        method: "POST",
        body: { content: commentText, is_anonymous: isAnonymous },
      });
      setPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, comments_count: p.comments_count + 1 } : p))
      );
      setCommentText("");
    } catch {
      // Bỏ qua lỗi tạm thời
    }
  };

  const submitReport = async () => {
    if (!reportingPostId || !reportReason) return;
    try {
      await apiRequest(`/api/v1/community/posts/${reportingPostId}/report`, {
        method: "POST",
        body: { reason: reportReason },
      });
      setReportSuccess(true);
      setTimeout(() => {
        setReportingPostId(null);
        setReportSuccess(false);
        setReportReason("");
      }, 1500);
    } catch {
      // Bỏ qua lỗi tạm thời
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div>
          <div className="flex items-center gap-2 text-primary text-xs font-semibold mb-1">
            <Users className="w-4 h-4" />
            <span>{COPY_VI.community.s5}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-ink">{COPY_VI.community.s6}</h1>
          <p className="text-xs text-ink-muted mt-1">{COPY_VI.community.s7}</p>
        </div>

        <button
          onClick={() => setIsPosting(!isPosting)}
          className="px-4 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-1.5 self-start"
        >
          <Plus className="w-4 h-4" />
          <span>{COPY_VI.community.s8}</span>
        </button>
      </div>

      {/* Guidelines Banner */}
      <div className="p-3.5 rounded-2xl bg-surface-muted border border-border flex items-center gap-3 text-xs text-ink-muted">
        <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0" />
        <p>{COPY_VI.community.s9}</p>
      </div>

      {/* Create Post Form */}
      {isPosting && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-ink">{COPY_VI.community.s10}</h3>
            <button onClick={() => setIsPosting(false)} className="text-ink-muted hover:text-ink">
              <X className="w-4 h-4" />
            </button>
          </div>
          <form onSubmit={handleCreatePost} className="space-y-3">
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={COPY_VI.community.s11}
              className="w-full bg-surface border border-border rounded-xl px-3.5 py-2 text-xs text-ink focus:outline-none focus:border-primary"
              required
            />
            <textarea
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={COPY_VI.community.s12}
              rows={4}
              className="w-full bg-surface border border-border rounded-xl px-3.5 py-2 text-xs text-ink focus:outline-none focus:border-primary resize-none"
              required
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="flex items-center gap-2 text-xs text-ink cursor-pointer">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={(e) => setIsAnonymous(e.target.checked)}
                />
                <span>{COPY_VI.community.anonymousCheckbox}</span>
              </label>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold"
              >
                {COPY_VI.community.s8}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Feed */}
      {isLoading ? (
        <Card className="p-6 animate-pulse">
          <div className="h-4 w-1/3 bg-surface-muted rounded mb-3" />
          <div className="h-3 w-full bg-surface-muted rounded mb-2" />
          <div className="h-3 w-2/3 bg-surface-muted rounded" />
        </Card>
      ) : posts.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={COPY_VI.community.emptyTitle}
            description={COPY_VI.community.emptyDescription}
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {posts.map((post) => {
            const isHidden = Boolean(post.content_warning) && !revealedIds[post.id];
            return (
              <Card key={post.id} className="p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-xs font-semibold text-ink">
                      {post.anonymous_label || post.author_name}
                    </p>
                    <p className="text-[11px] text-ink-muted">{formatDateVi(post.created_at)}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setReportingPostId(post.id)}
                    className="text-xs text-ink-muted hover:text-ink flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{COPY_VI.community.s30}</span>
                  </button>
                </div>

                {isHidden ? (
                  <div className="p-3 rounded-xl bg-surface-muted border border-border space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <AlertTriangle className="w-4 h-4" />
                      <span>{COPY_VI.community.contentWarningTitle}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setRevealedIds((prev) => ({ ...prev, [post.id]: true }))}
                      className="text-xs text-primary hover:underline font-medium"
                    >
                      {COPY_VI.community.viewContentBtn}
                    </button>
                  </div>
                ) : (
                  <>
                    <h2 className="text-sm font-bold text-ink">{post.title}</h2>
                    <p className="text-xs text-ink-muted whitespace-pre-line">{post.content}</p>
                  </>
                )}

                <div className="flex items-center gap-4 pt-2 border-t border-border text-xs text-ink-muted">
                  <span className="flex items-center gap-1">
                    <Heart className="w-3.5 h-3.5" /> {post.likes_count}
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveCommentPostId(activeCommentPostId === post.id ? null : post.id)
                    }
                    className="flex items-center gap-1 hover:text-ink"
                  >
                    <MessageSquare className="w-3.5 h-3.5" /> {post.comments_count}
                  </button>
                </div>

                {activeCommentPostId === post.id && (
                  <div className="flex gap-2 pt-2">
                    <input
                      type="text"
                      value={commentText}
                      onChange={(e) => setCommentText(e.target.value)}
                      placeholder={COPY_VI.community.s26}
                      className="flex-1 bg-surface border border-border rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary"
                    />
                    <button
                      type="button"
                      onClick={() => handleAddComment(post.id)}
                      className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-1"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{COPY_VI.community.s27}</span>
                    </button>
                  </div>
                )}
              </Card>
            );
          })}
        </div>
      )}

      {/* Report Modal */}
      {reportingPostId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <Card className="max-w-md w-full p-6 relative">
            <button
              onClick={() => setReportingPostId(null)}
              className="absolute top-4 right-4 text-ink-muted hover:text-ink"
            >
              <X className="w-5 h-5" />
            </button>

            {reportSuccess ? (
              <div className="text-center py-6 space-y-2">
                <CheckCircle2 className="w-12 h-12 text-primary mx-auto" />
                <h3 className="text-sm font-bold text-ink">{COPY_VI.community.s28}</h3>
                <p className="text-xs text-ink-muted">{COPY_VI.community.s29}</p>
              </div>
            ) : (
              <div className="space-y-4">
                <div className="flex items-center gap-2 text-ink">
                  <AlertTriangle className="w-5 h-5" />
                  <h3 className="text-sm font-bold">{COPY_VI.community.s30}</h3>
                </div>
                <p className="text-xs text-ink-muted">{COPY_VI.community.s31}</p>
                <div className="space-y-2">
                  {[
                    COPY_VI.community.s32,
                    COPY_VI.community.s33,
                    COPY_VI.community.s34,
                    COPY_VI.community.s35,
                  ].map((reason, idx) => (
                    <label
                      key={idx}
                      className="flex items-center gap-2 p-2.5 rounded-xl bg-surface-muted border border-border text-xs text-ink cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="report"
                        value={reason}
                        onChange={(e) => setReportReason(e.target.value)}
                      />
                      <span>{reason}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    onClick={() => setReportingPostId(null)}
                    className="px-4 py-2 rounded-xl text-xs text-ink-muted"
                  >
                    {COPY_VI.community.s36}
                  </button>
                  <button
                    onClick={submitReport}
                    disabled={!reportReason}
                    className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold disabled:opacity-40"
                  >
                    {COPY_VI.community.s37}
                  </button>
                </div>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
