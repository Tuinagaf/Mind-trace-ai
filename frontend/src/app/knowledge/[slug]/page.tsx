"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Clock,
  ExternalLink,
  LayoutDashboard,
  LogIn,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/apiClient";
import { formatDateOnlyVi } from "@/lib/utils";
import {
  estimateReadingMinutes,
  getKnowledgeArticleBySlug,
  type KnowledgeArticle,
} from "@/lib/knowledgeApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

function formatDate(iso: string | null): string {
  return iso ? formatDateOnlyVi(iso) : "";
}

export default function KnowledgeDetailPage() {
  const params = useParams<{ slug?: string }>();
  const slug = typeof params?.slug === "string" ? decodeURIComponent(params.slug) : "";
  const { isAuthenticated } = useAuth();
  const k = COPY_VI.knowledge;

  const [article, setArticle] = useState<KnowledgeArticle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const found = await getKnowledgeArticleBySlug(slug);
        if (active) setArticle(found);
      } catch (err) {
        if (active) {
          setError(err instanceof ApiError ? err.message : k.loadError);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug, k.loadError]);

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md transition-colors duration-200 motion-reduce:transition-none">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 py-3 flex items-center justify-between gap-2 sm:gap-4">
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

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 md:py-12 space-y-6">
        <Link
          href="/knowledge"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-primary hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{k.backToList}</span>
        </Link>

        {error && <Alert variant="warning">{error}</Alert>}

        {loading ? (
          <Card className="p-6 md:p-8">
            <LoadingSkeleton lines={8} />
          </Card>
        ) : !article ? (
          <Card className="p-8 text-center space-y-3">
            <BookOpen className="w-8 h-8 text-ink-muted mx-auto" />
            <h1 className="text-lg font-bold text-ink">{k.notFoundTitle}</h1>
            <p className="text-xs text-ink-muted">{k.notFoundDesc}</p>
            <div className="pt-2">
              <Link
                href="/knowledge"
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-surface-muted text-primary border border-primary hover:bg-primary hover:text-white transition-colors motion-reduce:transition-none"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>{k.backToList}</span>
              </Link>
            </div>
          </Card>
        ) : (
          <article className="astra-card overflow-hidden">
            {article.cover_image_url && (
              <div className="relative h-56 sm:h-64 w-full bg-surface-muted overflow-hidden">
                <img
                  src={article.cover_image_url}
                  alt={article.title}
                  className="w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
              </div>
            )}
            <div className="p-6 md:p-10 space-y-6">
              <header className="space-y-3 pb-5 border-b border-border">
                <div className="flex flex-wrap items-center gap-2.5 text-xs text-ink-muted">
                  {article.origin === "vietnam" && (
                    <span className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary font-bold">
                      Việt Nam
                    </span>
                  )}
                  {article.origin === "international" && (
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-muted text-ink font-bold border border-border">
                      Quốc tế
                    </span>
                  )}
                  {article.category && (
                    <span className="px-2.5 py-0.5 rounded-full bg-surface-muted text-ink-muted font-medium">
                      {article.category}
                    </span>
                  )}
                  {article.published_at && (
                    <span className="inline-flex items-center gap-1.5">
                      <Calendar className="w-3.5 h-3.5 text-primary" />
                      <span>
                        {k.publishedAtLabel} {formatDate(article.published_at)}
                      </span>
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-primary" />
                    <span>
                      {article.reading_minutes || estimateReadingMinutes(article.body)} {k.readingTimeSuffix}
                    </span>
                  </span>
                </div>

                <h1 className="text-2xl sm:text-3xl font-extrabold text-ink leading-tight">
                  {article.title}
                </h1>

                {(article.source_name || article.source_url) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <span className="font-semibold text-primary">
                      Nguồn tham khảo: {article.source_name || "Mind Trace AI"}
                    </span>
                    {article.source_url && (
                      <a
                        href={article.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <span>Xem nguồn gốc</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                )}
              </header>

              <FormattedArticleBody content={article.body} />
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
