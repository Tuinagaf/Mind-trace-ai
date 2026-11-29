"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Users,
  Heart,
  MessageSquare,
  Flag,
  Plus,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  X,
  Search,
  Bookmark,
  Image as ImageIcon,
  Ear,
  Sparkles,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import {
  COMMUNITY_TOPIC_OPTIONS,
  REACTION_OPTIONS,
  REPLY_INTENT_OPTIONS,
  buildCommunityImageUrl,
  getTopicLabel,
  validateCommunityImageFile,
  type ApiCommunityPost,
  type CommunityReactionKind,
  type CommunityReplyIntent,
  type CommunityTopicCode,
  type ReactionCounts,
} from "@/components/community/communityUtils";
import { ApiError, apiRequest } from "@/lib/apiClient";
import { cn, formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../../shared/copy/vi";

const PAGE_SIZE = 15;

export default function CommunityPage() {
  const [activeTab, setActiveTab] = useState<"feed" | "saved">("feed");
  const [sortBy, setSortBy] = useState<"new" | "popular">("new");
  const [selectedTopic, setSelectedTopic] = useState<CommunityTopicCode | "">("");
  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const [posts, setPosts] = useState<ApiCommunityPost[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [reactionCountsByPost, setReactionCountsByPost] = useState<Record<string, ReactionCounts>>({});

  // Create post modal/form state
  const [isPosting, setIsPosting] = useState(false);
  const [title, setTitle] = useState("");
  const [topicCode, setTopicCode] = useState<CommunityTopicCode | "">("");
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [replyIntent, setReplyIntent] = useState<CommunityReplyIntent | "">("");
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Report modal state
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSuccess, setReportSuccess] = useState(false);

  const loadPosts = useCallback(
    async (nextOffset: number, append: boolean) => {
      if (append) {
        setIsLoadingMore(true);
      } else {
        setIsLoading(true);
      }
      try {
        let data: ApiCommunityPost[] = [];
        if (activeTab === "saved") {
          data = await apiRequest<ApiCommunityPost[]>(
            `/api/v1/community/saved?limit=${PAGE_SIZE}&offset=${nextOffset}`
          );
          if (Array.isArray(data)) {
            setSavedIds((prev) => {
              const next = { ...prev };
              for (const p of data) next[p.id] = true;
              return next;
            });
          }
        } else {
          const params = new URLSearchParams();
          params.set("sort", sortBy);
          params.set("limit", String(PAGE_SIZE));
          params.set("offset", String(nextOffset));
          if (selectedTopic) params.set("topic", selectedTopic);
          if (debouncedSearch) params.set("search", debouncedSearch);
          data = await apiRequest<ApiCommunityPost[]>(`/api/v1/community/posts?${params.toString()}`);
        }
        const safe = Array.isArray(data) ? data : [];
        setPosts((prev) => (append ? [...prev, ...safe] : safe));
        setOffset(nextOffset + safe.length);
        setHasMore(safe.length >= PAGE_SIZE);
      } catch {
        if (!append) setPosts([]);
        setHasMore(false);
      } finally {
        setIsLoading(false);
        setIsLoadingMore(false);
      }
    },
    [activeTab, sortBy, selectedTopic, debouncedSearch]
  );

  useEffect(() => {
    void loadPosts(0, false);
  }, [loadPosts]);

  const filteredPosts = useMemo(() => {
    if (activeTab === "feed") return posts;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return posts;
    return posts.filter(
      (p) =>
        (p.title || "").toLowerCase().includes(q) ||
        (p.content || "").toLowerCase().includes(q)
    );
  }, [activeTab, posts, searchQuery]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    if (!file) {
      setImageFile(null);
      return;
    }
    const err = validateCommunityImageFile(file);
    if (err) {
      setFormError(err);
      setImageFile(null);
      e.target.value = "";
      return;
    }
    setFormError(null);
    setImageFile(file);
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!topicCode) {
      setFormError(COPY_VI.community.topicRequired);
      return;
    }
    if (!title.trim() || !content.trim()) return;
    if (imageFile) {
      const imgErr = validateCommunityImageFile(imageFile);
      if (imgErr) {
        setFormError(imgErr);
        return;
      }
    }

    setIsSubmitting(true);
    try {
      const created = await apiRequest<ApiCommunityPost>("/api/v1/community/posts", {
        method: "POST",
        body: {
          title: title.trim(),
          topic_code: topicCode,
          content: content.trim(),
          is_anonymous: isAnonymous,
          reply_intent: replyIntent || null,
        },
      });

      let finalPost = created;
      if (imageFile) {
        const fd = new FormData();
        fd.append("file", imageFile);
        const uploaded = await apiRequest<{ image_url: string }>(
          `/api/v1/community/posts/${created.id}/image`,
          {
            method: "POST",
            body: fd,
          }
        );
        finalPost = { ...created, image_url: uploaded.image_url };
      }

      if (activeTab === "feed") {
        setPosts((prev) => [finalPost, ...prev]);
      }
      setTitle("");
      setTopicCode("");
      setContent("");
      setReplyIntent("");
      setImageFile(null);
      setIsAnonymous(true);
      setIsPosting(false);
    } catch (err) {
      if (err instanceof ApiError) {
        setFormError(err.message || COPY_VI.community.submitError);
      } else {
        setFormError(COPY_VI.community.submitError);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleReaction = async (postId: string, kind: CommunityReactionKind) => {
    try {
      const res = await apiRequest<{ post_id: string; counts: ReactionCounts }>(
        `/api/v1/community/posts/${postId}/reactions`,
        {
          method: "POST",
          body: { kind },
        }
      );
      if (res && res.counts) {
        setReactionCountsByPost((prev) => ({ ...prev, [postId]: res.counts }));
        const total =
          (res.counts.empathy || 0) +
          (res.counts.listen || 0) +
          (res.counts.encourage || 0);
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, likes_count: total } : p))
        );
      }
    } catch {
      // Bỏ qua lỗi tạm thời
    }
  };

  const handleToggleSave = async (postId: string) => {
    const isCurrentlySaved = Boolean(savedIds[postId]);
    try {
      await apiRequest(`/api/v1/community/posts/${postId}/save`, {
        method: isCurrentlySaved ? "DELETE" : "POST",
      });
      setSavedIds((prev) => ({ ...prev, [postId]: !isCurrentlySaved }));
      if (activeTab === "saved" && isCurrentlySaved) {
        setPosts((prev) => prev.filter((p) => p.id !== postId));
      }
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

  const renderReactionIcon = (kind: CommunityReactionKind) => {
    if (kind === "empathy") return <Heart className="w-3.5 h-3.5" />;
    if (kind === "listen") return <Ear className="w-3.5 h-3.5" />;
    return <Sparkles className="w-3.5 h-3.5" />;
  };

  return (
    <div className="space-y-5 max-w-4xl mx-auto pb-12">
      {/* Top Bar: Title + Search + Create Post CTA */}
      <div className="flex flex-col gap-4 border-b border-border pb-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-primary text-xs font-semibold mb-1">
              <Users className="w-4 h-4" />
              <span>{COPY_VI.community.s5}</span>
            </div>
            <h1 className="text-2xl font-extrabold text-ink">{COPY_VI.community.s6}</h1>
            <p className="text-xs text-ink-muted mt-1">{COPY_VI.community.s7}</p>
          </div>

          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setIsPosting((v) => !v);
            }}
            className="px-4 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold inline-flex items-center gap-1.5 self-start sm:self-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{COPY_VI.community.createPostBtn}</span>
          </button>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={COPY_VI.community.searchPlaceholder}
              className="w-full bg-surface border border-border rounded-xl pl-9 pr-3 py-2 text-xs text-ink focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex items-center gap-1.5 bg-surface-muted p-1 rounded-xl border border-border">
            <button
              type="button"
              onClick={() => setActiveTab("feed")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors",
                activeTab === "feed" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink"
              )}
            >
              {COPY_VI.community.tabFeed}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("saved")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-1",
                activeTab === "saved" ? "bg-surface text-ink shadow-sm" : "text-ink-muted hover:text-ink"
              )}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{COPY_VI.community.tabSaved}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Guidelines Banner */}
      <div className="p-3.5 rounded-2xl bg-surface-muted border border-border flex items-center gap-3 text-xs text-ink-muted">
        <ShieldCheck className="w-5 h-5 text-primary flex-shrink-0" />
        <p>{COPY_VI.community.s10}</p>
      </div>

      {/* Sort & Topic Filters (Feed tab) */}
      {activeTab === "feed" && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => setSelectedTopic("")}
              className={cn(
                "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                selectedTopic === ""
                  ? "bg-primary text-white border-primary"
                  : "bg-surface text-ink-muted border-border hover:text-ink"
              )}
            >
              {COPY_VI.community.topicAll}
            </button>
            {COMMUNITY_TOPIC_OPTIONS.map((t) => (
              <button
                key={t.code}
                type="button"
                onClick={() => setSelectedTopic(t.code)}
                className={cn(
                  "px-3 py-1.5 rounded-full text-xs font-medium border transition-colors",
                  selectedTopic === t.code
                    ? "bg-primary text-white border-primary"
                    : "bg-surface text-ink-muted border-border hover:text-ink"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-sort="sort=new"
              onClick={() => setSortBy("new")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
                sortBy === "new"
                  ? "bg-surface-muted text-primary border-primary"
                  : "bg-surface text-ink-muted border-border hover:text-ink"
              )}
            >
              {COPY_VI.community.sortNew}
            </button>
            <button
              type="button"
              data-sort="sort=popular"
              onClick={() => setSortBy("popular")}
              className={cn(
                "px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors",
                sortBy === "popular"
                  ? "bg-surface-muted text-primary border-primary"
                  : "bg-surface text-ink-muted border-border hover:text-ink"
              )}
            >
              {COPY_VI.community.sortPopular}
            </button>
          </div>
        </div>
      )}

      {/* Create Post Form */}
      {isPosting && (
        <Card className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-ink">{COPY_VI.community.s11}</h2>
            <button
              type="button"
              onClick={() => setIsPosting(false)}
              className="text-ink-muted hover:text-ink"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {formError && <Alert variant="warning">{formError}</Alert>}

          <form onSubmit={handleCreatePost} className="space-y-3">
            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">
                {COPY_VI.community.s12}
              </label>
              <input
                type="text"
                maxLength={120}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={COPY_VI.community.s13}
                className="w-full bg-surface border border-border rounded-xl px-3.5 py-2 text-xs text-ink focus:outline-none focus:border-primary"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  {COPY_VI.community.topicLabel}
                </label>
                <select
                  value={topicCode}
                  onChange={(e) => setTopicCode(e.target.value as CommunityTopicCode | "")}
                  required
                  className="w-full bg-surface border border-border rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary"
                >
                  <option value="">-- {COPY_VI.community.topicLabel} --</option>
                  {COMMUNITY_TOPIC_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="text-xs font-semibold text-ink-muted block mb-1">
                  {COPY_VI.community.replyIntentLabel}
                </label>
                <select
                  value={replyIntent}
                  onChange={(e) => setReplyIntent(e.target.value as CommunityReplyIntent | "")}
                  className="w-full bg-surface border border-border rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary"
                >
                  {REPLY_INTENT_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div>
              <label className="text-xs font-semibold text-ink-muted block mb-1">
                {COPY_VI.community.s14}
              </label>
              <textarea
                maxLength={5000}
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={COPY_VI.community.s15}
                rows={4}
                className="w-full bg-surface border border-border rounded-xl px-3.5 py-2 text-xs text-ink focus:outline-none focus:border-primary resize-none"
                required
              />
            </div>

            <div>
              <label className="text-xs font-semibold text-ink-muted flex items-center gap-1.5 mb-1">
                <ImageIcon className="w-3.5 h-3.5" />
                <span>{COPY_VI.community.imageLabel}</span>
              </label>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={handleImageSelect}
                className="block w-full text-xs text-ink-muted file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-border file:text-xs file:font-semibold file:bg-surface-muted file:text-ink"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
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
                disabled={isSubmitting}
                className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold disabled:opacity-50"
              >
                {COPY_VI.community.s20}
              </button>
            </div>
          </form>
        </Card>
      )}

      {/* Feed List */}
      {isLoading ? (
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <Card key={i} className="p-6 motion-safe:animate-pulse">
              <div className="h-4 w-1/3 bg-surface-muted rounded mb-3" />
              <div className="h-3 w-full bg-surface-muted rounded mb-2" />
              <div className="h-3 w-2/3 bg-surface-muted rounded" />
            </Card>
          ))}
        </div>
      ) : filteredPosts.length === 0 ? (
        <Card className="p-6">
          <EmptyState
            title={
              activeTab === "saved"
                ? COPY_VI.community.savedEmptyTitle
                : COPY_VI.community.emptyTitle
            }
            description={
              activeTab === "saved"
                ? COPY_VI.community.savedEmptyDesc
                : COPY_VI.community.emptyDescription
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {filteredPosts.map((post) => {
            const isHidden = Boolean(post.content_warning) && !revealedIds[post.id];
            const counts = reactionCountsByPost[post.id];
            const isSaved = Boolean(savedIds[post.id]);
            const excerpt =
              post.content.length > 260 ? `${post.content.slice(0, 260)}...` : post.content;

            return (
              <Card key={post.id} className="p-5 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-semibold text-ink">
                        {post.anonymous_label || post.author_name}
                      </span>
                      {post.topic_code && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-surface-muted text-primary border border-border">
                          {getTopicLabel(post.topic_code)}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-ink-muted">{formatDateVi(post.created_at)}</p>
                  </div>

                  <button
                    type="button"
                    onClick={() => setReportingPostId(post.id)}
                    className="text-xs text-ink-muted hover:text-ink inline-flex items-center gap-1"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>{COPY_VI.community.s22}</span>
                  </button>
                </div>

                {isHidden ? (
                  <div className="p-3.5 rounded-xl bg-surface-muted border border-border space-y-2">
                    <div className="flex items-center gap-2 text-xs font-semibold text-ink">
                      <AlertTriangle className="w-4 h-4 text-accent" />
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
                  <div className="space-y-2.5">
                    <Link
                      href={`/community/${post.id}`}
                      className="block text-base font-bold text-ink hover:text-primary transition-colors"
                    >
                      {post.title}
                    </Link>
                    <p className="text-xs text-ink-muted leading-relaxed whitespace-pre-wrap">
                      {excerpt}
                    </p>
                    {post.image_url && (
                      <div className="rounded-xl overflow-hidden border border-border max-h-72 bg-surface-muted">
                        <img
                          src={buildCommunityImageUrl(post.id)}
                          alt={post.title}
                          className="w-full max-h-72 object-cover"
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Actions bar: 3 reactions + Save + Comments/Detail */}
                <div className="pt-2 border-t border-border flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {REACTION_OPTIONS.map((rx) => (
                      <button
                        key={rx.kind}
                        type="button"
                        onClick={() => void handleToggleReaction(post.id, rx.kind)}
                        className="px-2.5 py-1.5 rounded-lg bg-surface-muted hover:bg-canvas border border-border text-[11px] font-medium text-ink inline-flex items-center gap-1 transition-colors"
                      >
                        {renderReactionIcon(rx.kind)}
                        <span>{rx.label}</span>
                        {counts && counts[rx.kind] > 0 && (
                          <span className="font-bold text-primary">{counts[rx.kind]}</span>
                        )}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3 text-xs text-ink-muted">
                    <span>
                      {post.likes_count} {COPY_VI.community.s23}
                    </span>
                    <Link
                      href={`/community/${post.id}`}
                      className="inline-flex items-center gap-1 text-ink-muted hover:text-primary font-medium"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>
                        {post.comments_count} {COPY_VI.community.s24}
                      </span>
                    </Link>
                    <button
                      type="button"
                      onClick={() => void handleToggleSave(post.id)}
                      className={cn(
                        "inline-flex items-center gap-1 text-xs font-medium transition-colors",
                        isSaved ? "text-primary" : "text-ink-muted hover:text-ink"
                      )}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{isSaved ? COPY_VI.community.savedBtn : COPY_VI.community.saveBtn}</span>
                    </button>
                  </div>
                </div>
              </Card>
            );
          })}

          {hasMore && (
            <div className="flex justify-center pt-2">
              <button
                type="button"
                disabled={isLoadingMore}
                onClick={() => void loadPosts(offset, true)}
                className="px-5 py-2.5 rounded-xl bg-surface border border-border text-xs font-semibold text-ink hover:bg-surface-muted transition-colors disabled:opacity-50"
              >
                {COPY_VI.community.loadMoreBtn}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Report Modal */}
      {reportingPostId && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-6 space-y-4">
            {reportSuccess ? (
              <div className="text-center space-y-2 py-4">
                <CheckCircle2 className="w-10 h-10 text-primary mx-auto" />
                <h3 className="text-sm font-bold text-ink">{COPY_VI.community.s28}</h3>
                <p className="text-xs text-ink-muted">{COPY_VI.community.s29}</p>
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-bold text-ink">{COPY_VI.community.s30}</h3>
                  <button
                    type="button"
                    onClick={() => setReportingPostId(null)}
                    className="text-ink-muted hover:text-ink"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <p className="text-xs text-ink-muted">{COPY_VI.community.s31}</p>
                <div className="space-y-2">
                  {[
                    COPY_VI.community.s32,
                    COPY_VI.community.s33,
                    COPY_VI.community.s34,
                    COPY_VI.community.s35,
                  ].map((reason) => (
                    <label
                      key={reason}
                      className="flex items-center gap-2.5 p-2.5 rounded-xl border border-border bg-surface-muted text-xs text-ink cursor-pointer"
                    >
                      <input
                        type="radio"
                        name="report_reason"
                        checked={reportReason === reason}
                        onChange={() => setReportReason(reason)}
                      />
                      <span>{reason}</span>
                    </label>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setReportingPostId(null)}
                    className="px-4 py-2 rounded-xl border border-border text-xs font-medium text-ink-muted hover:text-ink"
                  >
                    {COPY_VI.community.s36}
                  </button>
                  <button
                    type="button"
                    disabled={!reportReason}
                    onClick={() => void submitReport()}
                    className="px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold disabled:opacity-50"
                  >
                    {COPY_VI.community.s37}
                  </button>
                </div>
              </>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
