"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  BookOpen,
  Calendar,
  Clock,
  LayoutDashboard,
  LogIn,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { ThemeSwitcher } from "@/components/ui/ThemeSwitcher";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { LoadingSkeleton } from "@/components/ui/EmptyState";
import { useAuth } from "@/features/auth/AuthContext";
import { ApiError } from "@/lib/apiClient";
import {
  estimateReadingMinutes,
  getKnowledgeArticleBySlug,
  type KnowledgeArticle,
} from "@/lib/knowledgeApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

function formatDate(iso: string | null): string {
  if (!iso) return "";
  try {
    return new Date(iso).toLocaleDateString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  } catch {
    return iso;
  }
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

  const paragraphs = article
    ? article.body
        .split(/\n{2,}/)
        .map((p) => p.trim())
        .filter(Boolean)
    : [];

  return (
    <div className="min-h-screen bg-canvas text-ink flex flex-col">
      <header className="sticky top-0 z-40 border-b border-border bg-surface/95 backdrop-blur-md transition-colors duration-200 motion-reduce:transition-none">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex items-center justify-between gap-4">
          <Link href="/" className="flex items-center gap-3 shrink-0">
            <BrandLogo size="sm" />
            <span className="font-bold text-sm tracking-wide text-ink">
              {COPY_VI.nav.brandName}
            </span>
          </Link>

          <div className="flex items-center gap-2">
            <ThemeSwitcher />
            <Link
              href={isAuthenticated ? "/dashboard" : "/login"}
              className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold bg-primary text-white hover:opacity-95 transition-opacity motion-reduce:transition-none"
            >
              {isAuthenticated ? (
                <>
                  <LayoutDashboard className="w-4 h-4" />
                  <span>{k.dashboardCta}</span>
                </>
              ) : (
                <>
                  <LogIn className="w-4 h-4" />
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
          <article className="astra-card p-6 md:p-10 space-y-6">
            <header className="space-y-3 pb-5 border-b border-border">
              <div className="flex flex-wrap items-center gap-3 text-xs text-ink-muted">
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
                    {estimateReadingMinutes(article.body)} {k.readingTimeSuffix}
                  </span>
                </span>
              </div>

              <h1 className="text-2xl sm:text-3xl font-extrabold text-ink leading-tight">
                {article.title}
              </h1>
            </header>

            <div className="space-y-4 text-sm text-ink leading-relaxed">
              {paragraphs.map((paragraph, idx) => (
                <p key={idx} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </article>
        )}
      </main>
    </div>
  );
}
