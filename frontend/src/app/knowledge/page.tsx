"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  Calendar,
  Clock,
  LayoutDashboard,
  LogIn,
  RefreshCw,
  Search,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatDateOnlyVi } from "@/lib/utils";
import {
  estimateReadingMinutes,
  listKnowledgeArticles,
  type KnowledgeArticle,
} from "@/lib/knowledgeApi";
import { COPY_VI } from "../../../../shared/copy/vi";

function formatDate(iso: string | null): string {
  return iso ? formatDateOnlyVi(iso) : "";
}

function buildExcerpt(body: string, maxLen = 170): string {
  const clean = body.replace(/\s+/g, " ").trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trimEnd()}…`;
}

export default function KnowledgePage() {
  const { isAuthenticated } = useAuth();
  const k = COPY_VI.knowledge;

  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [originFilter, setOriginFilter] = useState<"all" | "vietnam" | "international">("all");

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listKnowledgeArticles({ limit: 100, offset: 0 });
      setArticles(items);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : k.loadError);
    } finally {
      setLoading(false);
    }
  }, [k.loadError]);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles.filter((item) => {
      if (originFilter !== "all" && item.origin !== originFilter) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.body.toLowerCase().includes(q) ||
        (item.source_name || "").toLowerCase().includes(q) ||
        (item.category || "").toLowerCase().includes(q)
      );
    });
  }, [articles, query, originFilter]);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md transition-colors duration-200 motion-reduce:transition-none">
        <div className="max-w-6xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-2 sm:gap-4">
          <Link href="/" className="flex items-center gap-2 sm:gap-3 min-w-0">
            <BrandLogo size="sm" className="shrink-0" />
            <span className="font-bold text-xs sm:text-sm tracking-wide text-ink truncate">
              {COPY_VI.nav.brandName}
            </span>
          </Link>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ThemeSwitcher />
            <Link
              href={isAuthenticated ? "/dashboard" : "/login"}
              className="min-h-[40px] sm:min-h-[44px] inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-white hover:opacity-95 transition-opacity motion-reduce:transition-none whitespace-nowrap"
            >
              {isAuthenticated ? (
                <>
                  <LayoutDashboard className="w-4 h-4 shrink-0" />
                  <span className="hidden sm:inline">{k.dashboardCta}</span>
                  <span className="sm:hidden">Trang chính</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4 shrink-0" />
                  <span>{k.loginCta}</span>
                </>
              )}
            </Link>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 md:py-12 space-y-8">
        <div className="space-y-4">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-primary transition-colors motion-reduce:transition-none"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>{k.backHome}</span>
          </Link>

          <div className="space-y-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold bg-primary/10 text-primary border border-primary/25">
              <BookOpen className="w-3.5 h-3.5" />
              <span>{k.badge}</span>
            </span>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              {k.pageTitle}
            </h1>
            <p className="text-sm text-ink-muted max-w-2xl leading-relaxed">
              {k.pageSubtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { id: "all", label: `Tất cả (${articles.length})` },
                {
                  id: "vietnam",
                  label: `Việt Nam (${articles.filter((a) => a.origin === "vietnam").length})`,
                },
                {
                  id: "international",
                  label: `Quốc tế (${articles.filter((a) => a.origin === "international").length})`,
                },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOriginFilter(opt.id)}
                className={`min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  originFilter === opt.id
                    ? "bg-primary text-white border-primary"
                    : "bg-surface text-ink-muted border-border hover:text-ink"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="relative max-w-xl">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={k.searchPlaceholder}
              aria-label={k.searchPlaceholder}
              className="w-full min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl pl-10 pr-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
            />
          </div>
        </div>

        {error && (
          <Alert variant="warning" className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs">{error}</span>
            <button
              type="button"
              onClick={() => void loadArticles()}
              className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-semibold bg-surface border border-[var(--border-strong)] text-ink hover:border-primary transition-colors motion-reduce:transition-none"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{k.retryButton}</span>
            </button>
          </Alert>
        )}

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <Card className="p-6">
              <LoadingSkeleton lines={4} />
            </Card>
            <Card className="p-6">
              <LoadingSkeleton lines={4} />
            </Card>
          </div>
        ) : filtered.length === 0 ? (
          <Card className="p-8 text-center space-y-2">
            <BookOpen className="w-8 h-8 text-ink-muted mx-auto" />
            <h2 className="text-base font-bold text-ink">{k.emptyTitle}</h2>
            <p className="text-xs text-ink-muted max-w-md mx-auto">{k.emptyDesc}</p>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            {filtered.map((article) => {
              const minutes = estimateReadingMinutes(article.body);
              const published = formatDate(article.published_at);
              return (
                <Card
                  key={article.id}
                  className="overflow-hidden flex flex-col justify-between hover:border-primary/50 hover:shadow-md transition-all motion-reduce:transition-none group"
                >
                  <div>
                    {article.cover_image_url && (
                      <Link href={`/knowledge/${encodeURIComponent(article.slug)}`} className="block relative h-44 w-full bg-surface-muted overflow-hidden">
                        <img
                          src={article.cover_image_url}
                          alt={article.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                        />
                        <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                      </Link>
                    )}
                    <div className="p-6 space-y-3">
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-ink-muted">
                        {article.origin === "vietnam" && (
                          <span className="px-2 py-0.5 rounded-full bg-primary/10 text-primary font-semibold">
                            Việt Nam
                          </span>
                        )}
                        {article.origin === "international" && (
                          <span className="px-2 py-0.5 rounded-full bg-surface-muted text-ink font-semibold border border-border">
                            Quốc tế
                          </span>
                        )}
                        {article.category && (
                          <span className="px-2 py-0.5 rounded-full bg-surface-muted text-ink-muted">
                            {article.category}
                          </span>
                        )}
                        {published && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5 text-primary" />
                            <span>{published}</span>
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <Clock className="w-3.5 h-3.5 text-primary" />
                          <span>
                            {article.reading_minutes || minutes} {k.readingTimeSuffix}
                          </span>
                        </span>
                      </div>

                      <h2 className="text-base font-bold text-ink leading-snug">
                        <Link
                          href={`/knowledge/${encodeURIComponent(article.slug)}`}
                          className="hover:text-primary transition-colors motion-reduce:transition-none"
                        >
                          {article.title}
                        </Link>
                      </h2>

                      <p className="text-xs text-ink-muted leading-relaxed line-clamp-3">
                        {article.summary || buildExcerpt(article.body)}
                      </p>
                    </div>
                  </div>

                  <div className="px-6 py-3.5 border-t border-border flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-ink-muted truncate">
                      {article.source_name || "Mind Trace AI"}
                    </span>
                    <Link
                      href={`/knowledge/${encodeURIComponent(article.slug)}`}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline shrink-0"
                    >
                      <span>{k.readMore}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </Card>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}
