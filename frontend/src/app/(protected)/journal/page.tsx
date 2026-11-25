"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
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
import { MOCK_JOURNAL_ENTRIES } from "../../../../../shared/fixtures/demo";
import { apiClient, ApiError } from "@/lib/apiClient";
import { loadMoreJournalsWithCursorFallback } from "@/features/journal/journalPagination";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import { COPY_VI } from "../../../../../shared/copy/vi";
import { JournalEntry } from "@/types";
import { formatDateVi } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";

export default function JournalPage() {
  const { user, isAuthenticated } = useAuth();
  const [entries, setEntries] = useState<JournalEntry[]>(MOCK_JOURNAL_ENTRIES);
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
      <div className="border-b border-[#E6E1D8] pb-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#4A6B5D] text-xs font-semibold mb-1">
            <BookOpen className="w-4 h-4" />
            <span>{COPY_VI.journal.eyebrow}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#232925]">{COPY_VI.journal.pageTitle}</h1>
          <p className="text-xs text-[#646D67] mt-1">
            {COPY_VI.journal.pageSubtitle}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
              isUsingApi
                ? "bg-[#10B981]/15 text-[#4A6B5D] border-[#10B981]/30"
                : "bg-[#C98A6B]/10 text-[#9A5D3F] border-[#9A5D3F]"
            }`}
          >
            <Server className="w-3 h-3" />
            <span>{isUsingApi ? COPY_VI.journal.statusApi : COPY_VI.journal.statusLocal}</span>
          </span>

          <button
            type="button"
            onClick={handleOpenNew}
            className="min-h-[44px] gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md"
          >
            <Plus className="w-4 h-4" />
            <span>{COPY_VI.journal.newEntryBtn}</span>
          </button>
        </div>
      </div>

      {/* Auth verification notice for private data */}
      {!isAuthenticated && (
        <div className="p-4 rounded-xl bg-[#F3EFE9] border border-[#4A6B5D]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-[#9A5D3F] flex-shrink-0" />
            <div className="text-xs text-[#646D67]">
              <span className="font-bold text-[#232925]">{COPY_VI.journal.guestBannerTitle}</span>
              {COPY_VI.journal.guestBannerBody}
            </div>
          </div>
          <a
            href="/login"
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#4A6B5D] text-white hover:bg-[#5244d4] transition-colors whitespace-nowrap"
          >
            {COPY_VI.journal.loginAction}
          </a>
        </div>
      )}

      {/* Feedback Message */}
      {feedbackMsg && (
        <div className="p-3 rounded-xl bg-[#10B981]/15 border border-[#10B981]/30 text-xs text-[#4A6B5D] flex items-center gap-2 animate-in fade-in">
          <CheckCircle className="w-4 h-4" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {/* Writing Form Modal/Drawer */}
      {isWriting && (
        <div className="astra-card p-6 md:p-8 space-y-4 border-[#4A6B5D]/50 animate-in fade-in duration-200">
          <div className="flex items-center justify-between pb-3 border-b border-[#E6E1D8]">
            <h3 className="text-base font-bold text-[#232925] flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#9A5D3F]" />
              <span>{editingId ? COPY_VI.journal.formTitleEdit : COPY_VI.journal.formTitleNew}</span>
            </h3>
            <button
              type="button"
              onClick={() => setIsWriting(false)}
              className="p-1 text-[#646D67] hover:text-[#232925]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className="text-xs text-[#646D67] font-semibold block mb-1">{COPY_VI.journal.titleLabel}</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder={COPY_VI.journal.titlePlaceholder}
                className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl px-4 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="text-xs text-[#646D67] font-semibold block mb-1">
                  {COPY_VI.journal.moodLabel}
                </label>
                <select
                  value={moodTag}
                  onChange={(e) => setMoodTag(e.target.value)}
                  className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-[#232925] focus:outline-none focus:border-[#4A6B5D]"
                >
                  <option value={COPY_VI.journal.moodOptions.calm}>{COPY_VI.journal.moodOptions.calmLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.positive}>{COPY_VI.journal.moodOptions.positiveLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.neutral}>{COPY_VI.journal.moodOptions.neutralLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.stressed}>{COPY_VI.journal.moodOptions.stressedLabel}</option>
                  <option value={COPY_VI.journal.moodOptions.tired}>{COPY_VI.journal.moodOptions.tiredLabel}</option>
                </select>
              </div>

              <div>
                <label className="text-xs text-[#646D67] font-semibold block mb-1">
                  {COPY_VI.journal.energyLabel}
                </label>
                <div className="flex items-center gap-2 pt-1">
                  {[1, 2, 3, 4, 5].map((score) => (
                    <button
                      key={score}
                      type="button"
                      onClick={() => setMoodScore(score)}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold border transition-colors ${
                        moodScore === score
                          ? "bg-[#4A6B5D] text-white border-[#4A6B5D]"
                          : "bg-[#FFFFFF] text-[#646D67] border-[#E6E1D8] hover:border-[#4A6B5D] hover:text-[#232925]"
                      }`}
                    >
                      {score}★
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <label className="text-xs text-[#646D67] font-semibold block mb-1">{COPY_VI.journal.contentLabel}</label>
              <textarea
                rows={6}
                required
                value={content}
                onChange={(e) => setContent(e.target.value)}
                placeholder={COPY_VI.journal.contentPlaceholder}
                className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl p-4 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D] resize-none"
              />
            </div>

            <div>
              <label className="text-xs text-[#646D67] font-semibold block mb-1">
                {COPY_VI.journal.tagsLabel}
              </label>
              <input
                type="text"
                value={tagInput}
                onChange={(e) => setTagInput(e.target.value)}
                placeholder={COPY_VI.journal.tagsPlaceholder}
                className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl px-4 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
              />
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-[#E6E1D8]">
              <label className="flex items-center gap-2 cursor-pointer text-xs text-[#646D67]">
                <input
                  type="checkbox"
                  checked={isPrivate}
                  onChange={(e) => setIsPrivate(e.target.checked)}
                  className="rounded border-[var(--border-strong)] bg-[#FFFFFF] text-[#4A6B5D] focus:ring-0"
                />
                <span className="flex items-center gap-1">
                  <Lock className="w-3.5 h-3.5 text-[#9A5D3F]" /> {COPY_VI.journal.privateLabel}
                </span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setIsWriting(false)}
                  className="px-4 py-2 rounded-xl text-xs font-medium border border-[var(--border-strong)] text-[#646D67] hover:text-[#232925] hover:bg-[#F3EFE9]"
                >
                  {COPY_VI.journal.cancelBtn}
                </button>
                <button
                  type="submit"
                  className="gradient-btn-primary px-5 py-2 rounded-xl text-xs font-semibold shadow-md"
                >
                  {editingId ? COPY_VI.journal.saveEditBtn : COPY_VI.journal.publishBtn}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}

      {/* Search Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#646D67] absolute left-3.5 top-3" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={COPY_VI.journal.searchPlaceholder}
            className="w-full bg-[#FFFFFF] border border-[var(--border-strong)] rounded-xl pl-10 pr-4 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D]"
          />
        </div>
        <span className="text-xs text-[#646D67] whitespace-nowrap">
          {filteredEntries.length} {COPY_VI.journal.entryCountSuffix}
        </span>
      </div>

      {/* Journal Entries List or Empty State */}
      {filteredEntries.length === 0 ? (
        <div className="astra-card p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#4A6B5D]/15 border border-[#4A6B5D]/30 flex items-center justify-center mx-auto text-[#4A6B5D]">
            <BookOpen className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#232925]">{COPY_VI.journal.emptyTitle}</h3>
            <p className="text-xs text-[#646D67] max-w-sm mx-auto">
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
          {filteredEntries.map((entry) => (
            <div
              key={entry.id}
              className="astra-card p-5 space-y-3 flex flex-col justify-between hover:border-[#4A6B5D]/50 transition-colors"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px]">
                  <div className="flex items-center gap-2">
                    <span className="text-[#9A5D3F] font-semibold">{entry.moodScore}★</span>
                    <span className="px-2 py-0.5 rounded-md bg-[#F3EFE9] text-[#4A6B5D] font-medium border border-[#E6E1D8]">
                      {entry.moodTag}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[#646D67]">
                    <Calendar className="w-3 h-3" />
                    <span>{formatDateVi(entry.createdAt)}</span>
                  </div>
                </div>

                <h3 className="text-sm font-bold text-[#232925] leading-snug line-clamp-1">
                  {entry.title}
                </h3>
                <p className="text-xs text-[#646D67] line-clamp-3 leading-relaxed">
                  {entry.content}
                </p>
              </div>

              <div className="space-y-3 pt-2 border-t border-[#E6E1D8]">
                <div className="flex flex-wrap items-center gap-1.5">
                  {entry.tags.map((t, idx) => (
                    <span
                      key={idx}
                      className="text-[10px] px-2 py-0.5 rounded bg-[#F3EFE9] text-[#646D67] border border-[#E6E1D8]"
                    >
                      #{t}
                    </span>
                  ))}
                  {entry.isPrivate && (
                    <span className="text-[10px] text-[#646D67] flex items-center gap-1 ml-auto">
                      <Lock className="w-3 h-3 text-[#9A5D3F]" /> {COPY_VI.journal.privateBadge}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleEdit(entry)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-[#646D67] hover:text-[#232925] hover:bg-[#F3EFE9] transition-colors"
                    title={COPY_VI.journal.editTitle}
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(entry.id)}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center p-1.5 rounded-lg text-[#9A5D3F] hover:text-[#9A5D3F] hover:bg-[#F3EFE9] transition-colors"
                    title={COPY_VI.journal.deleteTitle}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {isUsingApi && nextCursor && (
        <div className="flex justify-center pt-2">
          <button
            type="button"
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold bg-[#F3EFE9] border border-[var(--border-strong)] text-[#232925] hover:border-[#4A6B5D] disabled:opacity-50 transition-colors"
          >
            {isLoadingMore ? COPY_VI.journal.loadingMore : COPY_VI.journal.loadMore}
          </button>
        </div>
      )}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}
