"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  ArrowUpRight,
  BookOpen,
  Compass,
  FileText,
  HeartHandshake,
  Loader2,
  NotebookPen,
  Search,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import {
  globalSearch,
  type GlobalSearchItem,
  type GlobalSearchResponse,
  type SearchItemType,
} from "@/lib/searchApi";

const GROUP_META: Record<
  SearchItemType,
  { label: string; icon: React.ComponentType<{ className?: string }> }
> = {
  features: { label: "Tính năng & Công cụ", icon: Compass },
  experts: { label: "Chuyên gia Tâm lý", icon: HeartHandshake },
  exercises: { label: "Bài tập Lộ trình", icon: Sparkles },
  knowledge: { label: "Thư viện Kiến thức", icon: BookOpen },
  community: { label: "Cộng đồng Chia sẻ", icon: Users },
  journals: { label: "Nhật ký Riêng tư", icon: NotebookPen },
};

const FILTER_TABS: Array<{ key: "all" | SearchItemType; label: string }> = [
  { key: "all", label: "Tất cả" },
  { key: "experts", label: "Chuyên gia" },
  { key: "exercises", label: "Bài tập" },
  { key: "knowledge", label: "Kiến thức" },
  { key: "community", label: "Cộng đồng" },
  { key: "journals", label: "Nhật ký" },
  { key: "features", label: "Tính năng" },
];

const GROUP_ORDER: SearchItemType[] = [
  "experts",
  "exercises",
  "knowledge",
  "community",
  "journals",
  "features",
];

