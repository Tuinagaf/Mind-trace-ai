"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  BookOpen,
  Plus,
  Search,
  Lock,
  Sparkles,
  Calendar,
  Smile,
  Trash2,
  Edit3,
  CheckCircle,
  Tag,
  AlertCircle,
  UserCheck,
  Server,
  X
} from "lucide-react";
import { apiClient, ApiError } from "@/lib/apiClient";
import { loadMoreJournalsWithCursorFallback } from "@/features/journal/journalPagination";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import { COPY_VI } from "../../../../../shared/copy/vi";
import { JournalEntry } from "@/types";
import { formatDateVi } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";

export default function JournalPage() {
  const { user, isAuthenticated } = useAuth();
  const searchParams = useSearchParams();
  const highlightedEntryId = (searchParams?.get("entry") || "").trim();
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [isWriting, setIsWriting] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  // Form State
  const [title, setTitle] = useState("");
  const [content, setContent] = useState("");
  const [moodTag, setMoodTag] = useState<string>(COPY_VI.journal.defaultMood);
  const [moodScore, setMoodScore] = useState(4);
  const [tagInput, setTagInput] = useState("");
  const [isPrivate, setIsPrivate] = useState(true);

  // Attempt to load journals from backend API
  useEffect(() => {
    let isMounted = true;
    async function loadJournals() {
      if (!isAuthenticated) return;
      setIsLoading(true);
      try {
        const { data, meta } = await apiClient.getWithMeta<any[]>("/journals?limit=20");
        if (Array.isArray(data) && data.length > 0 && isMounted) {
          const mapped: JournalEntry[] = data.map((d: any) => ({
            id: d.id,
            title: d.title,
            content: d.content,
            moodScore: d.mood_score,
            moodTag: d.mood_tag,
            tags: d.tags || [],
            isPrivate: d.is_private,
            createdAt: d.created_at,
            updatedAt: d.updated_at,
          }));
          setEntries(mapped);
          setNextCursor(meta?.next_cursor ?? null);
          setIsUsingApi(true);
        }
      } catch (err) {
        if (err instanceof ApiError) {
          if (err.is_crisis_signal) {
            setCrisisMessage(err.message);
            setCrisisOpen(true);
          } else {
            setFeedbackMsg(err.message);
          }
        }
        // Fallback to local data
        if (isMounted) setIsUsingApi(false);
      } finally {
        if (isMounted) setIsLoading(false);
      }
    }

    loadJournals();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const handleLoadMore = async () => {
    if (!nextCursor || isLoadingMore) return;
    setIsLoadingMore(true);
    try {
      const result = await loadMoreJournalsWithCursorFallback(nextCursor, (cursor) =>
        apiClient.getWithMeta<any[]>(
          cursor ? `/journals?limit=20&cursor=${encodeURIComponent(cursor)}` : "/journals?limit=20"
        )
      );
      if (result.refreshed) {
        setEntries(result.entries);
        setNextCursor(result.nextCursor);
        setFeedbackMsg(COPY_VI.journal.listRefreshed);
        setTimeout(() => setFeedbackMsg(null), 3000);
      } else {
        if (result.entries.length > 0) {
          setEntries((prev) => {
            const existingIds = new Set(prev.map((item) => item.id));
            return [...prev, ...result.entries.filter((item) => !existingIds.has(item.id))];
          });
        }
        setNextCursor(result.nextCursor);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setFeedbackMsg(err.message);
        }
      }
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleOpenNew = () => {
    setTitle("");
    setContent("");
    setMoodTag(COPY_VI.journal.defaultMood);
    setMoodScore(4);
    setTagInput("");
    setIsPrivate(true);
    setEditingId(null);
    setIsWriting(true);
  };

  const handleEdit = (entry: JournalEntry) => {
    setTitle(entry.title);
    setContent(entry.content);
    setMoodTag(entry.moodTag);
    setMoodScore(entry.moodScore);
    setTagInput(entry.tags.join(", "));
    setIsPrivate(entry.isPrivate);
    setEditingId(entry.id);
    setIsWriting(true);
  };

  const handleDelete = async (id: string) => {
    if (!confirm(COPY_VI.journal.confirmDelete)) return;

    try {
      await apiClient.delete(`/journals/${id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setFeedbackMsg(err.message);
        }
      }
    }

    setEntries((prev) => prev.filter((e) => e.id !== id));
    setFeedbackMsg(COPY_VI.journal.deletedSuccess);
    setTimeout(() => setFeedbackMsg(null), 3000);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;

    const tagsArray = tagInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean);

    const payload = {
      title,
      content,
      mood_score: moodScore,
      mood_tag: moodTag,
      tags: tagsArray.length > 0 ? tagsArray : [COPY_VI.journal.defaultTag],
      is_private: isPrivate,
    };

    let savedRemote = false;

    let createdEntry: any = null;
    try {
      if (editingId) {
        await apiClient.patch(`/journals/${editingId}`, payload);
        savedRemote = true;
      } else {
        createdEntry = await apiClient.post<any>("/journals", payload);
        savedRemote = true;
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setFeedbackMsg(err.message);
        }
      }
    }

    if (editingId) {
      setEntries((prev) =>
        prev.map((item) =>
          item.id === editingId
            ? {
                ...item,
                title,
                content,
                moodTag,
                moodScore,
                tags: tagsArray.length > 0 ? tagsArray : [COPY_VI.journal.defaultTag],
                isPrivate,
                updatedAt: new Date().toISOString(),
              }
            : item
        )
      );
      setFeedbackMsg(COPY_VI.journal.updatedSuccess);
    } else if (savedRemote && createdEntry?.id) {
      // Dùng đúng UUID từ server; không tự sinh ID tạm phía client cho thực thể lưu server
      const newEntry: JournalEntry = {
        id: createdEntry.id,
        title: createdEntry.title ?? title,
        content: createdEntry.content ?? content,
        moodTag: createdEntry.mood_tag ?? moodTag,
        moodScore: createdEntry.mood_score ?? moodScore,
        tags: createdEntry.tags ?? (tagsArray.length > 0 ? tagsArray : [COPY_VI.journal.fallbackTag]),
        isPrivate: createdEntry.is_private ?? isPrivate,
        createdAt: createdEntry.created_at ?? new Date().toISOString(),
        updatedAt: createdEntry.updated_at ?? new Date().toISOString(),
      };
      setEntries([newEntry, ...entries]);
      setFeedbackMsg(COPY_VI.journal.createdSuccess);
    }

    setTimeout(() => setFeedbackMsg(null), 3000);
    setIsWriting(false);
  };

  const filteredEntries = entries.filter((e) => {
    const q = searchTerm.toLowerCase();
    return (
      e.title.toLowerCase().includes(q) ||
      e.content.toLowerCase().includes(q) ||
      e.tags.some((t) => t.toLowerCase().includes(q))
    );
  });

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-border pb-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-semibold">
            <BookOpen className="w-4 h-4" />
            <span>{COPY_VI.journal.eyebrow}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
            {COPY_VI.journal.pageTitle}
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            {COPY_VI.journal.pageSubtitle}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <span
            className={`text-xs font-medium px-3 py-1.5 rounded-full border flex items-center gap-1.5 whitespace-nowrap ${
              isUsingApi
                ? "bg-surface-muted/15 text-primary border-border/40"
                : "bg-surface-muted/10 text-accent border-accent/60"
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>{isUsingApi ? COPY_VI.journal.statusApi : COPY_VI.journal.statusLocal}</span>
          </span>

          <button
            type="button"
            onClick={handleOpenNew}
            className="min-h-[44px] gradient-btn-primary px-5 py-2.5 rounded-xl text-sm font-semibold flex items-center gap-2 shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>{COPY_VI.journal.newEntryBtn}</span>
          </button>
        </div>
      </div>

      {/* Auth verification notice for private data */}
      {!isAuthenticated && (
        <div className="p-4 rounded-xl bg-surface-muted border border-primary/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-accent flex-shrink-0" />
            <div className="text-xs text-ink-muted">
              <span className="font-bold text-ink">{COPY_VI.journal.guestBannerTitle}</span>
              {COPY_VI.journal.guestBannerBody}
            </div>
          </div>
          <a
            href="/login"
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-primary text-white hover:bg-surface-muted transition-colors whitespace-nowrap"
          >
            {COPY_VI.journal.loginAction}
          </a>
        </div>
      )}

      {/* Feedback Message */}
      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-surface-muted/15 border border-border/30 text-xs text-primary flex items-center gap-2 animate-in fade-in">
          <CheckCircle className="w-4 h-4" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Writing Form Modal/Drawer */}
      {isWriting && (
        <div className="astra-card p-6 md:p-8 space-y-6 border-primary/40 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pb-4 border-b border-border">
            <h3 className="text-lg font-bold text-ink flex items-center gap-2.5">
              <Sparkles className="w-5 h-5 text-accent" />
              <span>{editingId ? COPY_VI.journal.formTitleEdit : COPY_VI.journal.formTitleNew}</span>
            </h3>
            <button
              type="button"
              onClick={() => setIsWriting(false)}
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-xl text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="space-y-5">
            <div className="space-y-2">
              <label className="text-sm text-ink font-semibold block">
                {COPY_VI.journal.titleLabel}
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={COPY_VI.journal.titlePlaceholder}
                className="w-full h-11 min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl px-4 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-end">
              <div className="space-y-2">
                <label className="text-sm text-ink font-semibold block">
                  {COPY_VI.journal.moodLabel}
                </label>
                <select
                  value={moodTag}
                  onChange={(e) => setMoodTag(e.target.value)}
                  className="w-full h-11 min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl px-3.5 text-sm text-ink focus:outline-none focus:border-primary"
                >
                  <option value={COPY_VI.journal.moodOptions.calm}>{COPY_VI.journal.moodOptions.calmLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.positive}>{COPY_VI.journal.moodOptions.positiveLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.neutral}>{COPY_VI.journal.moodOptions.neutralLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.stressed}>{COPY_VI.journal.moodOptions.stressedLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.tired}>{COPY_VI.journal.moodOptions.tiredLabel}</option>
                </select>
              </div>

              <div className="space-y-2">
                <label className="text-sm text-ink font-semibold block">
                  {COPY_VI.journal.energyLabel}
                </label>
                <div className="grid grid-cols-5 gap-2">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setMoodScore(score)}
                      className={`h-11 min-h-[44px] rounded-xl text-sm font-bold border transition-colors ${
                        moodScore === score
                          ? "bg-primary text-white border-primary shadow-sm"
                          : "bg-surface text-ink-muted border-border hover:border-primary hover:text-ink"
                      }`}
                    >
                      {score}★
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm text-ink font-semibold block">
                {COPY_VI.journal.contentLabel}
              </label>
              <textarea
                rows={6}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={COPY_VI.journal.contentPlaceholder}
                className="w-full bg-surface border border-[var(--border-strong)] rounded-xl p-4 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none resize-none"
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm text-ink font-semibold block">
                {COPY_VI.journal.tagsLabel}
              </label>
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder={COPY_VI.journal.tagsPlaceholder}
                className="w-full h-11 min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl px-4 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
              />
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pt-4 border-t border-border">
              <label className="flex items-center gap-2.5 cursor-pointer text-sm text-ink-muted">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="w-4 h-4 rounded border-[var(--border-strong)] bg-surface text-primary focus:ring-0"
                />
                <span className="flex items-center gap-1.5">
                  <Lock className="w-4 h-4 text-accent" /> {COPY_VI.journal.privateLabel}
                </span>
              </label>

              <div className="flex items-center gap-3 self-end sm:self-auto">
                <button
                  type="button"
                  onClick={() => setIsWriting(false)}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl text-sm font-medium border border-[var(--border-strong)] text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
                >
                  {COPY_VI.journal.cancelBtn}
                </button>
                <button
                  type="submit"
                  className="min-h-[44px] gradient-btn-primary px-6 py-2.5 rounded-xl text-sm font-semibold shadow-md"
                >
                  {editingId ? COPY_VI.journal.saveEditBtn : COPY_VI.journal.publishBtn}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-3 sm:gap-4">
        <div className="relative flex-1 min-w-0">
          <Search className="w-4 h-4 text-ink-muted absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={COPY_VI.journal.searchPlaceholder}
            className="w-full h-11 min-h-[44px] bg-surface border border-[var(--border-strong)] rounded-xl pl-11 pr-4 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors"
          />
        </div>
        <span className="text-sm font-medium text-ink-muted whitespace-nowrap">
          {filteredEntries.length} {COPY_VI.journal.entryCountSuffix}
        </span>
      </div>

      {/* Journal Entries List or Empty State */}
      {isLoading ? (
        <div className="astra-card p-10 text-center flex items-center justify-center gap-2 text-xs text-ink-muted">
          <span className="w-4 h-4 rounded-full border-2 border-primary border-t-transparent animate-spin" />
          <span>{COPY_VI.journal.loadingMore}</span>
        </div>
      ) : filteredEntries.length === 0 ? (
        <div className="astra-card p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-primary/15 border border-primary/30 flex items-center justify-center mx-auto text-primary">
            <BookOpen className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-ink">{COPY_VI.journal.emptyTitle}</h3>
            <p className="text-xs text-ink-muted max-w-sm mx-auto">
              {searchTerm
                ? COPY_VI.journal.emptySearch
                : COPY_VI.journal.emptyDefault}
            </p>
          </div>
          <button
            type="button"
            onClick={handleOpenNew}
            className="gradient-btn-primary px-4 py-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>{COPY_VI.journal.writeFirstBtn}</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[...filteredEntries]
            .sort((a, b) =>
              a.id === highlightedEntryId ? -1 : b.id === highlightedEntryId ? 1 : 0
            )
            .map((entry) => {
              const isHighlighted = Boolean(highlightedEntryId && entry.id === highlightedEntryId);
              return (
            <div
              key={entry.id}
              id={`journal-entry-${entry.id}`}
              className={`astra-card p-5 space-y-3 flex flex-col justify-between transition-colors ${
                isHighlighted
                  ? "border-primary ring-2 ring-primary/30 bg-[var(--sage-soft)]/25"
                  : "hover:border-primary/50"
              }`}
            >
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="text-accent font-semibold">{entry.moodScore}★</span>
                    <span className="px-2 py-0.5 rounded-md bg-surface-muted text-primary font-medium border border-border">
                      {entry.moodTag}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-ink-muted">
                    <Calendar className="w-3 h-3" />
                    <span>{formatDateVi(entry.createdAt)}</span>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-ink leading-snug line-clamp-1">
                  {entry.title}
                </h3>
                <p className="text-xs text-ink-muted line-clamp-3 leading-relaxed">
                  {entry.content}
                </p>
              </div>

              <div className="space-y-3 pt-2 border-t border-border">
                <div className="flex flex-wrap items-center gap-1.5">
                  {entry.tags.map((t, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] px-2 py-0.5 rounded bg-surface-muted text-ink-muted border border-border"
                    >
                      #{t}
                    </span>
                  ))}
                  {entry.isPrivate && (
                    <span className="text-[10px] text-ink-muted flex items-center gap-1 ml-auto">
                      <Lock className="w-3 h-3 text-accent" /> {COPY_VI.journal.privateBadge}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleEdit(entry)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors"
                    title={COPY_VI.journal.editTitle}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-accent hover:text-accent hover:bg-surface-muted transition-colors"
                    title={COPY_VI.journal.deleteTitle}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
              );
            })}
        </div>
      )}
      {isUsingApi && nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-surface-muted border border-[var(--border-strong)] text-ink hover:border-primary disabled:opacity-50 transition-colors"
          >
            {isLoadingMore ? COPY_VI.journal.loadingMore : COPY_VI.journal.loadMore}
          </button>
        </div>
      )}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}
