"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { COPY_VI } from "../../../../../shared/copy/vi";

interface KnowledgeArticleDetail {
  id: string;
  slug: string;
  title: string;
  summary: string;
  body: string;
  updated_at: string | null;
}

export default function KnowledgeDetailPage({
  params,
}: {
  params: { slug: string };
}) {
  const [article, setArticle] = useState<KnowledgeArticleDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/v1/knowledge/${encodeURIComponent(params.slug)}`)
      .then((res) => {
        if (!res.ok) {
          throw new Error("NOT_FOUND");
        }
        return res.json();
      })
      .then((json) => {
        if (!active) return;
        if (json?.success && json.data) {
          setArticle(json.data);
        } else {
          setNotFound(true);
        }
      })
      .catch(() => {
        if (active) setNotFound(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [params.slug]);

  return (
    <main className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <div>
        <Link
          href="/knowledge"
          className="inline-block rounded-xl border border-[var(--border-strong)] px-3 py-1.5 text-sm font-semibold text-[var(--text-primary)]"
        >
          {COPY_VI.knowledge.backToList}
        </Link>
      </div>

      {loading && (
        <div className="h-32 animate-pulse rounded-[20px] bg-[var(--surface-muted)]" />
      )}

      {!loading && notFound && (
        <Alert variant="warning">{COPY_VI.knowledge.notFound}</Alert>
      )}

      {!loading && article && (
        <Card className="space-y-4 border-[var(--border-strong)]">
          <h1 className="text-2xl font-bold text-[var(--text-primary)]">
            {article.title}
          </h1>
          <p className="text-sm text-[var(--text-muted)]">{article.summary}</p>
          <div className="whitespace-pre-line text-base leading-relaxed text-[var(--text-primary)]">
            {article.body}
          </div>
        </Card>
      )}
    </main>
  );
}
