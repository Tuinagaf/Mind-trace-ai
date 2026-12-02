"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { MessageSquare, FileText, Eye, EyeOff, ExternalLink } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { ApiError } from "@/lib/apiClient";
import {
  listMyCommunityComments,
  listMyCommunityPosts,
  toggleMyPostVisibility,
  type MyCommunityCommentItem,
  type MyCommunityPostItem,
} from "@/lib/accountActivityApi";
import { COPY_VI } from "../../../../shared/copy/vi";

type ActivityTab = "posts" | "comments";

export function ProfileCommunityActivitySection() {
  const p = COPY_VI.profile;
  const [tab, setTab] = useState<ActivityTab>("posts");
  const [posts, setPosts] = useState<MyCommunityPostItem[]>([]);
  const [comments, setComments] = useState<MyCommunityCommentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [togglingPostId, setTogglingPostId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    if (
      typeof listMyCommunityPosts !== "function" ||
      typeof listMyCommunityComments !== "function"
    ) {
      setLoading(false);
      return;
    }
    setLoading(true);
    Promise.all([listMyCommunityPosts(50), listMyCommunityComments(50)])
      .then(([postRows, commentRows]) => {
        if (!active) return;
        setPosts(Array.isArray(postRows) ? postRows : []);
        setComments(Array.isArray(commentRows) ? commentRows : []);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof ApiError ? err.message : p.communityLoadError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [p.communityLoadError]);

  const handleToggleVisibility = async (post: MyCommunityPostItem) => {
    if (togglingPostId || typeof toggleMyPostVisibility !== "function") return;
    setTogglingPostId(post.id);
    setError(null);
    try {
      const updated = await toggleMyPostVisibility(post.id, !post.is_hidden);
      setPosts((prev) =>
        prev.map((item) =>
          item.id === post.id
            ? { ...item, is_hidden: Boolean(updated.is_hidden) }
            : item
        )
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : p.communityToggleError);
    } finally {
      setTogglingPostId(null);
    }
  };

  return (
    <section className="astra-card p-6 md:p-8 space-y-5">
      <div className="space-y-1 border-b border-border pb-4">
        <h2 className="text-sm font-bold text-ink flex items-center gap-2">
          <MessageSquare className="w-4 h-4 text-primary" />
          <span>{p.communityActivityTitle}</span>
        </h2>
        <p className="text-xs text-ink-muted">{p.communityActivitySubtitle}</p>
      </div>

      <div className="flex flex-wrap gap-2" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "posts"}
          onClick={() => setTab("posts")}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors motion-reduce:transition-none ${
            tab === "posts"
              ? "bg-primary/15 text-primary border-primary/40"
              : "bg-surface-muted text-ink-muted border-border hover:text-ink"
          }`}
        >
          <FileText className="w-3.5 h-3.5" />
          <span>
            {p.communityTabPosts} ({posts.length})
          </span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "comments"}
          onClick={() => setTab("comments")}
          className={`min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors motion-reduce:transition-none ${
            tab === "comments"
              ? "bg-primary/15 text-primary border-primary/40"
              : "bg-surface-muted text-ink-muted border-border hover:text-ink"
          }`}
        >
          <MessageSquare className="w-3.5 h-3.5" />
          <span>
            {p.communityTabComments} ({comments.length})
          </span>
        </button>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}

      {loading ? (
        <p className="text-xs text-ink-muted">{p.communityLoading}</p>
      ) : tab === "posts" ? (
        posts.length === 0 ? (
          <p className="text-xs text-ink-muted">{p.communityEmptyPosts}</p>
        ) : (
          <ul className="space-y-3">
            {posts.map((post) => (
              <li
                key={post.id}
                className="p-4 rounded-xl bg-surface-muted border border-border flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold text-ink truncate">
                      {post.title || post.content.slice(0, 60)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${
                        post.is_hidden
                          ? "bg-surface text-ink-muted border-border"
                          : "bg-primary/15 text-primary border-primary/30"
                      }`}
                    >
                      {post.is_hidden
                        ? p.communityHiddenBadge
                        : p.communityVisibleBadge}
                    </span>
                  </div>
                  <p className="text-xs text-ink-muted line-clamp-2">
                    {post.content}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={togglingPostId === post.id}
                    onClick={() => handleToggleVisibility(post)}
                    className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-surface text-ink border border-border hover:border-primary hover:text-primary disabled:opacity-60 inline-flex items-center gap-1.5 transition-colors motion-reduce:transition-none"
                  >
                    {post.is_hidden ? (
                      <>
                        <Eye className="w-3.5 h-3.5" />
                        <span>{p.communityUnhideButton}</span>
                      </>
                    ) : (
                      <>
                        <EyeOff className="w-3.5 h-3.5" />
                        <span>{p.communityHideButton}</span>
                      </>
                    )}
                  </button>
                  {!post.is_hidden && (
                    <Link
                      href={`/community/${post.id}`}
                      className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-surface text-primary border border-primary/40 hover:bg-primary hover:text-white inline-flex items-center gap-1 transition-colors motion-reduce:transition-none"
                    >
                      <span>{p.communityViewPostLink}</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )
      ) : comments.length === 0 ? (
        <p className="text-xs text-ink-muted">{p.communityEmptyComments}</p>
      ) : (
        <ul className="space-y-3">
          {comments.map((cmt) => (
            <li
              key={cmt.id}
              className="p-4 rounded-xl bg-surface-muted border border-border flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="space-y-1 min-w-0">
                {cmt.post_title && (
                  <p className="text-[11px] font-semibold text-primary truncate">
                    {cmt.post_title}
                  </p>
                )}
                <p className="text-xs text-ink">{cmt.content}</p>
              </div>
              <Link
                href={`/community/${cmt.post_id}`}
                className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold bg-surface text-primary border border-primary/40 hover:bg-primary hover:text-white inline-flex items-center gap-1 transition-colors motion-reduce:transition-none shrink-0"
              >
                <span>{p.communityViewPostLink}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
