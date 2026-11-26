"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { EmptyState } from "@/components/ui/EmptyState";
import { Alert } from "@/components/ui/Alert";
import { COPY_VI } from "../../../../shared/copy/vi";

interface KnowledgeArticleItem {
  id: string;
  slug: string;
  title: string;
  summary: string;
  updated_at: string | null;
}

export default function KnowledgeListPage() {
  const [articles, setArticles] = useState<KnowledgeArticleItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch("/api/v1/knowledge")
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        if (json?.success && Array.isArray(json.data)) {
          setArticles(json.data);
        } else {
          setError(COPY_VI.knowledge.loadError);
        }
      })
      .catch(() => {
        if (active) setError(COPY_VI.knowledge.loadError);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <main className="mx-auto max-w-4xl space-y-6 px-4 py-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold text-[var(--text-primary)]">
          {COPY_VI.knowledge.pageTitle}
        </h1>
        <p className="text-sm text-[var(--text-muted)]">
          {COPY_VI.knowledge.pageSubtitle}
        </p>
      </header>

      {loading && (
        <div className="h-24 animate-pulse rounded-[20px] bg-[var(--surface-muted)]" />
      )}

      {!loading && error && <Alert variant="warning">{error}</Alert>}

      {!loading && !error && articles.length === 0 && (
        <EmptyState
          title={COPY_VI.knowledge.emptyTitle}
          description={COPY_VI.knowledge.emptyDescription}
        />
      )}

      {!loading && !error && articles.length > 0 && (
        <div className="grid gap-4">
          {articles.map((item) => (
            <Card key={item.id} className="space-y-2 border-[var(--border-strong)]">
              <h2 className="text-lg font-semibold text-[var(--text-primary)]">
                {item.title}
              </h2>
              <p className="text-sm text-[var(--text-muted)]">{item.summary}</p>
              <div>
                <Link
                  href={`/knowledge/${item.slug}`}
                  className="inline-block rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-sm font-semibold text-[var(--text-primary)]"
                >
                  {COPY_VI.knowledge.readMore}
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </main>
  );
}