export function GlobalSearchBar() {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | SearchItemType>("all");
  const [data, setData] = useState<GlobalSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const modalInputRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

  useEffect(() => {
    setMounted(true);
  }, []);

  const openSpotlight = useCallback(() => {
    setActiveFilter("all");
    setOpen(true);
    setTimeout(() => {
      modalInputRef.current?.focus();
    }, 25);
  }, []);

  const runSearch = useCallback(
    async (qText: string, filterKey: "all" | SearchItemType) => {
      const seq = ++reqSeqRef.current;
      setLoading(true);
      try {
        const res = await globalSearch(qText, {
          types: filterKey === "all" ? undefined : [filterKey],
          limit: filterKey === "all" ? 4 : 10,
        });
        if (seq === reqSeqRef.current) {
          setData(res);
          setSelectedIndex(0);
        }
      } catch {
        if (seq === reqSeqRef.current) {
          setData(null);
        }
      } finally {
        if (seq === reqSeqRef.current) {
          setLoading(false);
        }
      }
    },
    []
  );

  // Debounced live search when Liquid Glass spotlight is open
  useEffect(() => {
    if (!open) return;
    const delay = query.trim() ? 200 : 0;
    const timer = setTimeout(() => {
      void runSearch(query, activeFilter);
    }, delay);
    return () => clearTimeout(timer);
  }, [open, query, activeFilter, runSearch]);

  // Global Cmd+K / Ctrl+K shortcut & Esc to close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => {
          const next = !prev;
          if (next) {
            setTimeout(() => modalInputRef.current?.focus(), 25);
          }
          return next;
        });
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleGroups = useMemo(() => {
    if (!data) return [];
    return GROUP_ORDER.map((typeKey) => ({
      type: typeKey,
      items: data.groups?.[typeKey] || [],
    })).filter((g) => g.items.length > 0);
  }, [data]);

  const flatSelectable = useMemo(
    () => visibleGroups.flatMap((g) => g.items),
    [visibleGroups]
  );

  const handleSelectItem = useCallback(
    (item: GlobalSearchItem) => {
      setOpen(false);
      setQuery("");
      if (item.web_route) {
        router.push(item.web_route);
      }
    },
    [router]
  );

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (flatSelectable.length > 0) {
        setSelectedIndex((prev) => (prev + 1) % flatSelectable.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (flatSelectable.length > 0) {
        setSelectedIndex((prev) => (prev - 1 + flatSelectable.length) % flatSelectable.length);
      }
    } else if (e.key === "Enter" && flatSelectable[selectedIndex]) {
      e.preventDefault();
      handleSelectItem(flatSelectable[selectedIndex]);
    }
  };

  const spotlightOverlay = open ? (
    <div
      className="fixed inset-0 z-[80] flex items-start justify-center pt-[8vh] sm:pt-[10vh] px-3 sm:px-4 bg-black/40 dark:bg-black/60 backdrop-blur-sm transition-opacity duration-200 motion-reduce:transition-none"
      role="dialog"
      aria-modal="true"
      aria-label="Hộp thoại tìm kiếm Mind Trace"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) setOpen(false);
      }}
    >
      {/* Compact High-Contrast Command Panel (solid bg-surface so Light & Dark modes are crisp) */}
      <div
        className="w-full max-w-xl max-h-[85dvh] flex flex-col rounded-3xl overflow-hidden border border-[var(--border-strong)] dark:border-white/15 bg-surface ring-1 ring-primary/20 shadow-[0_24px_70px_-14px_rgba(15,23,20,0.38)] animate-in fade-in zoom-in-95 slide-in-from-top-3 duration-200 motion-reduce:animate-none"
      >
        {/* Top Search Input */}
        <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-[var(--border-strong)]/70 bg-surface-muted">
          <div className="w-8 h-8 rounded-xl bg-[var(--sage-soft)] text-primary flex items-center justify-center shrink-0">
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Search className="w-4 h-4" />
            )}
          </div>
          <input
            ref={modalInputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Tìm chuyên gia, bài tập, kiến thức, cộng đồng, nhật ký..."
            aria-label="Tìm kiếm toàn hệ thống Mind Trace"
            autoFocus
            className="flex-1 bg-transparent text-sm font-semibold text-ink placeholder:text-ink-muted focus:outline-none min-w-0"
          />
          {query && (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                modalInputRef.current?.focus();
              }}
              aria-label="Xóa từ khóa tìm kiếm"
              className="p-1 rounded-full text-ink-muted hover:text-ink hover:bg-surface transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Đóng tìm kiếm"
            className="px-2.5 py-1 rounded-full bg-surface border border-[var(--border-strong)] text-[11px] font-bold text-ink-muted hover:text-ink transition-colors shrink-0"
          >
            Esc
          </button>
        </div>

        {/* Category Filter Pills + Live Results */}
        <div className="p-3.5 sm:p-4 space-y-3 bg-surface flex-1 min-h-0 flex flex-col">
          <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar shrink-0">
            {FILTER_TABS.map((tab) => {
              const active = activeFilter === tab.key;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveFilter(tab.key)}
                  className={`px-3 py-1 rounded-full text-[11.5px] font-bold whitespace-nowrap transition-all duration-150 ${
                    active
                      ? "bg-primary text-[var(--primary-foreground)] shadow-sm"
                      : "bg-surface-muted border border-[var(--border-strong)]/80 text-ink/80 hover:text-ink hover:border-primary/50"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          <div className="flex-1 min-h-0 max-h-[50dvh] overflow-y-auto space-y-2.5 pr-1">
            {loading && !data ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                <span>Đang tìm kiếm trên toàn hệ thống...</span>
              </div>
            ) : visibleGroups.length === 0 ? (
              <div className="py-8 text-center space-y-1">
                <FileText className="w-5 h-5 text-ink-muted mx-auto" />
                <p className="text-xs sm:text-sm font-semibold text-ink">
                  {query.trim()
                    ? `Không tìm thấy kết quả cho "${query.trim()}"`
                    : "Chưa có mục nào trong danh mục này"}
                </p>
                <p className="text-[11px] text-ink-muted">
                  Thử từ khóa khác như: giấc ngủ, WHO, Bạch Mai, hít thở, chuyên gia, DASS-21...
                </p>
              </div>
            ) : (
              <>
                {data?.is_suggestions && (
                  <p className="text-[10.5px] font-bold uppercase tracking-wider text-ink-muted px-1.5">
                    Truy cập nhanh trong Mind Trace
                  </p>
                )}
                {(() => {
                  let runningIdx = -1;
                  return visibleGroups.map((grp) => {
                    const meta = GROUP_META[grp.type];
                    const Icon = meta.icon;
                    return (
                      <div key={grp.type} className="space-y-1">
                        {!data?.is_suggestions && (
                          <div className="flex items-center gap-1.5 px-2 pt-0.5 text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
                            <Icon className="w-3 h-3 text-primary" />
                            <span>{meta.label}</span>
                            <span className="ml-auto text-[10px] font-semibold">
                              {grp.items.length}
                            </span>
                          </div>
                        )}
                        {grp.items.map((item) => {
                          runningIdx += 1;
                          const isHighlighted = runningIdx === selectedIndex;
                          return (
                            <button
                              key={`${item.type}-${item.id}`}
                              type="button"
                              onMouseEnter={() => setSelectedIndex(runningIdx)}
                              onClick={() => handleSelectItem(item)}
                              className={`w-full text-left flex items-center gap-2.5 px-3 py-2.5 rounded-xl border transition-all duration-150 ${
                                isHighlighted
                                  ? "bg-[var(--sage-soft)] text-ink border-primary/40 shadow-xs"
                                  : "bg-surface-muted border-border hover:border-primary/30 text-ink"
                              }`}
                            >
                              <div className="w-8 h-8 rounded-lg bg-surface border border-[var(--border-strong)]/70 flex items-center justify-center shrink-0 text-primary">
                                <Icon className="w-3.5 h-3.5" />
                              </div>
                              <div className="flex-1 min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <p className="text-xs sm:text-[13px] font-bold text-ink truncate">
                                    {item.title}
                                  </p>
                                  {item.badge && (
                                    <span className="shrink-0 px-2 py-0.5 rounded-full bg-surface border border-[var(--border-strong)]/80 text-[10px] font-bold text-primary">
                                      {item.badge}
                                    </span>
                                  )}
                                </div>
                                {item.subtitle && (
                                  <p className="text-[11px] text-ink-muted truncate mt-0.5">
                                    {item.subtitle}
                                  </p>
                                )}
                              </div>
                              <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                            </button>
                          );
                        })}
                      </div>
                    );
                  });
                })()}
              </>
            )}
          </div>

          <div className="pt-2.5 border-t border-[var(--border-strong)]/60 flex flex-wrap items-center justify-between gap-1.5 text-[11px] text-ink-muted px-1 shrink-0">
            <span>↑↓ Di chuyển • Enter Mở • Esc Đóng</span>
            <span className="font-bold text-primary">
              {data ? `${data.total} kết quả` : "Mind Trace Search"}
            </span>
          </div>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <div className="shrink-0">
      {/* Compact Fixed-Width Idle Trigger (Desktop) — NEVER expands or pushes Navbar buttons */}
      <button
        type="button"
        onClick={openSpotlight}
        aria-label="Mở tìm kiếm toàn hệ thống Mind Trace"
        aria-expanded={open}
        className="hidden lg:flex w-[142px] xl:w-[164px] h-9 shrink-0 items-center gap-1.5 px-2.5 rounded-full bg-surface-muted/75 hover:bg-surface border border-border/80 hover:border-primary/45 text-xs text-ink-muted hover:text-ink transition-all duration-200 motion-reduce:transition-none"
      >
        <Search className="w-3.5 h-3.5 text-primary shrink-0" />
        <span className="flex-1 text-left truncate">Tìm kiếm...</span>
        <kbd className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-surface/90 border border-border text-[9.5px] font-semibold text-ink-muted shrink-0">
          ⌘K
        </kbd>
      </button>

      {/* Compact Circular Trigger (Mobile / Tablet) */}
      <button
        type="button"
        onClick={openSpotlight}
        aria-label="Mở tìm kiếm toàn hệ thống"
        aria-expanded={open}
        className="lg:hidden min-h-[38px] min-w-[38px] rounded-full bg-surface-muted/80 border border-border flex items-center justify-center text-ink-muted hover:text-primary hover:border-primary/40 transition-colors"
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Detached Liquid Glass Overlay rendered via Portal so Navbar never shifts */}
      {mounted && spotlightOverlay
        ? createPortal(spotlightOverlay, document.body)
        : spotlightOverlay}
    </div>
  );
}
