"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ArrowRight,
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
        cls: "bg-primary text-[var(--primary-foreground)] border-primary/40",
      };
    }
    if (origin === "international") {
      return {
        label: "Quốc tế",
        Icon: Globe2,
        cls: "bg-surface/95 text-ink border-border",
      };
    }
    return {
      label: "Mind Trace",
      Icon: ShieldCheck,
      cls: "bg-surface/95 text-primary border-border",
    };
  };

  return (
    <div className="space-y-5 tab-panel-enter">
      {/* Editorial Intro Banner */}
      <Card className="p-5 sm:p-6 bg-[var(--sage-soft)]/45 border-primary/25">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface border border-primary/25 text-primary text-[11px] font-bold">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Kho tri thức chuyên sâu • Đồng bộ trực tiếp với AI RAG</span>
            </div>
            <h2 className="text-lg sm:text-xl font-extrabold text-ink">
              Thư viện Tài liệu &amp; Kiến thức Sức khỏe Tinh thần
            </h2>
            <p className="text-xs sm:text-sm text-ink-muted max-w-2xl leading-relaxed">
              50 chuyên đề bài bản từ cơ sở y tế &amp; tổ chức uy tín Việt Nam (Vinmec, Tâm Anh, UNICEF VN,
              WHO VN, Hello Bacsi…) và Quốc tế (WHO, Stanford, Harvard, NIMH, Cleveland Clinic, Gottman) —
              100% nguồn tham khảo đã kiểm chứng hoạt động, hoàn toàn phi chẩn đoán.
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Link
              href="/knowledge"
              className="min-h-[40px] px-4 py-2 rounded-full bg-surface border border-border hover:border-primary/40 text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors"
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

          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-ink-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm theo chủ đề, nguồn (WHO, Stanford, Vinmec, giấc ngủ, burnout...)"
              className="w-full bg-[var(--surface-secondary)] border border-border rounded-full pl-10 pr-4 py-2 text-xs text-ink placeholder:text-ink-muted/75 focus:outline-none focus:border-primary focus:bg-[var(--card)] transition-colors"
            />
          </div>
        </div>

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

      {/* Editorial Cards Grid with Cover Images */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {[1, 2, 3, 4].map((n) => (
            <Card key={n} className="overflow-hidden animate-pulse">
              <div className="h-44 w-full bg-surface-muted" />
              <div className="p-5 space-y-3">
                <div className="h-5 w-11/12 rounded-lg bg-surface-muted" />
                <div className="h-14 w-full rounded-xl bg-surface-muted" />
              </div>
            </Card>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <EmptyState
          title="Không tìm thấy tài liệu phù hợp"
          description="Thử xóa bộ lọc hoặc nhập từ khóa khác như giấc ngủ, thở, lo âu, burnout."
        />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {filtered.map((art) => {
            const badge = originBadge(art.origin);
            const BadgeIcon = badge.Icon;
            const mins = art.reading_minutes || estimateReadingMinutes(art.body);
            return (
              <Card
                key={art.id}
                className="overflow-hidden flex flex-col justify-between hover:border-primary/45 hover:shadow-md transition-all duration-200 cursor-pointer group"
                onClick={() => setActiveArticle(art)}
              >
                <div>
                  {/* Cover Image Header */}
                  <div className="relative h-44 w-full bg-surface-muted overflow-hidden">
                    {art.cover_image_url ? (
                      <img
                        src={art.cover_image_url}
                        alt={art.title}
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full bg-[var(--sage-soft)] flex items-center justify-center">
                        <BookOpen className="w-10 h-10 text-primary/60" />
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/55 via-black/15 to-transparent" />
                    <div className="absolute top-3 left-3 flex flex-wrap items-center gap-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-xs",
                          badge.cls
                        )}
                      >
                        <BadgeIcon className="w-3 h-3" />
                        <span>{badge.label}</span>
                      </span>
                      {art.category && (
                        <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/55 text-white backdrop-blur-sm">
                          {art.category}
                        </span>
                      )}
                    </div>
                    <div className="absolute bottom-2.5 right-3 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] font-medium backdrop-blur-sm">
                      <Clock className="w-3 h-3" />
                      <span>{mins} phút đọc</span>
                    </div>
                  </div>

                  {/* Card Body */}
                  <div className="p-5 space-y-2.5">
                    <h3 className="text-base font-bold text-ink group-hover:text-primary transition-colors leading-snug line-clamp-2">
                      {art.title}
                    </h3>
                    <p className="text-xs sm:text-[13px] text-ink-muted leading-relaxed line-clamp-3">
                      {art.summary || art.body}
                    </p>
                  </div>
                </div>

                <div className="px-5 py-3.5 border-t border-border/70 bg-[var(--surface-secondary)]/35 flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink-muted truncate">
                    {art.source_name || "Thư viện Mind Trace"}
                  </span>
                  <span className="font-bold text-primary inline-flex items-center gap-1 shrink-0">
                    <span>Đọc bài</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      {/* Magazine-Style Full Article Reader Modal (rendered via Portal above header/navbar) */}
      {activeArticle &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed inset-0 z-[120] bg-black/70 backdrop-blur-md flex items-center justify-center p-3 sm:p-6 overflow-y-auto"
            role="dialog"
            aria-modal="true"
            aria-label={activeArticle.title}
            onClick={(e) => {
              if (e.target === e.currentTarget) setActiveArticle(null);
            }}
          >
            <div className="w-full max-w-3xl max-h-[90vh] rounded-3xl bg-[var(--card)] border border-border shadow-2xl flex flex-col overflow-hidden">
              {/* Clean Cover Image Banner without crowding title text over bright photo areas */}
              <div className="relative h-48 sm:h-60 w-full bg-surface-muted shrink-0 overflow-hidden">
                {activeArticle.cover_image_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={activeArticle.cover_image_url}
                    alt={activeArticle.title}
                    className="w-full h-full object-cover object-center"
                  />
                ) : (
                  <div className="w-full h-full bg-[var(--sage-soft)] flex items-center justify-center">
                    <BookOpen className="w-12 h-12 text-primary/40" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-black/20" />

                <div className="absolute top-3.5 left-4 right-14 flex flex-wrap items-center gap-2">
                  {(() => {
                    const badge = originBadge(activeArticle.origin);
                    const BadgeIcon = badge.Icon;
                    return (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border shadow-sm backdrop-blur-md",
                          badge.cls
                        )}
                      >
                        <BadgeIcon className="w-3 h-3" />
                        <span>{badge.label}</span>
                      </span>
                    );
                  })()}
                  {activeArticle.category && (
                    <span className="px-2.5 py-1 rounded-full text-[11px] font-semibold bg-black/55 text-white backdrop-blur-md">
                      {activeArticle.category}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/55 text-white text-[11px] font-semibold backdrop-blur-md">
                    <Clock className="w-3 h-3" />
                    <span>
                      {activeArticle.reading_minutes || estimateReadingMinutes(activeArticle.body)} phút đọc
                    </span>
                  </span>
                </div>

                <button
                  type="button"
                  onClick={() => setActiveArticle(null)}
                  aria-label="Đóng bài viết"
                  className="absolute top-3.5 right-3.5 min-h-[38px] min-w-[38px] rounded-full bg-black/60 hover:bg-black/80 text-white backdrop-blur-md flex items-center justify-center transition-colors shadow-sm"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Scrollable Article Content */}
              <div className="flex-1 overflow-y-auto p-5 sm:p-8 space-y-5">
                <h2 className="text-xl sm:text-2xl font-extrabold text-ink leading-snug tracking-tight">
                  {activeArticle.title}
                </h2>

                {/* Source & Lead Summary */}
                <div className="p-4 rounded-2xl bg-[var(--sage-soft)]/45 border border-primary/20 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="font-bold text-primary">
                      Nguồn tham khảo: {activeArticle.source_name || "Thư viện Kiến thức Mind Trace"}
                    </span>
                    {activeArticle.source_url && (
                      <a
                        href={activeArticle.source_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-semibold text-primary hover:underline"
                      >
                        <span>Mở bài nguồn gốc</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    )}
                  </div>
                  {activeArticle.summary && (
                    <p className="text-xs sm:text-sm text-ink/90 leading-relaxed font-medium">
                      {activeArticle.summary}
                    </p>
                  )}
                </div>

                <FormattedArticleBody content={activeArticle.body} />

                <div className="p-4 rounded-2xl bg-[var(--surface-secondary)] border border-border text-xs text-ink-muted leading-relaxed">
                  <strong className="text-ink">Lưu ý tham khảo:</strong> Tài liệu nhằm cung cấp kiến thức chăm sóc
                  sức khỏe tinh thần dựa trên nguồn uy tín và không thay thế chẩn đoán hay điều trị y khoa chuyên sâu.
                </div>
              </div>

              {/* Footer Actions */}
              <div className="p-4 sm:px-6 border-t border-border bg-[var(--surface-secondary)]/50 flex flex-wrap items-center justify-between gap-3 shrink-0">
                <Link
                  href={`/knowledge/${encodeURIComponent(activeArticle.slug)}`}
                  onClick={() => setActiveArticle(null)}
                  className="text-xs font-semibold text-ink-muted hover:text-primary inline-flex items-center gap-1"
                >
                  <span>Mở trang đọc toàn màn hình</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>

                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Link
                    href="/companion"
                    onClick={() => setActiveArticle(null)}
                    className="px-4 py-2 rounded-full bg-[var(--sage-soft)] text-primary text-xs font-bold hover:opacity-90"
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
          </div>,
          document.body
        )}
    </div>
  );
}
