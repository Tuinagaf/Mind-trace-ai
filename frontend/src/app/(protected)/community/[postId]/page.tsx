"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Bookmark,
  Check,
  Ear,
  Heart,
  MessageSquare,
  Send,
  Share2,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { CommentTree } from "@/components/community/CommentTree";
import { CommunityImageGallery } from "@/components/community/CommunityImageGallery";
import {
  REACTION_OPTIONS,
  getPostImageUrls,
  getTopicLabel,
  type ApiCommunityPost,
  type CommunityCommentNode,
  type CommunityReactionKind,
  type ReactionCounts,
} from "@/components/community/communityUtils";
import { ApiError, apiRequest } from "@/lib/apiClient";
import { cn, formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../../../shared/copy/vi";

interface CommentCreateResponse {
  comment_id: string;
  post_id: string;
  parent_id: string | null;
  depth: number;
  comments_count: number;
}

export default function CommunityPostDetailPage() {
  const params = useParams<{ postId: string }>();
  const postId = typeof params?.postId === "string" ? params.postId : "";

  const [post, setPost] = useState<ApiCommunityPost | null>(null);
  const [counts, setCounts] = useState<ReactionCounts>({ empathy: 0, listen: 0, encourage: 0 });
  const [myReactions, setMyReactions] = useState<CommunityReactionKind[]>([]);
  const [poppingKind, setPoppingKind] = useState<CommunityReactionKind | null>(null);
  const [isSaved, setIsSaved] = useState(false);
  const [comments, setComments] = useState<CommunityCommentNode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isHiddenPost, setIsHiddenPost] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [rootComment, setRootComment] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [isLinkCopied, setIsLinkCopied] = useState(false);

  const loadDetail = useCallback(async () => {
    if (!postId) return;
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [detailRes, commentsRes, savedRes, rxRes] = await Promise.allSettled([
        apiRequest<ApiCommunityPost>(`/api/v1/community/posts/${postId}`),
        apiRequest<CommunityCommentNode[]>(`/api/v1/community/posts/${postId}/comments`),
        apiRequest<ApiCommunityPost[]>("/api/v1/community/saved?limit=50&offset=0"),
        apiRequest<{ post_id: string; counts: ReactionCounts; my_reactions?: CommunityReactionKind[] }>(
          `/api/v1/community/posts/${postId}/reactions`
        ),
      ]);

      let found: ApiCommunityPost | null = null;
      if (detailRes.status === "fulfilled" && detailRes.value?.id) {
        found = detailRes.value;
      }
      if (savedRes.status === "fulfilled" && Array.isArray(savedRes.value)) {
        const inSaved = savedRes.value.find((p) => p.id === postId);
        if (inSaved) {
          setIsSaved(true);
          if (!found) found = inSaved;
        }
      }
      if (commentsRes.status === "fulfilled" && Array.isArray(commentsRes.value)) {
        setComments(commentsRes.value);
      }
      if (rxRes.status === "fulfilled" && rxRes.value?.counts) {
        setCounts(rxRes.value.counts);
        if (Array.isArray(rxRes.value.my_reactions)) {
          setMyReactions(rxRes.value.my_reactions);
        }
      } else if (found?.my_reactions) {
        setMyReactions(found.my_reactions);
      }
      setPost(found);
    } catch {
      setPost(null);
    } finally {
      setIsLoading(false);
    }
  }, [postId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  const handleToggleReaction = async (kind: CommunityReactionKind) => {
    if (!postId) return;
    setPoppingKind(kind);
    setTimeout(() => {
      setPoppingKind((prev) => (prev === kind ? null : prev));
    }, 260);
    try {
      const res = await apiRequest<{
        post_id: string;
        active?: boolean;
        counts: ReactionCounts;
        my_reactions?: CommunityReactionKind[];
      }>(
        `/api/v1/community/posts/${postId}/reactions`,
        {
          method: "POST",
          body: { kind },
        }
      );
      if (res?.counts) {
        setCounts(res.counts);
        if (Array.isArray(res.my_reactions)) {
          setMyReactions(res.my_reactions);
        } else {
          setMyReactions((prev) => {
            const set = new Set(prev);
            if (res.active === true) set.add(kind);
            else if (res.active === false) set.delete(kind);
            else if (set.has(kind)) set.delete(kind);
            else set.add(kind);
            return Array.from(set);
          });
        }
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setIsHiddenPost(true);
      }
    }
  };

  const handleToggleSave = async () => {
    if (!postId) return;
    try {
      await apiRequest(`/api/v1/community/posts/${postId}/save`, {
        method: isSaved ? "DELETE" : "POST",
      });
      setIsSaved((prev) => !prev);
    } catch {
      // Bỏ qua lỗi tạm thời
    }
  };

  const postComment = async (contentText: string, parentId: string | null) => {
    if (!postId || !contentText.trim()) return;
    setErrorMsg(null);
    try {
      const created = await apiRequest<CommentCreateResponse>(
        `/api/v1/community/posts/${postId}/comments`,
        {
          method: "POST",
          body: {
            content: contentText.trim(),
            is_anonymous: isAnonymous,
            parent_id: parentId,
          },
        }
      );
      const newNode: CommunityCommentNode = {
        id: created.comment_id,
        parent_id: created.parent_id ?? parentId,
        depth: created.depth ?? 0,
        author_label: isAnonymous ? COPY_VI.community.s2 : COPY_VI.community.s4,
        content: contentText.trim(),
        created_at: new Date().toISOString(),
      };
      setComments((prev) => [...prev, newNode]);
      setPost((prev) =>
        prev ? { ...prev, comments_count: created.comments_count ?? prev.comments_count + 1 } : prev
      );
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 409) {
          setIsHiddenPost(true);
          setErrorMsg(COPY_VI.community.hiddenPostNotice);
        } else {
          setErrorMsg(err.message || COPY_VI.community.submitError);
        }
      } else {
        setErrorMsg(COPY_VI.community.submitError);
      }
    }
  };

  const handleSubmitRootComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rootComment.trim() || isSending) return;
    setIsSending(true);
    try {
      await postComment(rootComment, null);
      setRootComment("");
    } finally {
      setIsSending(false);
    }
  };

  const handleSharePost = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(window.location.href);
      }
      setIsLinkCopied(true);
      setTimeout(() => setIsLinkCopied(false), 2000);
    } catch {
      // Ignore clipboard permission error
    }
  };

  const renderReactionIcon = (kind: CommunityReactionKind, isActive = false) => {
    if (kind === "empathy") {
      return <Heart className={cn("w-3.5 h-3.5 transition-transform", isActive && "fill-current scale-110")} />;
    }
    if (kind === "listen") {
      return <Ear className={cn("w-3.5 h-3.5 transition-transform", isActive && "scale-110 stroke-[2.4]")} />;
    }
    return <Sparkles className={cn("w-3.5 h-3.5 transition-transform", isActive && "fill-current scale-110")} />;
  };

  const getReactionButtonStyle = (kind: CommunityReactionKind, isActive: boolean, hasCount: boolean) => {
    if (!isActive) {
      return hasCount
        ? "bg-surface-muted hover:bg-canvas border-primary/25 text-ink"
        : "bg-surface-muted hover:bg-canvas border-border text-ink-muted hover:text-ink";
    }
    if (kind === "empathy") return "bg-rose-500/15 border-rose-500/50 text-rose-500 ring-1 ring-rose-500/30 font-semibold shadow-sm";
    if (kind === "listen") return "bg-sky-500/15 border-sky-500/50 text-sky-500 ring-1 ring-sky-500/30 font-semibold shadow-sm";
    return "bg-amber-500/15 border-amber-500/50 text-amber-500 ring-1 ring-amber-500/30 font-semibold shadow-sm";
  };

  return (
    <div className="space-y-5 max-w-3xl mx-auto pb-12">
      <div>
        <Link
          href="/community"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-muted hover:text-primary transition-colors"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{COPY_VI.community.backToFeedBtn}</span>
        </Link>
      </div>

      {isHiddenPost && (
        <Alert variant="warning">{COPY_VI.community.hiddenPostNotice}</Alert>
      )}
      {errorMsg && !isHiddenPost && <Alert variant="warning">{errorMsg}</Alert>}

      {isLoading ? (
        <Card className="p-6 motion-safe:animate-pulse">
          <div className="h-5 w-1/2 bg-surface-muted rounded mb-3" />
          <div className="h-3 w-full bg-surface-muted rounded mb-2" />
          <div className="h-3 w-3/4 bg-surface-muted rounded" />
        </Card>
      ) : !post ? (
        <Card className="p-6">
          <EmptyState
            title={COPY_VI.community.postNotFoundTitle}
            description={COPY_VI.community.postNotFoundDesc}
          />
        </Card>
      ) : (
        <>
          <Card className="p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {!post.is_anonymous && post.author_profile_id ? (
                    <Link
                      href={`/users/${post.author_profile_id}`}
                      className="text-xs font-bold text-ink hover:text-primary hover:underline"
                    >
                      {post.author_name}
                    </Link>
                  ) : (
                    <span className="text-xs font-semibold text-ink">
                      {post.anonymous_label || post.author_name}
                    </span>
                  )}
                  {post.topic_code && (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-muted text-primary border border-border">
                      #{getTopicLabel(post.topic_code)}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-ink-muted">{formatDateVi(post.created_at)}</p>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleSharePost()}
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg border border-border bg-surface-muted transition-colors",
                    isLinkCopied ? "text-primary border-primary" : "text-ink-muted hover:text-ink"
                  )}
                >
                  {isLinkCopied ? <Check className="w-3.5 h-3.5" /> : <Share2 className="w-3.5 h-3.5" />}
                  <span>{isLinkCopied ? COPY_VI.community.copiedLinkBtn : COPY_VI.community.shareBtn}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleToggleSave()}
                  className={cn(
                    "inline-flex items-center gap-1 text-xs font-semibold px-3 py-1.5 rounded-lg border border-border bg-surface-muted transition-colors",
                    isSaved ? "text-primary border-primary" : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>{isSaved ? COPY_VI.community.savedBtn : COPY_VI.community.saveBtn}</span>
                </button>
              </div>
            </div>

            {post.author_attribution && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-[var(--sage-soft)] border border-primary/25 text-xs">
                <span className="inline-flex items-center gap-1.5 font-semibold text-primary">
                  <ShieldCheck className="w-4 h-4 shrink-0" />
                  <span>{post.author_attribution}</span>
                </span>
                {post.author_professional_id && (
                  <Link
                    href={`/experts/${post.author_professional_id}`}
                    className="text-[11px] font-bold text-primary hover:underline"
                  >
                    {COPY_VI.community.viewExpertProfileLink} →
                  </Link>
                )}
              </div>
            )}

            <h1 className="text-xl font-extrabold text-ink break-words">{post.title}</h1>
            <FormattedArticleBody content={post.content} />

            {getPostImageUrls(post).length > 0 && (
              <CommunityImageGallery images={getPostImageUrls(post)} altPrefix={post.title} />
            )}

            <div className="pt-3 border-t border-border flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {REACTION_OPTIONS.map((rx) => {
                  const cnt = counts[rx.kind] || 0;
                  const isActive = myReactions.includes(rx.kind);
                  return (
                    <button
                      key={rx.kind}
                      type="button"
                      onClick={() => void handleToggleReaction(rx.kind)}
                      aria-pressed={isActive}
                      className={cn(
                        "px-3 py-1.5 rounded-full border text-xs font-medium inline-flex items-center gap-1.5 transition-all duration-150 active:scale-95",
                        getReactionButtonStyle(rx.kind, isActive, cnt > 0),
                        poppingKind === rx.kind && "scale-105"
                      )}
                    >
                      {renderReactionIcon(rx.kind, isActive)}
                      <span>{rx.label}</span>
                      <span className={cn("font-bold", isActive ? "text-current" : cnt > 0 ? "text-primary" : "text-ink-muted")}>
                        {cnt}
                      </span>
                    </button>
                  );
                })}
              </div>

              <div className="inline-flex items-center gap-1 text-xs text-ink-muted">
                <MessageSquare className="w-3.5 h-3.5" />
                <span>
                  {post.comments_count} {COPY_VI.community.s24}
                </span>
              </div>
            </div>
          </Card>

          {/* Comments Section */}
          <Card className="p-4 sm:p-6 space-y-4">
            <h2 className="text-sm font-bold text-ink">
              {COPY_VI.community.s24.toUpperCase()} ({post.comments_count})
            </h2>

            {!isHiddenPost && (
              <form onSubmit={handleSubmitRootComment} className="space-y-2.5">
                <textarea
                  value={rootComment}
                  onChange={(e) => setRootComment(e.target.value)}
                  placeholder={COPY_VI.community.s26}
                  rows={3}
                  className="w-full bg-surface border border-border rounded-xl px-3.5 py-2.5 text-xs text-ink focus:outline-none focus:border-primary resize-none"
                  required
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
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
                    disabled={isSending || !rootComment.trim()}
                    className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>{COPY_VI.community.s27}</span>
                  </button>
                </div>
              </form>
            )}

            <CommentTree
              comments={comments}
              disabled={isHiddenPost}
              onReply={(parentId, text) => postComment(text, parentId)}
            />
          </Card>
        </>
      )}
    </div>
  );
}
