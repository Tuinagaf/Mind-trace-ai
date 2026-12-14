import { apiClient } from "./apiClient";

export type KnowledgeOrigin = "vietnam" | "international" | "platform";

export interface KnowledgeArticle {
  id: string;
  slug: string;
  title: string;
  body: string;
  published_at: string | null;
  origin?: KnowledgeOrigin;
  source_name?: string;
  source_url?: string | null;
  cover_image_url?: string | null;
  category?: string;
  reading_minutes?: number;
  summary?: string;
}

export async function listKnowledgeArticles(params?: {
  limit?: number;
  offset?: number;
  origin?: KnowledgeOrigin;
  category?: string;
  q?: string;
}): Promise<KnowledgeArticle[]> {
  const qs = new URLSearchParams();
  if (params?.limit !== undefined) qs.set("limit", String(params.limit));
  if (params?.offset !== undefined) qs.set("offset", String(params.offset));
  if (params?.origin) qs.set("origin", params.origin);
  if (params?.category) qs.set("category", params.category);
  if (params?.q) qs.set("q", params.q);
  const suffix = qs.toString() ? `?${qs.toString()}` : "";
  const data = await apiClient.get<KnowledgeArticle[]>(`/knowledge${suffix}`);
  return Array.isArray(data) ? data : [];
}

export async function getKnowledgeArticleBySlug(
  slug: string
): Promise<KnowledgeArticle | null> {
  const normalized = slug.trim();
  if (!normalized) return null;
  try {
    const direct = await apiClient.get<KnowledgeArticle>(
      `/knowledge/${encodeURIComponent(normalized)}`
    );
    if (direct && direct.id) return direct;
  } catch {
    // Fallback to list lookup
  }
  const articles = await listKnowledgeArticles({ limit: 100 });
  return articles.find((item) => item.slug === normalized || item.id === normalized) ?? null;
}

export function estimateReadingMinutes(body: string): number {
  const words = body.trim().split(/\s+/).filter(Boolean).length;
  return Math.max(1, Math.ceil(words / 180));
}
