"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, ExternalLink, PlusCircle, Send } from "lucide-react";
import { Alert } from "@/components/ui/Alert";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { RichArticleEditor } from "@/components/ui/RichArticleEditor";
import { apiClient, ApiError } from "@/lib/apiClient";
import { COPY_VI } from "../../../../shared/copy/vi";

export interface AdminKnowledgeItem {
  id: string;
  slug: string;
  title: string;
  body: string;
  status: "draft" | "published";
  published_at: string | null;
  created_at: string | null;
}

function slugifyVi(input: string): string {
  return input
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 120);
}

export function AdminKnowledgeSection() {
  const c = COPY_VI.admin;
  const [statusFilter, setStatusFilter] = useState<"all" | "draft" | "published">("all");
  const [articles, setArticles] = useState<AdminKnowledgeItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [body, setBody] = useState("");
  const [creating, setCreating] = useState(false);
  const [publishingSlug, setPublishingSlug] = useState<string | null>(null);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await apiClient.get<AdminKnowledgeItem[]>(
        `/admin/knowledge?status=${statusFilter}&limit=50&offset=0`
      );
      setArticles(Array.isArray(rows) ? rows : []);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : c.knowledgeLoadError);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, c.knowledgeLoadError]);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const handleTitleChange = (val: string) => {
    setTitle(val);
    if (!slugTouched) {
      setSlug(slugifyVi(val));
    }
  };

  const handleCreateDraft = async (e: React.FormEvent) => {
    e.preventDefault();
    if (creating) return;
    setCreating(true);
    setError(null);
    setFeedback(null);
    try {
      const created = await apiClient.post<AdminKnowledgeItem>("/admin/knowledge", {
        slug: slug.trim().toLowerCase(),
        title: title.trim(),
        body: body.trim(),
      });
      setArticles((prev) => [created, ...prev]);
      setTitle("");
      setSlug("");
      setSlugTouched(false);
      setBody("");
      setFeedback(c.knowledgeCreateSuccess);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : c.knowledgeCreateError);
    } finally {
      setCreating(false);
    }
  };

  const handlePublish = async (targetSlug: string) => {
    if (publishingSlug) return;
    setPublishingSlug(targetSlug);
    setError(null);
    setFeedback(null);
    try {
      const updated = await apiClient.post<{
        slug: string;
        status: "published";
        published_at: string | null;
      }>(`/admin/knowledge/${encodeURIComponent(targetSlug)}/publish`);
      setArticles((prev) =>
        prev.map((item) =>
          item.slug === targetSlug
            ? {
                ...item,
                status: "published",
                published_at: updated?.published_at ?? new Date().toISOString(),
              }
            : item
        )
      );
      setFeedback(c.knowledgePublishSuccess);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : c.knowledgePublishError);
    } finally {
      setPublishingSlug(null);
    }
  };

  return (
    <Card className="space-y-6 p-6">
      <div className="space-y-1 border-b border-border pb-4">
        <h2 className="text-base font-bold text-ink flex items-center gap-2">
          <BookOpen className="w-4 h-4 text-primary" />
          <span>{c.knowledgeTitle}</span>
        </h2>
        <p className="text-xs text-ink-muted">{c.knowledgeSubtitle}</p>
      </div>

      {error && <Alert variant="warning">{error}</Alert>}
      {feedback && <Alert variant="info">{feedback}</Alert>}

      {/* Create Draft Form */}
      <form
        onSubmit={handleCreateDraft}
        className="space-y-3 p-4 rounded-xl bg-surface-muted border border-border"
      >
        <h3 className="text-xs font-bold text-ink flex items-center gap-1.5">
          <PlusCircle className="w-3.5 h-3.5 text-primary" />
          <span>{c.knowledgeCreateTitle}</span>
        </h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="admin-kb-title"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {c.knowledgeTitleLabel}
            </label>
            <input
              id="admin-kb-title"
              type="text"
              required
              minLength={3}
              maxLength={255}
              value={title}
              onChange={(e) => handleTitleChange(e.target.value)}
              placeholder={c.knowledgeTitlePlaceholder}
              className="w-full min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
            />
          </div>

          <div>
            <label
              htmlFor="admin-kb-slug"
              className="text-xs text-ink-muted font-semibold block mb-1"
            >
              {c.knowledgeSlugLabel}
            </label>
            <input
              id="admin-kb-slug"
              type="text"
              required
              minLength={2}
              maxLength={120}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              placeholder={c.knowledgeSlugPlaceholder}
              className="w-full min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs font-mono text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
            />
          </div>
        </div>

        <RichArticleEditor
          id="admin-kb-body"
          label={c.knowledgeBodyLabel}
          value={body}
          onChange={setBody}
          rows={7}
          maxLength={12000}
          required
          placeholder={c.knowledgeBodyPlaceholder}
          hint="Hỗ trợ định dạng tiêu đề (##), in đậm, in nghiêng, danh sách, trích dẫn, cách đoạn và xem trước trực tiếp."
        />

        <div className="flex justify-end">
          <Button
            type="submit"
            variant="primary"
            disabled={creating}
            className="min-h-[44px] motion-reduce:transition-none"
          >
            {creating ? c.knowledgeCreatingBtn : c.knowledgeCreateBtn}
          </Button>
        </div>
      </form>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {(
          [
            { key: "all", label: c.knowledgeStatusAll },
            { key: "draft", label: c.knowledgeStatusDraft },
            { key: "published", label: c.knowledgeStatusPublished },
          ] as const
        ).map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setStatusFilter(tab.key)}
            className={`min-h-[44px] px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors motion-reduce:transition-none ${
              statusFilter === tab.key
                ? "bg-primary text-white border-primary"
                : "bg-surface-muted text-ink border-border hover:border-primary"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Articles List */}
      {loading ? (
        <LoadingSkeleton lines={3} />
      ) : articles.length === 0 ? (
        <EmptyState
          title={c.knowledgeEmptyTitle}
          description={c.knowledgeEmptyDesc}
        />
      ) : (
        <div className="space-y-3">
          {articles.map((item) => (
            <div
              key={item.id}
              className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl bg-surface-muted border border-border"
            >
              <div className="space-y-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-bold text-ink break-words">{item.title}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border shrink-0 ${
                      item.status === "published"
                        ? "border-primary text-primary bg-surface"
                        : "border-border text-ink-muted bg-canvas"
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
                <p className="text-[11px] font-mono text-ink-muted break-all">/{item.slug}</p>
                {item.body && (
                  <div className="pt-1 line-clamp-2 text-xs text-ink-muted">
                    <FormattedArticleBody content={item.body.slice(0, 220)} compact />
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                {item.status === "draft" ? (
                  <Button
                    type="button"
                    variant="primary"
                    disabled={publishingSlug === item.slug}
                    onClick={() => void handlePublish(item.slug)}
                    className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
                  >
                    <Send className="w-3.5 h-3.5" />
                    <span>
                      {publishingSlug === item.slug
                        ? c.knowledgePublishingBtn
                        : c.knowledgePublishBtn}
                    </span>
                  </Button>
                ) : (
                  <Link
                    href={`/knowledge/${encodeURIComponent(item.slug)}`}
                    className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-surface text-primary border border-primary hover:bg-primary hover:text-white transition-colors motion-reduce:transition-none"
                  >
                    <span>{c.knowledgeViewPublicBtn}</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Link>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
