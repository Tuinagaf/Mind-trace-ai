import { ApiError, type ApiMeta } from "@/lib/apiClient";
import { JournalEntry } from "@/types";

export function mapJournalEntry(d: any): JournalEntry {
  return {
    id: d.id,
    title: d.title,
    content: d.content,
    moodScore: d.mood_score,
    moodTag: d.mood_tag,
    tags: d.tags || [],
    isPrivate: d.is_private,
    createdAt: d.created_at,
    updatedAt: d.updated_at,
  };
}

export type FetchJournalPageFn = (
  cursor: string | null
) => Promise<{ data: any[]; meta?: ApiMeta }>;

export async function loadMoreJournalsWithCursorFallback(
  cursor: string,
  fetchPage: FetchJournalPageFn
): Promise<{ refreshed: boolean; entries: JournalEntry[]; nextCursor: string | null }> {
  try {
    const { data, meta } = await fetchPage(cursor);
    return {
      refreshed: false,
      entries: Array.isArray(data) ? data.map(mapJournalEntry) : [],
      nextCursor: meta?.next_cursor ?? null,
    };
  } catch (err) {
    if (err instanceof ApiError && (err.status === 400 || err.code === "BAD_REQUEST")) {
      const { data: freshData, meta: freshMeta } = await fetchPage(null);
      return {
        refreshed: true,
        entries: Array.isArray(freshData) ? freshData.map(mapJournalEntry) : [],
        nextCursor: freshMeta?.next_cursor ?? null,
      };
    }
    throw err;
  }
}
