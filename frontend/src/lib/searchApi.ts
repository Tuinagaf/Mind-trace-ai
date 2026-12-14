import { apiClient } from "@/lib/apiClient";

export type SearchItemType =
  | "features"
  | "experts"
  | "exercises"
  | "knowledge"
  | "community"
  | "journals";

export interface GlobalSearchItem {
  id: string;
  type: SearchItemType;
  title: string;
  subtitle: string;
  badge?: string | null;
  web_route: string;
  mobile_route?: string | null;
}

export interface GlobalSearchResponse {
  query: string;
  total: number;
  is_suggestions: boolean;
  groups: Record<SearchItemType, GlobalSearchItem[]>;
  items: GlobalSearchItem[];
}

export async function globalSearch(
  q: string,
  options?: { types?: SearchItemType[]; limit?: number }
): Promise<GlobalSearchResponse> {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (options?.types && options.types.length > 0) {
    params.set("types", options.types.join(","));
  }
  if (options?.limit) {
    params.set("limit", String(options.limit));
  }
  const qs = params.toString();
  return apiClient.get<GlobalSearchResponse>(`/search${qs ? `?${qs}` : ""}`);
}
