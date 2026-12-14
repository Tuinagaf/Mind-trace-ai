"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  const [openMode, setOpenMode] = useState<"desktop" | "mobile" | null>(null);
  const open = openMode !== null;
  const setOpen = (v: boolean) => setOpenMode(v ? "desktop" : null);
  const [query, setQuery] = useState("");
  const [activeFilter, setActiveFilter] = useState<"all" | SearchItemType>("all");
  const [data, setData] = useState<GlobalSearchResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedIndex, setSelectedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const desktopInputRef = useRef<HTMLInputElement>(null);
  const modalInputRef = useRef<HTMLInputElement>(null);
  const reqSeqRef = useRef(0);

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

  // Debounced live search when panel is open
  useEffect(() => {
    if (!open) return;
    const delay = query.trim() ? 200 : 0;
    const timer = setTimeout(() => {
      void runSearch(query, activeFilter);
    }, delay);
    return () => clearTimeout(timer);
  }, [open, query, activeFilter, runSearch]);

  // Global Cmd+K / Ctrl+K shortcut + click outside close
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        const isDesktop =
          desktopInputRef.current && desktopInputRef.current.offsetParent !== null;
        setOpenMode(isDesktop ? "desktop" : "mobile");
        setTimeout(() => {
          if (isDesktop) {
            desktopInputRef.current?.focus();
          } else {
            modalInputRef.current?.focus();
          }
        }, 20);
      } else if (e.key === "Escape") {
        setOpenMode(null);
      }
    };
    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("mousedown", onMouseDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("mousedown", onMouseDown);
    };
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
    if (!open) {
      if (e.key === "ArrowDown") setOpen(true);
      return;
    }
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

  const renderResultsBody = () => (
    <div className="space-y-3">
      {/* Category Filter Pills */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
        {FILTER_TABS.map((tab) => {
          const active = activeFilter === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveFilter(tab.key)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap transition-colors ${
                active
                  ? "bg-primary text-[var(--primary-foreground)] shadow-xs"
                  : "bg-surface-muted text-ink-muted hover:text-ink"
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Results List */}
      <div className="max-h-[380px] overflow-y-auto space-y-3 pr-0.5">
        {loading && !data ? (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-ink-muted">
            <Loader2 className="w-4 h-4 animate-spin text-primary" />
            <span>Đang tìm kiếm trên toàn hệ thống...</span>
          </div>
        ) : visibleGroups.length === 0 ? (
          <div className="py-8 text-center space-y-1.5">
            <FileText className="w-6 h-6 text-ink-muted/60 mx-auto" />
            <p className="text-xs font-semibold text-ink">
              Không tìm thấy kết quả cho &ldquo;{query.trim()}&rdquo;
            </p>
            <p className="text-[11px] text-ink-muted">
              Thử từ khóa khác như: chuyên gia, hít thở, DASS-21, giấc ngủ, nhật ký...
            </p>
          </div>
        ) : (
          <>
            {data?.is_suggestions && (
              <p className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted px-1">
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
                      <div className="flex items-center gap-1.5 px-1.5 pt-1 text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                        <Icon className="w-3.5 h-3.5 text-primary" />
                        <span>{meta.label}</span>
                        <span className="ml-auto text-[10px] font-semibold opacity-75">
                          {grp.items.length}
                        </span>
                      </div>
                    )}
                    {grp.items.map((item) => {
                      runningIdx += 1;
                      const isHighlighted = runningIdx === selectedIndex;
                      const idxCopy = runningIdx;
                      return (
                        <button
                          key={`${item.type}-${item.id}`}
                          type="button"
                          onMouseEnter={() => setSelectedIndex(idxCopy)}
                          onClick={() => handleSelectItem(item)}
                          className={`w-full text-left flex items-start gap-3 px-3 py-2.5 rounded-xl border transition-colors ${
                            isHighlighted
                              ? "bg-primary/10 border-primary/35"
                              : "bg-transparent border-transparent hover:bg-surface-muted/70"
                          }`}
                        >
                          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 mt-0.5">
                            <Icon className="w-4 h-4" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-0.5">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-ink truncate">
                                {item.title}
                              </span>
                              {item.badge && (
                                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-muted border border-border text-ink-muted whitespace-nowrap shrink-0">
                                  {item.badge}
                                </span>
                              )}
                            </div>
                            {item.subtitle && (
                              <p className="text-[11px] text-ink-muted line-clamp-1">
                                {item.subtitle}
                              </p>
                            )}
                          </div>
                          <ArrowUpRight className="w-3.5 h-3.5 text-ink-muted shrink-0 mt-1" />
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

      {/* Footer Hints */}
      <div className="flex items-center justify-between pt-2 border-t border-border text-[10px] text-ink-muted px-1">
        <span>Tìm không dấu • Nhật ký chỉ tìm dữ liệu của bạn</span>
        <span className="hidden sm:inline">↑↓ chọn • Enter mở • Esc đóng</span>
      </div>
    </div>
  );

  return (
    <div ref={containerRef} className="relative flex items-center">
      {/* Desktop Elevated Search Bar (lg+) */}
      <div className="hidden lg:block relative w-[290px] xl:w-[390px]">
        <div
          className={`flex items-center gap-2 rounded-full border px-3.5 h-10 transition-all duration-200 ${
            open
              ? "bg-[var(--card)] border-primary ring-2 ring-primary/15 shadow-sm"
              : "bg-[var(--surface-secondary)] border-[var(--border)] hover:border-primary/45"
          }`}
        >
          {loading ? (
            <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
          ) : (
            <Search className="w-4 h-4 text-ink-muted shrink-0" />
          )}
          <input
            ref={desktopInputRef}
            type="text"
            value={query}
            onFocus={() => setOpen(true)}
            onChange={(e) => {
              setQuery(e.target.value);
              if (!open) setOpen(true);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Tìm chuyên gia, bài tập, nhật ký, kiến thức..."
            aria-label="Tìm kiếm toàn hệ thống Mind Trace"
            className="w-full bg-transparent text-xs text-ink placeholder:text-ink-muted focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => {
                setQuery("");
                desktopInputRef.current?.focus();
              }}
              aria-label="Xóa từ khóa tìm kiếm"
              className="p-1 rounded-full text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          ) : (
            <kbd className="hidden xl:inline-flex items-center px-1.5 py-0.5 rounded-md border border-border bg-surface text-[10px] font-bold text-ink-muted shrink-0">
              ⌘K
            </kbd>
          )}
        </div>

        {/* Desktop Floating Results Popover */}
        {openMode === "desktop" && (
          <div className="absolute left-0 right-0 top-12 z-50 w-[440px] max-w-[92vw] rounded-2xl border border-border bg-[var(--card)] shadow-xl p-3.5">
            {renderResultsBody()}
          </div>
        )}
      </div>

      {/* Tablet / Mobile Compact Search Trigger (< lg) */}
      <button
        type="button"
        onClick={() => {
          setOpenMode("mobile");
          setTimeout(() => modalInputRef.current?.focus(), 40);
        }}
        aria-label="Mở tìm kiếm toàn hệ thống"
        className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-full border border-border bg-[var(--surface-secondary)] text-ink-muted hover:text-ink hover:border-primary/50 transition-colors"
      >
        <Search className="w-4 h-4" />
      </button>

      {/* Tablet / Mobile Centered Command Palette Modal */}
      {openMode === "mobile" && (
        <div
          className="lg:hidden fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-start justify-center p-3 pt-16"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-lg rounded-2xl border border-border bg-[var(--card)] shadow-2xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 rounded-xl border border-primary/50 bg-[var(--surface-secondary)] px-3 h-11">
              {loading ? (
                <Loader2 className="w-4 h-4 text-primary animate-spin shrink-0" />
              ) : (
                <Search className="w-4 h-4 text-ink-muted shrink-0" />
              )}
              <input
                ref={modalInputRef}
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Tìm chuyên gia, bài tập, nhật ký, kiến thức..."
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Đóng tìm kiếm"
                className="p-1.5 rounded-lg text-ink-muted hover:text-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {renderResultsBody()}
          </div>
        </div>
      )}
    </div>
  );
}
