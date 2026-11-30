"use client";

import React, { useEffect, useState, useCallback } from "react";
import { Pencil, Plus, Trash2, Check, X, AlertTriangle } from "lucide-react";
import { ApiError } from "@/lib/apiClient";
import { usePaginatedList } from "@/lib/usePaginatedList";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { COPY_VI } from "../../../../shared/copy/vi";
import {
  UserMemoryItem,
  listUserMemories,
  createUserMemory,
  updateUserMemory,
  deleteUserMemory,
  deleteAllUserMemories,
} from "./companionApi";

const MAX_MEMORIES = 100;
const MEMORY_PAGE_SIZE = 20;

interface MemoryPanelProps {
  activeSessionId?: string | null;
}

export function MemoryPanel({ activeSessionId }: MemoryPanelProps) {
  const copy = COPY_VI.companion.memory;
  const [total, setTotal] = useState(0);

  const [newContent, setNewContent] = useState("");
  const [savingNew, setSavingNew] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [savingEdit, setSavingEdit] = useState(false);

  const [confirmDeleteAllOpen, setConfirmDeleteAllOpen] = useState(false);
  const [deleteAllKeyword, setDeleteAllKeyword] = useState("");
  const [deletingAll, setDeletingAll] = useState(false);

  const fetchMemoriesPage = useCallback(async (limit: number, offset: number) => {
    const res = await listUserMemories(limit, offset);
    setTotal(typeof res.total === "number" ? res.total : 0);
    return Array.isArray(res.items) ? res.items : [];
  }, []);

  const getMemoryKey = useCallback((item: UserMemoryItem) => item.id, []);
  const mapMemoryError = useCallback(
    (err: unknown) =>
      err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError,
    []
  );

  const {
    items,
    setItems,
    isLoading: loading,
    isLoadingMore,
    hasMore,
    error,
    setError,
    loadInitial: loadMemories,
    loadMore,
  } = usePaginatedList<UserMemoryItem>({
    limit: MEMORY_PAGE_SIZE,
    fetchPage: fetchMemoriesPage,
    getKey: getMemoryKey,
    mapError: mapMemoryError,
  });

  useEffect(() => {
    void loadMemories();
  }, [loadMemories]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newContent.trim();
    if (!cleaned || savingNew || total >= MAX_MEMORIES) return;
    setSavingNew(true);
    setError(null);
    try {
      const created = await createUserMemory(cleaned, activeSessionId ?? null);
      setItems((prev) => [created, ...prev]);
      setTotal((prev) => prev + 1);
      setNewContent("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setSavingNew(false);
    }
  };

  const startEdit = (item: UserMemoryItem) => {
    setEditingId(item.id);
    setEditContent(item.content);
  };

  const handleSaveEdit = async (memoryId: string) => {
    const cleaned = editContent.trim();
    if (!cleaned || savingEdit) return;
    setSavingEdit(true);
    setError(null);
    try {
      const updated = await updateUserMemory(memoryId, cleaned);
      setItems((prev) => prev.map((it) => (it.id === memoryId ? updated : it)));
      setEditingId(null);
      setEditContent("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setSavingEdit(false);
    }
  };

  const handleDeleteOne = async (memoryId: string) => {
    setError(null);
    try {
      await deleteUserMemory(memoryId);
      setItems((prev) => prev.filter((it) => it.id !== memoryId));
      setTotal((prev) => Math.max(0, prev - 1));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    }
  };

  const handleDeleteAll = async () => {
    if (deleteAllKeyword.trim() !== "XÓA" || deletingAll) return;
    setDeletingAll(true);
    setError(null);
    try {
      await deleteAllUserMemories();
      setItems([]);
      setTotal(0);
      setConfirmDeleteAllOpen(false);
      setDeleteAllKeyword("");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : COPY_VI.companion.chat.genericError);
    } finally {
      setDeletingAll(false);
    }
  };

  const atLimit = total >= MAX_MEMORIES;

  return (
    <div className="flex-1 flex flex-col gap-4 overflow-y-auto p-4 astra-card">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-border pb-3">
        <div>
          <h3 className="text-base font-bold text-ink">{copy.title}</h3>
          <p className="text-xs text-ink-muted mt-1">{copy.subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="px-2.5 py-1 rounded-full bg-surface-muted border border-border text-xs font-semibold text-ink">
            {total} / {MAX_MEMORIES}
          </span>
          {total > 0 && (
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteAllOpen((v) => !v);
                setDeleteAllKeyword("");
              }}
              className="min-h-[36px] px-3 py-1.5 rounded-xl border border-border bg-surface text-xs font-semibold text-accent hover:bg-surface-muted transition-colors motion-reduce:transition-none"
            >
              {copy.deleteAllBtn}
            </button>
          )}
        </div>
      </div>

      <p className="text-[11px] text-ink-muted">{copy.limitLabel}</p>

      {confirmDeleteAllOpen && (
        <div className="rounded-2xl border border-accent bg-surface-muted p-4 space-y-3">
          <div className="flex items-center gap-2 text-xs font-semibold text-ink">
            <AlertTriangle className="w-4 h-4 text-accent shrink-0" />
            <span>{copy.deleteAllPrompt}</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={deleteAllKeyword}
              onChange={(e) => setDeleteAllKeyword(e.target.value)}
              placeholder={copy.deleteAllPlaceholder}
              className="flex-1 rounded-xl border border-border bg-surface px-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
            />
            <button
              type="button"
              disabled={deleteAllKeyword.trim() !== "XÓA" || deletingAll}
              onClick={handleDeleteAll}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-accent text-white text-xs font-semibold disabled:opacity-40 transition-opacity motion-reduce:transition-none"
            >
              {copy.deleteAllConfirmBtn}
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmDeleteAllOpen(false);
                setDeleteAllKeyword("");
              }}
              className="min-h-[40px] px-3 py-2 rounded-xl border border-border bg-surface text-xs text-ink"
            >
              {copy.cancelBtn}
            </button>
          </div>
        </div>
      )}

      <form onSubmit={handleAdd} className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          maxLength={500}
          disabled={atLimit || savingNew}
          value={newContent}
          onChange={(e) => setNewContent(e.target.value)}
          placeholder={copy.addPlaceholder}
          className="flex-1 rounded-xl border border-border bg-surface px-3.5 py-2.5 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={atLimit || savingNew || !newContent.trim()}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 transition-opacity motion-reduce:transition-none"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>{savingNew ? copy.savingBtn : copy.addBtn}</span>
        </button>
      </form>

      {atLimit && (
        <p className="text-xs text-accent font-medium">{copy.limitReached}</p>
      )}
      {error && (
        <p role="alert" className="text-xs text-accent">
          {error}
        </p>
      )}

      {loading ? (
        <LoadingSkeleton lines={4} />
      ) : items.length === 0 ? (
        <EmptyState title={copy.emptyTitle} description={copy.emptyDescription} />
      ) : (
        <ul className="space-y-2.5">
          {items.map((item) => {
            const isEditing = editingId === item.id;
            return (
              <li
                key={item.id}
                className="rounded-2xl border border-border bg-surface p-3.5 flex flex-col gap-2"
              >
                {isEditing ? (
                  <div className="flex flex-col gap-2">
                    <textarea
                      rows={2}
                      maxLength={500}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full rounded-xl border border-border bg-canvas px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary"
                    />
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(null);
                          setEditContent("");
                        }}
                        className="px-3 py-1.5 rounded-lg border border-border text-xs text-ink-muted inline-flex items-center gap-1"
                      >
                        <X className="w-3.5 h-3.5" />
                        <span>{copy.cancelBtn}</span>
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit || !editContent.trim()}
                        onClick={() => handleSaveEdit(item.id)}
                        className="px-3 py-1.5 rounded-lg bg-primary text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-40"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{copy.saveBtn}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-start justify-between gap-3">
                    <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap flex-1">
                      {item.content}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => startEdit(item)}
                        aria-label={copy.editBtn}
                        className="p-2 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors motion-reduce:transition-none"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteOne(item.id)}
                        aria-label={copy.deleteBtn}
                        className="p-2 rounded-lg text-ink-muted hover:text-accent hover:bg-surface-muted transition-colors motion-reduce:transition-none"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}

      {!loading && hasMore && (
        <div className="flex justify-center pt-1">
          <button
            type="button"
            disabled={isLoadingMore}
            onClick={() => void loadMore()}
            className="px-4 py-2 rounded-xl border border-strong bg-surface text-xs font-semibold text-ink hover:bg-surface-muted disabled:opacity-50 motion-reduce:transition-none"
          >
            {isLoadingMore
              ? COPY_VI.notifications.loadingMore
              : COPY_VI.notifications.loadMore}
          </button>
        </div>
      )}
    </div>
  );
}
