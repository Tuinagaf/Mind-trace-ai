"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BookOpen,
  Clock,
  ExternalLink,
  Globe2,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Alert } from "@/components/ui/Alert";
import { EmptyState } from "@/components/ui/EmptyState";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { ApiError } from "@/lib/apiClient";
import {
  estimateReadingMinutes,
  listKnowledgeArticles,
  type KnowledgeArticle,
  type KnowledgeOrigin,
} from "@/lib/knowledgeApi";
import { cn } from "@/lib/utils";

type OriginFilter = "all" | "vietnam" | "international";

export function KnowledgeLibraryTab() {
  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [originFilter, setOriginFilter] = useState<OriginFilter>("all");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [activeArticle, setActiveArticle] = useState<KnowledgeArticle | null>(null);

  const loadArticles = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await listKnowledgeArticles({ limit: 100, offset: 0 });
      setArticles(items);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể tải thư viện tài liệu kiến thức lúc này."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadArticles();
  }, [loadArticles]);

  const counts = useMemo(() => {
    let vn = 0;
    let intl = 0;
    for (const art of articles) {
      if (art.origin === "vietnam") vn += 1;
      else if (art.origin === "international") intl += 1;
    }
    return { total: articles.length, vn, intl };
  }, [articles]);

  const categories = useMemo(() => {
    const set = new Set<string>();
    for (const art of articles) {
      if (art.category) set.add(art.category);
    }
    return Array.from(set);
  }, [articles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return articles.filter((art) => {
      if (originFilter !== "all" && art.origin !== originFilter) return false;
      if (selectedCategory !== "all" && art.category !== selectedCategory) return false;
      if (!q) return true;
      const haystack = `${art.title} ${art.summary || ""} ${art.source_name || ""} ${art.category || ""} ${art.body}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [articles, originFilter, selectedCategory, query]);

  const originBadge = (origin?: KnowledgeOrigin) => {
    if (origin === "vietnam") {
      return {
        label: "Việt Nam",
        Icon: MapPin,
        cls: "bg-[var(--sage-soft)] text-primary border-primary/25",
      };
    }
    if (origin === "international") {
      return {
        label: "Quốc tế",
        Icon: Globe2,
        cls: "bg-[var(--surface-secondary)] text-ink border-border",
      };
    }
    return {
      label: "Mind Trace",
      Icon: ShieldCheck,
      cls: "bg-surface-muted text-primary border-border",
    };
  };

  return (
    <div className="space-y-5 tab-panel-enter">
      {/* Banner */}
      <Card className="p-5 sm:p-6 bg-[var(--sage-soft)]/45 border-primary/25">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface border border-primary/25 text-primary text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Kho tri thức chuẩn hóa • Đồng bộ trực tiếp với AI RAG</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-ink">
              Thư viện Tài liệu &amp; Kiến thức Sức khỏe Tinh thần
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted max-w-2xl leading-relaxed">
              Tuyển chọn các bài báo, hướng dẫn tự chăm sóc uy tín từ cơ sở y tế Việt Nam (Bạch Mai, Bộ Y tế,
              Vinmec, UNICEF VN…) và tổ chức Quốc tế (WHO, Stanford, Harvard, APA, NHS) — biên soạn tiếng Việt
              dễ hiểu, hoàn toàn phi chẩn đoán.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/knowledge"
              className="min-h-[40px] px-3.5 py-2 rounded-full bg-surface border border-border hover:border-primary/40 text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors"
            >
              <BookOpen className="w-3.5 h-3.5 text-primary" />
              <span>Xem trang Thư viện đầy đủ</span>
            </Link>
          </div>
        </div>
      </Card>

      {/* Filter & Search Bar */}
      <Card className="p-4 space-y-3.5">
        <div className="flex flex-col md:flex-row md:items-center gap-3">
          {/* Origin Pills */}
          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {(
              [
                { id: "all", label: `Tất cả (${counts.total})` },
                { id: "vietnam", label: `Việt Nam (${counts.vn})` },
                { id: "international", label: `Quốc tế (${counts.intl})` },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setOriginFilter(opt.id)}
                className={cn(
                  "min-h-[38px] px-3.5 py-1.5 rounded-full text-xs font-semibold transition-all duration-150",
                  originFilter === opt.id
                    ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                    : "bg-[var(--surface-secondary)] text-ink-muted hover:text-ink border border-border"
                )}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* Search */}
          <div className="relative flex-1">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo chủ đề, nguồn (WHO, Bạch Mai, giấc ngủ, lo âu, burnout...)"
              className="w-full bg-[var(--surface-secondary)] border border-border rounded-full pl-10 pr-4 py-2 text-xs text-ink placeholder:text-ink-muted/75 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors"
            />
          </div>
        </div>

        {/* Category Chips */}
        {categories.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto pt-2 border-t border-border/70 pb-0.5">
            <button
              type="button"
              onClick={() => setSelectedCategory("all")}
              className={cn(
                "px-3 py-1 rounded-full text-xs font-semibold whitespace-nowrap transition-colors",
                selectedCategory === "all"
                  ? "bg-[var(--sage-soft)] text-primary border border-primary/30"
                  : "bg-[var(--surface-secondary)] text-ink-muted hover:text-ink"
              )}
            >
              Tất cả chủ đề
            </button>
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCategory(selectedCategory === cat ? "all" : cat)}
                className={cn(
                  "px-3 py-1 rounded-full text-xs font-medium whitespace-nowrap transition-colors",
                  selectedCategory === cat
                    ? "bg-[var(--sage-soft)] text-primary border border-primary/30 font-semibold"
                    : "bg-[var(--surface-secondary)] text-ink-muted hover:text-ink"
                )}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </Card>

      {error && <Alert variant="warning">{error}</Alert>}

      {/* Articles Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[1, 2, 3, 4, 5, 6].map((n) => (
            <Card key={n} className="p-5 animate-pulse space-y-3">
              <div className="h-4 w-36 rounded-full bg-surface-muted" />
              <div className="h-5 w-11/12 rounded-lg bg-surface-muted" />
              <div className="h-14 w-full rounded-xl bg-surface-muted" />
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Không tìm thấy tài liệu phù hợp"
          description="Thử xóa bộ lọc hoặc nhập từ khóa khác như giấc ngủ, thở, lo âu, burnout."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((art) => {
            const badge = originBadge(art.origin);
            const BadgeIcon = badge.Icon;
            const mins = art.reading_minutes || estimateReadingMinutes(art.body);
            return (
              <Card
                key={art.id}
                className="p-5 flex flex-col justify-between gap-3.5 hover:border-primary/45 transition-all duration-200 cursor-pointer group"
                onClick={() => setActiveArticle(art)}
              >
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border",
                          badge.cls
                        )}
                      >
                        <BadgeIcon className="w-3 h-3" />
                        <span>{badge.label}</span>
                      </span>
                      {art.category && (
                        <span className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-[var(--surface-secondary)] text-ink-muted">
                          {art.category}
                        </span>
                      )}
                    </div>
                    <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                      <Clock className="w-3 h-3" />
                      <span>{mins} phút đọc</span>
                    </span>
                  </div>

                  <h3 className="text-base font-bold text-ink group-hover:text-primary transition-colors leading-snug">
                    {art.title}
                  </h3>

                  <p className="text-xs sm:text-[13px] text-ink-muted leading-relaxed line-clamp-3">
                    {art.summary || art.body}
                  </p>
                </div>

                <div className="pt-3 border-t border-border/70 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink-muted truncate">
                    {art.source_name || "Thư viện Mind Trace"}
                  </span>
                  <span className="font-bold text-primary shrink-0">Đọc chi tiết →</span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Full Article Reader Modal */}
      {activeArticle && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={activeArticle.title}
          onClick={(e) => {
            if (e.target === e.currentTarget) setActiveArticle(null);
          }}
        >
          <div className="w-full max-w-2xl max-h-[88vh] rounded-3xl bg-[var(--card)] border border-border shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-200">
            <div className="p-5 sm:p-6 border-b border-border flex items-start justify-between gap-4">
              <div className="space-y-2 min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {(() => {
                    const badge = originBadge(activeArticle.origin);
                    const BadgeIcon = badge.Icon;
                    return (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-bold border",
                          badge.cls
                        )}
                      >
                        <BadgeIcon className="w-3 h-3" />
                        <span>{badge.label}</span>
                      </span>
                    );
                  })()}
                  {activeArticle.category && (
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[var(--surface-secondary)] text-ink-muted">
                      {activeArticle.category}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 text-[11px] text-ink-muted">
                    <Clock className="w-3 h-3" />
                    <span>
                      {activeArticle.reading_minutes || estimateReadingMinutes(activeArticle.body)} phút đọc
                    </span>
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-extrabold text-ink leading-snug">
                  {activeArticle.title}
                </h2>
                <p className="text-xs font-semibold text-primary">
                  Nguồn: {activeArticle.source_name || "Thư viện Kiến thức Mind Trace"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveArticle(null)}
                aria-label="Đóng bài viết"
                className="min-h-[38px] min-w-[38px] rounded-full hover:bg-surface-muted flex items-center justify-center text-ink-muted hover:text-ink shrink-0"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-5">
              <FormattedArticleBody content={activeArticle.body} />

              <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-border text-xs text-ink-muted leading-relaxed">
                <strong className="text-ink">Lưu ý tham khảo:</strong> Tài liệu nhằm cung cấp kiến thức chăm sóc
                sức khỏe tinh thần dựa trên nguồn uy tín và không thay thế chẩn đoán hay điều trị y khoa chuyên sâu.
              </div>
            </div>

            <div className="p-4 sm:px-6 border-t border-border bg-[var(--surface-secondary)]/50 flex flex-wrap items-center justify-between gap-3">
              {activeArticle.source_url ? (
                <a
                  href={activeArticle.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Trang nguồn tham khảo gốc</span>
                </a>
              ) : (
                <span className="text-xs text-ink-muted">Đã kiểm duyệt • Mind Trace AI</span>
              )}

              <div className="flex items-center gap-2">
                <Link
                  href="/companion"
                  onClick={() => setActiveArticle(null)}
                  className="px-3.5 py-2 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold hover:opacity-90"
                >
                  Hỏi thêm Trợ lý AI
                </Link>
                <button
                  type="button"
                  onClick={() => setActiveArticle(null)}
                  className="px-4 py-2 rounded-full bg-primary text-[var(--primary-foreground)] text-xs font-bold"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
