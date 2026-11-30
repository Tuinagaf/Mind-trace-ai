"use client";

import { useCallback, useRef, useState } from "react";

export interface UsePaginatedListOptions<T> {
  limit?: number;
  fetchPage: (limit: number, offset: number) => Promise<T[]>;
  getKey: (item: T) => string;
  mapError?: (err: unknown) => string;
}

export interface UsePaginatedListResult<T> {
  items: T[];
  setItems: React.Dispatch<React.SetStateAction<T[]>>;
  isLoading: boolean;
  isLoadingMore: boolean;
  hasMore: boolean;
  error: string | null;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  loadInitial: () => Promise<void>;
  loadMore: () => Promise<void>;
}

export function usePaginatedList<T>({
  limit = 20,
  fetchPage,
  getKey,
  mapError,
}: UsePaginatedListOptions<T>): UsePaginatedListResult<T> {
  const [items, setItems] = useState<T[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const offsetRef = useRef(0);

  const loadInitial = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const page = await fetchPage(limit, 0);
      const safe = Array.isArray(page) ? page : [];
      setItems(safe);
      offsetRef.current = safe.length;
      setHasMore(safe.length >= limit);
    } catch (err) {
      setItems([]);
      offsetRef.current = 0;
      setHasMore(false);
      if (mapError) {
        setError(mapError(err));
      }
    } finally {
      setIsLoading(false);
    }
  }, [fetchPage, limit, mapError]);

  const loadMore = useCallback(async () => {
    if (isLoadingMore || !hasMore) return;
    setIsLoadingMore(true);
    setError(null);
    try {
      const nextOffset = offsetRef.current;
      const page = await fetchPage(limit, nextOffset);
      const safe = Array.isArray(page) ? page : [];
      setItems((prev) => {
        const seen = new Set(prev.map(getKey));
        const fresh = safe.filter((item) => !seen.has(getKey(item)));
        return [...prev, ...fresh];
      });
      offsetRef.current = nextOffset + safe.length;
      setHasMore(safe.length >= limit);
    } catch (err) {
      if (mapError) {
        setError(mapError(err));
      }
    } finally {
      setIsLoadingMore(false);
    }
  }, [fetchPage, getKey, hasMore, isLoadingMore, limit, mapError]);

  return {
    items,
    setItems,
    isLoading,
    isLoadingMore,
    hasMore,
    error,
    setError,
    loadInitial,
    loadMore,
  };
}
