import { apiClient } from "./apiClient";

export interface KnowledgeArticle {
  id: string;
  slug: string;
  title: string;
  body: string;
  published_at: string | null;
}

export async function listKnowledgeArticles(params?: {
  limit?: number;
  offset?: number;
}): Promise<KnowledgeArticle[]> {
  const qs = new URLSearchParams();
  if (params?.limit !== undefined) qs.set("limit", String(params.limit));
  if (params?.offset !== undefined) qs.set("offset", String(params.offset));
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const data = await apiClient.get<KnowledgeArticle[]>(`/knowledge${suffix}`);
  return Array.isArray(data) ? data : [];
}

export async function getKnowledgeArticleBySlug(
  slug: string
): Promise<KnowledgeArticle | null> {
  const normalized = slug.trim();
  if (!normalized) return null;
  const articles = await listKnowledgeArticles({ limit: 100 });
  return articles.find((item) => item.slug === normalized) ?? null;
}

export function estimateReadingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}
