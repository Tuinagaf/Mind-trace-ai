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
  Flame,
  Clock,
  EyeOff,
  Hash,
  ArrowUp,
  Send,
  Share2,
  Check,
  BookOpen,
} from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { RichArticleEditor } from "@/components/ui/RichArticleEditor";
import { CommunityImageGallery } from "@/components/community/CommunityImageGallery";
import { KnowledgeLibraryTab } from "@/components/community/KnowledgeLibraryTab";
import {
  COMMUNITY_TOPIC_OPTIONS,
  MAX_COMMUNITY_IMAGES_PER_POST,
  REACTION_OPTIONS,
  REPLY_INTENT_OPTIONS,
  getPostImageUrls,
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
  const [sectionTab, setSectionTab] = useState<"community" | "knowledge">("community");
  const [activeTab, setActiveTab] = useState<"feed" | "saved">("feed");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("tab") === "knowledge") {
      setSectionTab("knowledge");
    }
  }, []);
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
  const [feedError, setFeedError] = useState<string | null>(null);
  const [postNotice, setPostNotice] = useState<string | null>(null);

  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [reactionCountsByPost, setReactionCountsByPost] = useState<Record<string, ReactionCounts>>({});
  const [myReactionsByPost, setMyReactionsByPost] = useState<Record<string, CommunityReactionKind[]>>({});
  const [poppingReaction, setPoppingReaction] = useState<string | null>(null);

  // Reddit-style composer state
  const [isPosting, setIsPosting] = useState(false);
  const [title, setTitle] = useState("");
  const [topicCode, setTopicCode] = useState<CommunityTopicCode | "">("");
  const [content, setContent] = useState("");
  const [isAnonymous, setIsAnonymous] = useState(true);
  const [replyIntent, setReplyIntent] = useState<CommunityReplyIntent | "">("");
  const [imageFiles, setImageFiles] = useState<File[]>([]);
  const [imagePreviewUrls, setImagePreviewUrls] = useState<string[]>([]);
  const [copiedPostId, setCopiedPostId] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Report modal state
  const [reportingPostId, setReportingPostId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState("");
  const [reportSuccess, setReportSuccess] = useState(false);
  const [lastHiddenPost, setLastHiddenPost] = useState<ApiCommunityPost | null>(null);

  useEffect(() => {
    if (imageFiles.length === 0) {
      setImagePreviewUrls([]);
      return;
    }
    const urls = imageFiles.map((file) => URL.createObjectURL(file));
    setImagePreviewUrls(urls);
    return () => {
      for (const u of urls) URL.revokeObjectURL(u);
    };
  }, [imageFiles]);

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
          const sortParam = sortBy === "popular" ? "sort=popular" : "sort=new";
          const params = new URLSearchParams();
          params.set("limit", String(PAGE_SIZE));
          params.set("offset", String(nextOffset));
          if (selectedTopic) params.set("topic", selectedTopic);
          if (debouncedSearch) params.set("search", debouncedSearch);
          data = await apiRequest<ApiCommunityPost[]>(
            `/api/v1/community/posts?${sortParam}&${params.toString()}`
          );
        }
        const safe = Array.isArray(data) ? data : [];
        setFeedError(null);
        setPosts((prev) => (append ? [...prev, ...safe] : safe));
        setReactionCountsByPost((prev) => {
          const next = append ? { ...prev } : {};
          for (const p of safe) {
            next[p.id] = {
              empathy: Number(p.reaction_counts?.empathy ?? 0),
              listen: Number(p.reaction_counts?.listen ?? 0),
              encourage: Number(p.reaction_counts?.encourage ?? 0),
            };
          }
          return next;
        });
        setMyReactionsByPost((prev) => {
          const next = append ? { ...prev } : {};
          for (const p of safe) {
            if (Array.isArray(p.my_reactions)) {
              next[p.id] = p.my_reactions;
            }
          }
          return next;
        });
        setOffset(nextOffset + safe.length);
        setHasMore(safe.length >= PAGE_SIZE);
      } catch (err) {
        if (!append) setPosts([]);
        setHasMore(false);
        setFeedError(
          err instanceof ApiError && err.message
            ? err.message
            : COPY_VI.community.loadFeedError
        );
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
    const selected = Array.from(e.target.files || []);
    e.target.value = "";
    if (selected.length === 0) return;

    const validFiles: File[] = [];
    for (const file of selected) {
      const err = validateCommunityImageFile(file);
      if (err) {
        setFormError(err);
        return;
      }
      validFiles.push(file);
    }

    if (imageFiles.length + validFiles.length > MAX_COMMUNITY_IMAGES_PER_POST) {
      setFormError(COPY_VI.community.maxImagesError);
      const remaining = Math.max(0, MAX_COMMUNITY_IMAGES_PER_POST - imageFiles.length);
      if (remaining > 0) {
        setImageFiles((prev) => [...prev, ...validFiles.slice(0, remaining)]);
      }
      return;
    }

    setFormError(null);
    setImageFiles((prev) => [...prev, ...validFiles]);
  };

  const handleRemoveImage = (indexToRemove: number) => {
    setImageFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleSharePost = async (postId: string) => {
    try {
      const shareUrl = `${window.location.origin}/community/${postId}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
      }
      setCopiedPostId(postId);
      setTimeout(() => {
        setCopiedPostId((prev) => (prev === postId ? null : prev));
      }, 2000);
    } catch {
      // Ignore clipboard permission error
    }
  };

  const handleCreatePost = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!topicCode) {
      setFormError(COPY_VI.community.topicRequired);
      return;
    }
    if (!title.trim() || !content.trim()) return;
    if (imageFiles.length > MAX_COMMUNITY_IMAGES_PER_POST) {
      setFormError(COPY_VI.community.maxImagesError);
      return;
    }
    for (const file of imageFiles) {
      const imgErr = validateCommunityImageFile(file);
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
      if (imageFiles.length > 0) {
        let latestUrl: string | null = created.image_url ?? null;
        let latestUrls: string[] = Array.isArray(created.image_urls) ? created.image_urls : [];
        for (const file of imageFiles) {
          const fd = new FormData();
          fd.append("file", file);
          const uploaded = await apiRequest<{ image_url: string; image_urls?: string[] }>(
            `/api/v1/community/posts/${created.id}/image`,
            {
              method: "POST",
              body: fd,
            }
          );
          latestUrl = uploaded.image_url || latestUrl;
          if (Array.isArray(uploaded.image_urls)) {
            latestUrls = uploaded.image_urls;
          } else if (uploaded.image_url) {
            latestUrls = [...latestUrls, uploaded.image_url];
          }
        }
        finalPost = { ...created, image_url: latestUrl, image_urls: latestUrls };
      }

      if (finalPost.approval_status === "pending_approval") {
        setPostNotice(COPY_VI.community.knowledgePendingNotice);
      } else {
        setPostNotice(null);
        if (activeTab === "feed") {
          setPosts((prev) => [finalPost, ...prev]);
        }
      }
      setTitle("");
      setTopicCode("");
      setContent("");
      setReplyIntent("");
      setImageFiles([]);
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
    setPoppingReaction(`${postId}:${kind}`);
    setTimeout(() => {
      setPoppingReaction((prev) => (prev === `${postId}:${kind}` ? null : prev));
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
      if (res && res.counts) {
        setReactionCountsByPost((prev) => ({ ...prev, [postId]: res.counts }));
        setMyReactionsByPost((prev) => {
          if (Array.isArray(res.my_reactions)) {
            return { ...prev, [postId]: res.my_reactions };
          }
          const current = new Set(prev[postId] || []);
          if (res.active === true) current.add(kind);
          else if (res.active === false) current.delete(kind);
          else if (current.has(kind)) current.delete(kind);
          else current.add(kind);
          return { ...prev, [postId]: Array.from(current) };
        });
        const total =
          (res.counts.empathy || 0) +
          (res.counts.listen || 0) +
          (res.counts.encourage || 0);
        setPosts((prev) =>
          prev.map((p) =>
            p.id === postId
              ? {
                  ...p,
                  likes_count: total,
                  reaction_counts: res.counts,
                  my_reactions: Array.isArray(res.my_reactions) ? res.my_reactions : p.my_reactions,
                }
              : p
          )
        );
      }
    } catch {
      // Ignore transient error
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
      // Ignore transient error
    }
  };

  const handleHidePost = async (postId: string) => {
    const target = posts.find((p) => p.id === postId) || null;
    try {
      await apiRequest(`/api/v1/community/posts/${postId}/hide`, {
        method: "POST",
      });
      setPosts((prev) => prev.filter((p) => p.id !== postId));
      if (target) {
        setLastHiddenPost(target);
      }
    } catch {
      // Ignore transient error
    }
  };

  const handleUndoHidePost = async () => {
    if (!lastHiddenPost) return;
    const restored = lastHiddenPost;
    setLastHiddenPost(null);
    try {
      await apiRequest(`/api/v1/community/posts/${restored.id}/hide`, {
        method: "DELETE",
      });
      setPosts((prev) => (prev.some((p) => p.id === restored.id) ? prev : [restored, ...prev]));
    } catch {
      // Ignore transient error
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
      }, 1400);
    } catch {
      // Ignore transient error
    }
  };

  const renderReactionIcon = (kind: CommunityReactionKind, isActive = false) => {
    if (kind === "empathy") {
      return <Heart className={cn("w-4 h-4 transition-transform", isActive && "fill-current scale-110")} />;
    }
    if (kind === "listen") {
      return <Ear className={cn("w-4 h-4 transition-transform", isActive && "scale-110 stroke-[2.4]")} />;
    }
    return <Sparkles className={cn("w-4 h-4 transition-transform", isActive && "fill-current scale-110")} />;
  };

  const getActiveReactionClasses = (kind: CommunityReactionKind, isActive: boolean, hasCount: boolean) => {
    if (!isActive) {
      return hasCount
        ? "bg-[var(--surface-secondary)] border border-primary/25 text-ink hover:border-primary/50 hover:bg-[var(--sage-soft)]"
        : "bg-[var(--surface-secondary)] border border-transparent text-ink-muted hover:border-primary/25 hover:bg-[var(--sage-soft)] hover:text-primary";
    }
    if (kind === "empathy") {
      return "bg-rose-500/15 border border-rose-500/50 text-rose-500 ring-1 ring-rose-500/30 shadow-sm";
    }
    if (kind === "listen") {
      return "bg-sky-500/15 border border-sky-500/50 text-sky-500 ring-1 ring-sky-500/30 shadow-sm";
    }
    return "bg-amber-500/15 border border-amber-500/50 text-amber-500 ring-1 ring-amber-500/30 shadow-sm";
  };

  const feedKey = `${activeTab}-${sortBy}-${selectedTopic}`;

  return (
    <div className="max-w-7xl mx-auto pb-14 space-y-6">
      {/* Top Social Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-border">
        <div>
          <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold mb-2">
            <Users className="w-3.5 h-3.5" />
            <span>{COPY_VI.community.s5}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
            {COPY_VI.community.s6}
          </h1>
          <p className="text-sm text-ink-muted mt-1">{COPY_VI.community.s7}</p>
        </div>

        {sectionTab === "community" && (
          <button
            type="button"
            onClick={() => {
              setFormError(null);
              setIsPosting((v) => !v);
            }}
            className="min-h-[44px] px-5 py-2.5 rounded-full gradient-btn-primary text-sm font-semibold inline-flex items-center justify-center gap-2 self-start sm:self-auto shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>{COPY_VI.community.createPostBtn}</span>
          </button>
        )}
      </div>

      {/* Primary Section Tabs: Community Feed vs Knowledge & Reference Library */}
      <div
        role="tablist"
        aria-label={COPY_VI.community.s6}
        className="flex flex-wrap sm:inline-flex items-center gap-1.5 p-1.5 rounded-2xl bg-[var(--surface-secondary)] border border-border w-full sm:w-auto max-w-full"
      >
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === "community"}
          onClick={() => setSectionTab("community")}
          className={cn(
            "min-h-[40px] flex-1 sm:flex-initial justify-center px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all duration-200",
            sectionTab === "community"
              ? "bg-[var(--card)] text-primary shadow-sm border border-primary/25"
              : "text-ink-muted hover:text-ink"
          )}
        >
          <Users className="w-4 h-4 shrink-0" />
          <span className="truncate">{COPY_VI.community.tabCommunityFeed}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={sectionTab === "knowledge"}
          onClick={() => setSectionTab("knowledge")}
          className={cn(
            "min-h-[40px] flex-1 sm:flex-initial justify-center px-3 sm:px-4 py-2 rounded-xl text-xs sm:text-sm font-bold inline-flex items-center gap-2 transition-all duration-200",
            sectionTab === "knowledge"
              ? "bg-[var(--card)] text-primary shadow-sm border border-primary/25"
              : "text-ink-muted hover:text-ink"
          )}
        >
          <BookOpen className="w-4 h-4 shrink-0" />
          <span className="truncate">{COPY_VI.community.tabKnowledge}</span>
        </button>
      </div>

      {sectionTab === "knowledge" ? (
        <KnowledgeLibraryTab />
      ) : (
      /* 2-Column Reddit-Inspired Workspace */
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* MAIN FEED COLUMN */}
        <div className="lg:col-span-8 space-y-5 min-w-0">
          {/* Quick Reddit-style Create Post Trigger OR Expanded Pro Composer */}
          {!isPosting ? (
            <Card className="p-4 flex items-center gap-3 hover:border-primary/40 cursor-pointer">
              <div className="w-10 h-10 rounded-full bg-[var(--sage-soft)] text-primary flex items-center justify-center font-bold text-sm shrink-0">
                <Users className="w-5 h-5" />
              </div>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setIsPosting(true);
                }}
                className="flex-1 min-w-0 truncate min-h-[44px] text-left px-3.5 sm:px-4 py-2.5 rounded-full bg-[var(--surface-secondary)] border border-border hover:border-primary/45 text-xs sm:text-sm text-ink-muted transition-all duration-200 motion-reduce:transition-none"
              >
                {COPY_VI.community.quickTriggerPlaceholder}
              </button>
              <button
                type="button"
                onClick={() => {
                  setFormError(null);
                  setIsPosting(true);
                }}
                aria-label={COPY_VI.community.quickImageAria}
                className="min-h-[44px] min-w-[44px] rounded-full bg-[var(--surface-secondary)] border border-border hover:bg-[var(--sage-soft)] hover:text-primary flex items-center justify-center text-ink-muted transition-colors motion-reduce:transition-none"
              >
                <ImageIcon className="w-4 h-4" />
              </button>
            </Card>
          ) : (
            <Card className="p-6 space-y-5 border-primary/35 tab-panel-enter">
              <div className="flex items-center justify-between pb-3 border-b border-border">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-[var(--sage-soft)] text-primary flex items-center justify-center">
                    <Plus className="w-5 h-5" />
                  </div>
                  <div>
                    <h2 className="text-base font-bold text-ink">{COPY_VI.community.createPostTitle}</h2>
                    <p className="text-xs text-ink-muted">{COPY_VI.community.composerHint}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsPosting(false)}
                  aria-label={COPY_VI.community.closeComposerAria}
                  className="min-h-[40px] min-w-[40px] rounded-full hover:bg-surface-muted flex items-center justify-center text-ink-muted hover:text-ink transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {formError && <Alert variant="warning">{formError}</Alert>}

              <form onSubmit={handleCreatePost} className="space-y-4">
                {/* Step 1: Flair Topic Selector Pills */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                    {COPY_VI.community.topicLabel} <span className="text-rose-500">*</span>
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {COMMUNITY_TOPIC_OPTIONS.map((opt) => {
                      const active = topicCode === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => {
                            setTopicCode(opt.code);
                            if (opt.code === "knowledge") {
                              setIsAnonymous(false);
                            }
                          }}
                          className={cn(
                            "px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-all duration-150 motion-reduce:transition-none inline-flex items-center gap-1.5",
                            active
                              ? "bg-primary text-[var(--primary-foreground)] border-primary shadow-sm"
                              : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:border-primary/50 hover:text-ink"
                          )}
                        >
                          <Hash className="w-3 h-3 opacity-80" />
                          <span>{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  {topicCode === "knowledge" && (
                    <Alert variant="info">{COPY_VI.community.knowledgeComposerHint}</Alert>
                  )}
                </div>

                {/* Title */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                      {COPY_VI.community.titleLabel}
                    </label>
                    <span className="text-[11px] text-ink-muted">{title.length}/140</span>
                  </div>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    maxLength={140}
                    required
                    placeholder={COPY_VI.community.titlePlaceholder}
                    className="w-full bg-[var(--surface-secondary)] border border-border rounded-2xl px-4 py-3 text-sm font-semibold text-ink placeholder:text-ink-muted/70 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors"
                  />
                </div>

                {/* Content with Rich Article Formatting Toolbar */}
                <RichArticleEditor
                  label={COPY_VI.community.contentLabel}
                  value={content}
                  onChange={setContent}
                  rows={6}
                  maxLength={5000}
                  required
                  placeholder={COPY_VI.community.contentPlaceholder}
                  hint={COPY_VI.community.richEditorHint}
                />

                {/* Reply Intent Pills */}
                <div className="space-y-2">
                  <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                    {COPY_VI.community.replyIntentLabel}
                  </label>
                  <div className="flex flex-wrap gap-2">
                    {REPLY_INTENT_OPTIONS.map((opt) => {
                      const active = replyIntent === opt.code;
                      return (
                        <button
                          key={opt.code}
                          type="button"
                          onClick={() => setReplyIntent(active ? "" : opt.code)}
                          className={cn(
                            "px-3.5 py-1.5 rounded-full text-xs font-medium border transition-all duration-150",
                            active
                              ? "bg-[var(--soft-blue)] text-[var(--soft-blue-text)] border-[var(--blue-accent)] font-semibold"
                              : "bg-[var(--surface-secondary)] text-ink-muted border-border hover:border-primary/40"
                          )}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Multi-Image Upload Dropzone & Preview Grid (up to 6 images) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-bold uppercase tracking-wider text-ink-muted block">
                      {COPY_VI.community.imageUploadMultiLabel}
                    </label>
                    <span className="text-[11px] font-semibold text-ink-muted">
                      {imageFiles.length}/{MAX_COMMUNITY_IMAGES_PER_POST}
                    </span>
                  </div>

                  {imagePreviewUrls.length > 0 ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                      {imagePreviewUrls.map((previewUrl, idx) => (
                        <div
                          key={`${previewUrl}-${idx}`}
                          className="relative aspect-[4/3] rounded-2xl overflow-hidden border border-border bg-[var(--surface-secondary)] group"
                        >
                          <img
                            src={previewUrl}
                            alt={`${COPY_VI.community.imagePreviewAlt} ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveImage(idx)}
                            aria-label={`${COPY_VI.community.removeImageAria} ${idx + 1}`}
                            className="absolute top-2 right-2 p-1.5 rounded-full bg-black/65 text-white hover:bg-black/85 transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      {imageFiles.length < MAX_COMMUNITY_IMAGES_PER_POST && (
                        <label className="aspect-[4/3] flex flex-col items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border hover:border-primary/60 bg-[var(--surface-secondary)]/70 cursor-pointer text-xs font-semibold text-ink-muted hover:text-primary transition-colors">
                          <Plus className="w-5 h-5" />
                          <span>{COPY_VI.community.addMoreImagesBtn}</span>
                          <input
                            type="file"
                            multiple
                            accept="image/png,image/jpeg,image/webp"
                            onChange={handleImageSelect}
                            className="hidden"
                          />
                        </label>
                      )}
                    </div>
                  ) : (
                    <label className="flex items-center justify-center gap-2.5 p-4 rounded-2xl border border-dashed border-border hover:border-primary/60 bg-[var(--surface-secondary)]/70 cursor-pointer text-xs text-ink-muted hover:text-primary transition-colors">
                      <ImageIcon className="w-4 h-4" />
                      <span>{COPY_VI.community.imageDropMultiHint}</span>
                      <input
                        type="file"
                        multiple
                        accept="image/png,image/jpeg,image/webp"
                        onChange={handleImageSelect}
                        className="hidden"
                      />
                    </label>
                  )}
                </div>

                {/* Anonymous Identity Card + Submit */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-3 border-t border-border">
                  <label className="inline-flex items-center gap-2.5 text-xs text-ink cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isAnonymous}
                      onChange={(e) => setIsAnonymous(e.target.checked)}
                      className="h-4 w-4 rounded accent-[var(--primary)] cursor-pointer"
                    />
                    <span className="font-medium">{COPY_VI.community.anonymousToggle}</span>
                  </label>

                  <div className="flex items-center gap-2.5 justify-end">
                    <button
                      type="button"
                      onClick={() => setIsPosting(false)}
                      className="min-h-[44px] px-4 py-2 rounded-full border border-border text-xs font-semibold text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
                    >
                      {COPY_VI.community.cancelBtn}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting}
                      className="min-h-[44px] px-5 py-2 rounded-full gradient-btn-primary text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isSubmitting ? COPY_VI.community.submitting : COPY_VI.community.publishBtn}</span>
                    </button>
                  </div>
                </div>
              </form>
            </Card>
          )}

          {/* Reddit-Style Sort, Tabs & Search Bar */}
          {lastHiddenPost && (
            <div className="rounded-xl border border-primary/30 bg-[var(--sage-soft)] px-4 py-2.5 flex items-center justify-between gap-3 text-xs text-ink">
              <span>{COPY_VI.community.postHiddenNotice}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleUndoHidePost()}
                  className="font-bold text-primary hover:underline"
                >
                  {COPY_VI.community.undoHideBtn}
                </button>
                <button
                  type="button"
                  onClick={() => setLastHiddenPost(null)}
                  className="text-ink-muted hover:text-ink"
                  aria-label="Close"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
          <Card className="p-3.5 space-y-3">
            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              {/* Feed / Sort Pills */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("feed");
                    setSortBy("new");
                  }}
                  className={cn(
                    "min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 motion-reduce:transition-none",
                    activeTab === "feed" && sortBy === "new"
                      ? "bg-[var(--sage-soft)] text-primary border border-primary/30"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  )}
                >
                  <Clock className="w-3.5 h-3.5" />
                  <span>{COPY_VI.community.sortNew}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("feed");
                    setSortBy("popular");
                  }}
                  className={cn(
                    "min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 motion-reduce:transition-none",
                    activeTab === "feed" && sortBy === "popular"
                      ? "bg-[var(--sage-soft)] text-primary border border-primary/30"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  )}
                >
                  <Flame className="w-3.5 h-3.5" />
                  <span>{COPY_VI.community.sortPopular}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab("saved")}
                  className={cn(
                    "min-h-[40px] px-3.5 py-1.5 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 motion-reduce:transition-none",
                    activeTab === "saved"
                      ? "bg-[var(--sage-soft)] text-primary border border-primary/30"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  )}
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  <span>{COPY_VI.community.tabSaved}</span>
                </button>
              </div>

              {/* Search Input */}
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={COPY_VI.community.searchPlaceholder}
                  className="w-full bg-[var(--surface-secondary)] border border-border rounded-full pl-10 pr-4 py-2 text-xs text-ink placeholder:text-ink-muted/75 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors"
                />
              </div>
            </div>

            {/* Horizontal Topic Flair Filter Strip */}
            {activeTab === "feed" && (
              <div className="flex items-center gap-1.5 overflow-x-auto pb-1 pt-1 border-t border-border/70">
                <button
                  type="button"
                  onClick={() => setSelectedTopic("")}
                  className={cn(
                    "px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors",
                    selectedTopic === ""
                      ? "bg-primary text-[var(--primary-foreground)]"
                      : "bg-[var(--surface-secondary)] text-ink-muted hover:text-ink"
                  )}
                >
                  {COPY_VI.community.topicAll}
                </button>
                {COMMUNITY_TOPIC_OPTIONS.map((opt) => (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => setSelectedTopic(selectedTopic === opt.code ? "" : opt.code)}
                    className={cn(
                      "px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                      selectedTopic === opt.code
                        ? "bg-primary text-[var(--primary-foreground)] font-semibold"
                        : "bg-[var(--surface-secondary)] text-ink-muted hover:text-ink"
                    )}
                  >
                    #{opt.label}
                  </button>
                ))}
              </div>
            )}
          </Card>

          {/* Knowledge pending notice or Feed load error */}
          {postNotice && <Alert variant="info">{postNotice}</Alert>}
          {feedError && <Alert variant="warning">{feedError}</Alert>}

          {/* Feed List with Smooth Tab Transition */}
          <div key={feedKey} className="space-y-4 tab-panel-enter">
            {isLoading ? (
              <div className="space-y-4">
                {[1, 2, 3].map((n) => (
                  <Card key={n} className="p-6 animate-pulse space-y-3">
                    <div className="h-4 w-40 rounded-full bg-surface-muted" />
                    <div className="h-5 w-3/4 rounded-lg bg-surface-muted" />
                    <div className="h-16 w-full rounded-xl bg-surface-muted" />
                  </Card>
                ))}
              </div>
            ) : filteredPosts.length === 0 ? (
              <EmptyState
                title={
                  activeTab === "saved"
                    ? COPY_VI.community.savedEmptyTitle
                    : COPY_VI.community.emptyTitle
                }
                description={
                  activeTab === "saved"
                    ? COPY_VI.community.savedEmptyDesc
                    : COPY_VI.community.emptyDesc
                }
              />
            ) : (
              filteredPosts.map((post) => {
                const isWarning = Boolean(post.content_warning) && !revealedIds[post.id];
                const counts = reactionCountsByPost[post.id] ?? {
                  empathy: Number(post.reaction_counts?.empathy ?? 0),
                  listen: Number(post.reaction_counts?.listen ?? 0),
                  encourage: Number(post.reaction_counts?.encourage ?? 0),
                };
                const myReactionSet = new Set<CommunityReactionKind>(
                  myReactionsByPost[post.id] ?? post.my_reactions ?? []
                );
                const hasEmpathy = myReactionSet.has("empathy");
                const hasEncourage = myReactionSet.has("encourage");
                const authorLabel = post.is_anonymous
                  ? post.anonymous_label || COPY_VI.community.anonymousAuthor
                  : post.author_name || COPY_VI.community.anonymousAuthor;
                const postImages = getPostImageUrls(post);
                const intentObj = REPLY_INTENT_OPTIONS.find((r) => r.code === post.reply_intent);
                const isSaved = Boolean(savedIds[post.id]);
                const isCopied = copiedPostId === post.id;

                return (
                  <article
                    key={post.id}
                    className="astra-card overflow-hidden flex flex-col sm:flex-row"
                  >
                    {/* Reddit-Style Left Empathy Vote Rail (Desktop) */}
                    <div className="hidden sm:flex flex-col items-center justify-start gap-1.5 w-14 py-5 bg-[var(--surface-secondary)]/70 border-r border-border/70 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleToggleReaction(post.id, "empathy")}
                        aria-label={COPY_VI.community.voteUpAria}
                        aria-pressed={hasEmpathy}
                        className={cn(
                          "w-9 h-9 rounded-xl flex items-center justify-center transition-all duration-150 active:scale-90",
                          hasEmpathy
                            ? "bg-rose-500/15 text-rose-500 border border-rose-500/50 shadow-sm"
                            : "text-ink-muted hover:text-primary hover:bg-[var(--sage-soft)]"
                        )}
                      >
                        <ArrowUp className={cn("w-5 h-5", hasEmpathy && "stroke-[2.6]")} />
                      </button>
                      <span className={cn("text-xs font-extrabold", (hasEmpathy || hasEncourage) ? "text-primary" : "text-ink")}>
                        {post.likes_count || 0}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleToggleReaction(post.id, "encourage")}
                        aria-label={COPY_VI.community.voteEncourageAria}
                        aria-pressed={hasEncourage}
                        className={cn(
                          "w-8 h-8 rounded-xl flex items-center justify-center transition-all duration-150 active:scale-90",
                          hasEncourage
                            ? "bg-amber-500/15 text-amber-500 border border-amber-500/50 shadow-sm"
                            : "text-ink-muted hover:text-amber-500 hover:bg-amber-500/10"
                        )}
                      >
                        <Sparkles className={cn("w-4 h-4", hasEncourage && "fill-current")} />
                      </button>
                    </div>

                    {/* Main Post Content */}
                    <div className="flex-1 p-5 sm:p-6 space-y-3.5 min-w-0">
                      {/* Post Meta Header */}
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0 flex-wrap">
                          {!post.is_anonymous && post.author_profile_id ? (
                            <Link
                              href={`/users/${post.author_profile_id}`}
                              title={COPY_VI.community.viewAuthorProfileTitle}
                              className="inline-flex items-center gap-2 group min-w-0"
                            >
                              {post.author_avatar_url ? (
                                <img
                                  src={post.author_avatar_url}
                                  alt={authorLabel}
                                  className="w-7 h-7 rounded-full object-cover border border-border shrink-0"
                                />
                              ) : (
                                <div className="w-7 h-7 rounded-full bg-[var(--sage-soft)] text-primary flex items-center justify-center text-xs font-bold shrink-0">
                                  {authorLabel.charAt(0).toUpperCase()}
                                </div>
                              )}
                              <span className="text-xs font-bold text-ink group-hover:text-primary group-hover:underline truncate">
                                {authorLabel}
                              </span>
                            </Link>
                          ) : (
                            <>
                              <div className="w-7 h-7 rounded-full bg-[var(--sage-soft)] text-primary flex items-center justify-center text-xs font-bold shrink-0">
                                {authorLabel.charAt(0).toUpperCase()}
                              </div>
                              <span className="text-xs font-bold text-ink truncate">
                                {authorLabel}
                              </span>
                            </>
                          )}
                          <span className="text-[11px] text-ink-muted">•</span>
                          <span className="text-[11px] text-ink-muted">
                            {post.created_at ? formatDateVi(post.created_at) : ""}
                          </span>
                          {post.topic_code && (
                            <button
                              type="button"
                              onClick={() => setSelectedTopic(post.topic_code as CommunityTopicCode)}
                              className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--sage-soft)] text-primary hover:opacity-85 transition-opacity"
                            >
                              #{getTopicLabel(post.topic_code)}
                            </button>
                          )}
                          {intentObj && (
                            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--soft-blue)] text-[var(--soft-blue-text)]">
                              {intentObj.label}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Approved Knowledge Post Verified Author Attribution */}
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

                      {/* Title */}
                      <Link
                        href={`/community/${post.id}`}
                        className="block group"
                      >
                        <h3 className="text-lg font-bold text-ink group-hover:text-primary transition-colors leading-snug">
                          {post.title}
                        </h3>
                      </Link>

                      {/* Content Warning Gate OR Body */}
                      {isWarning ? (
                        <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-amber-500/35 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-2.5 text-xs text-ink-muted">
                            <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                            <span>{COPY_VI.community.contentWarningNotice}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setRevealedIds((prev) => ({ ...prev, [post.id]: true }))
                            }
                            className="px-3.5 py-1.5 rounded-full bg-surface border border-border text-xs font-semibold text-ink hover:border-primary shrink-0"
                          >
                            {COPY_VI.community.revealWarningBtn}
                          </button>
                        </div>
                      ) : (
                        <>
                          <FormattedArticleBody content={post.content} compact />
                          {postImages.length > 0 && (
                            <CommunityImageGallery images={postImages} altPrefix={post.title} />
                          )}
                        </>
                      )}

                      {/* Reddit-Style Bottom Action Strip */}
                      <div className="pt-2.5 border-t border-border/70 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {REACTION_OPTIONS.map((opt) => {
                            const cnt = Number(counts?.[opt.kind] ?? 0);
                            const isActive = myReactionSet.has(opt.kind);
                            const isPopping = poppingReaction === `${post.id}:${opt.kind}`;
                            return (
                              <button
                                key={opt.kind}
                                type="button"
                                onClick={() => handleToggleReaction(post.id, opt.kind)}
                                aria-pressed={isActive}
                                className={cn(
                                  "min-h-[36px] px-3 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-all duration-150 active:scale-95 motion-reduce:transition-none",
                                  getActiveReactionClasses(opt.kind, isActive, cnt > 0),
                                  isPopping && "scale-105"
                                )}
                              >
                                {renderReactionIcon(opt.kind, isActive)}
                                <span>{opt.label}</span>
                                <span
                                  className={cn(
                                    "px-1.5 py-0.5 rounded-full text-[11px] font-bold leading-none",
                                    isActive
                                      ? "bg-current/10"
                                      : cnt > 0
                                      ? "text-primary font-extrabold"
                                      : "text-ink-muted/75"
                                  )}
                                >
                                  {cnt}
                                </span>
                              </button>
                            );
                          })}

                          <Link
                            href={`/community/${post.id}`}
                            className="min-h-[36px] px-3 py-1 rounded-full bg-[var(--surface-secondary)] hover:bg-[var(--soft-blue)] text-ink-muted hover:text-[var(--soft-blue-text)] text-xs font-semibold inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none"
                          >
                            <MessageSquare className="w-3.5 h-3.5" />
                            <span>
                              {post.comments_count || 0} {COPY_VI.community.commentsCountSuffix}
                            </span>
                          </Link>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => void handleSharePost(post.id)}
                            aria-label={COPY_VI.community.shareBtn}
                            className={cn(
                              "min-h-[36px] px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-colors",
                              isCopied
                                ? "bg-[var(--sage-soft)] text-primary"
                                : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                            )}
                          >
                            {isCopied ? (
                              <Check className="w-3.5 h-3.5" />
                            ) : (
                              <Share2 className="w-3.5 h-3.5" />
                            )}
                            <span className="hidden sm:inline">
                              {isCopied ? COPY_VI.community.copiedLinkBtn : COPY_VI.community.shareBtn}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleSave(post.id)}
                            aria-label={COPY_VI.community.savePostAria}
                            className={cn(
                              "min-h-[36px] px-2.5 py-1 rounded-full text-xs font-semibold inline-flex items-center gap-1 transition-colors",
                              isSaved
                                ? "bg-[var(--sage-soft)] text-primary"
                                : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                            )}
                          >
                            <Bookmark className="w-3.5 h-3.5" />
                            <span className="hidden sm:inline">
                              {isSaved ? COPY_VI.community.savedBtn : COPY_VI.community.saveBtn}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleHidePost(post.id)}
                            aria-label={COPY_VI.community.hidePostAria}
                            title={COPY_VI.community.hidePostAria}
                            className="min-h-[36px] px-2 py-1 rounded-full text-ink-muted hover:bg-surface-muted hover:text-ink transition-colors inline-flex items-center"
                          >
                            <EyeOff className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              setReportingPostId(post.id);
                              setReportReason("");
                              setReportSuccess(false);
                            }}
                            aria-label={COPY_VI.community.reportPostAria}
                            title={COPY_VI.community.reportShort}
                            className="min-h-[36px] px-2 py-1 rounded-full text-ink-muted hover:bg-rose-500/10 hover:text-rose-600 transition-colors inline-flex items-center"
                          >
                            <Flag className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })
            )}

            {hasMore && !isLoading && (
              <div className="flex justify-center pt-2">
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={() => void loadPosts(offset, true)}
                  className="min-h-[44px] px-6 py-2.5 rounded-full border border-border bg-[var(--card)] text-xs font-semibold text-ink hover:border-primary hover:text-primary transition-colors disabled:opacity-60"
                >
                  {isLoadingMore ? COPY_VI.community.loadingMore : COPY_VI.community.loadMoreBtn}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* RIGHT REDDIT-STYLE COMMUNITY SIDEBAR */}
        <aside className="lg:col-span-4 space-y-5 lg:sticky lg:top-32">
          {/* Community About Banner Card */}
          <Card className="p-0 overflow-hidden">
            <div className="h-14 bg-gradient-to-r from-[var(--primary)] to-[var(--blue-accent)]" />
            <div className="p-5 -mt-6 space-y-3.5">
              <div className="flex items-end gap-3">
                <div className="w-12 h-12 rounded-2xl bg-[var(--card)] border-2 border-[var(--card)] shadow-md flex items-center justify-center text-primary">
                  <Users className="w-6 h-6" />
                </div>
                <div className="pb-0.5">
                  <h2 className="text-base font-extrabold text-ink">c/MindTrace</h2>
                  <p className="text-xs text-ink-muted">{COPY_VI.community.sidebarSubtitle}</p>
                </div>
              </div>
              <p className="text-xs text-ink-muted leading-relaxed">
                {COPY_VI.community.s10}
              </p>
              <div className="flex flex-col gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setFormError(null);
                    setIsPosting(true);
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                  className="w-full min-h-[42px] rounded-full gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>{COPY_VI.community.sidebarCreateBtn}</span>
                </button>
                <Link
                  href="/messages"
                  className="w-full min-h-[42px] rounded-full border border-border bg-[var(--surface-secondary)] hover:border-primary text-xs font-semibold text-ink flex items-center justify-center gap-1.5 transition-colors"
                >
                  <MessageSquare className="w-4 h-4 text-primary" />
                  <span>{COPY_VI.community.sidebarMessagesBtn}</span>
                </Link>
              </div>
            </div>
          </Card>

          {/* Trending Topics Card */}
          <Card className="p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
              <Hash className="w-3.5 h-3.5 text-primary" />
              <span>{COPY_VI.community.sidebarTopicsHeading}</span>
            </h3>
            <div className="flex flex-wrap gap-2">
              {COMMUNITY_TOPIC_OPTIONS.map((opt) => {
                const active = selectedTopic === opt.code;
                return (
                  <button
                    key={opt.code}
                    type="button"
                    onClick={() => {
                      setActiveTab("feed");
                      setSelectedTopic(active ? "" : opt.code);
                    }}
                    className={cn(
                      "px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors",
                      active
                        ? "bg-primary text-[var(--primary-foreground)] border-primary"
                        : "bg-[var(--surface-secondary)] text-ink border-border hover:border-primary/50"
                    )}
                  >
                    #{opt.label}
                  </button>
                );
              })}
            </div>
          </Card>

          {/* Community Norms */}
          <Card className="p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-primary" />
              <span>{COPY_VI.community.sidebarNormsHeading}</span>
            </h3>
            <ol className="space-y-2 text-xs text-ink-muted leading-relaxed">
              <li className="flex gap-2">
                <span className="font-bold text-primary">1.</span>
                <span>{COPY_VI.community.sidebarNorm1}</span>
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-primary">2.</span>
                <span>{COPY_VI.community.sidebarNorm2}</span>
              </li>
              <li className="flex gap-2">
                <span className="font-bold text-primary">3.</span>
                <span>{COPY_VI.community.sidebarNorm3}</span>
              </li>
            </ol>
          </Card>
        </aside>
      </div>
      )}

      {/* Report Modal */}
      {reportingPostId && (
        <div className="fixed inset-0 z-50 bg-black/55 backdrop-blur-sm flex items-center justify-center p-4">
          <Card className="w-full max-w-md p-6 space-y-4 tab-panel-enter">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold text-ink flex items-center gap-2">
                <Flag className="w-4 h-4 text-rose-500" />
                <span>{COPY_VI.community.reportTitle}</span>
              </h3>
              <button
                type="button"
                onClick={() => setReportingPostId(null)}
                className="p-1.5 rounded-full hover:bg-surface-muted text-ink-muted"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {reportSuccess ? (
              <div className="p-4 rounded-2xl bg-[var(--sage-soft)] text-primary text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{COPY_VI.community.reportSubmitted}</span>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {[
                    COPY_VI.community.reportReason1,
                    COPY_VI.community.reportReason2,
                    COPY_VI.community.reportReason3,
                  ].map((reason) => (
                    <button
                      key={reason}
                      type="button"
                      onClick={() => setReportReason(reason)}
                      className={cn(
                        "w-full text-left px-3.5 py-2.5 rounded-xl border text-xs font-medium transition-colors",
                        reportReason === reason
                          ? "bg-[var(--sage-soft)] border-primary text-ink font-semibold"
                          : "bg-[var(--surface-secondary)] border-border text-ink-muted hover:text-ink"
                      )}
                    >
                      {reason}
                    </button>
                  ))}
                </div>
                <div className="flex justify-end gap-2 pt-2">
                  <button
                    type="button"
                    onClick={() => setReportingPostId(null)}
                    className="min-h-[40px] px-4 py-2 rounded-full border border-border text-xs font-semibold text-ink-muted"
                  >
                    {COPY_VI.community.reportCancel}
                  </button>
                  <button
                    type="button"
                    disabled={!reportReason}
                    onClick={submitReport}
                    className="min-h-[40px] px-4 py-2 rounded-full bg-rose-600 text-white text-xs font-semibold disabled:opacity-50"
                  >
                    {COPY_VI.community.reportSubmit}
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
