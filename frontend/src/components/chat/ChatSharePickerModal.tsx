"use client";

import React, { useEffect, useState } from "react";
import { BookOpen, Clock, Search, Send, Sparkles, X } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { apiRequest } from "@/lib/apiClient";
import { cn } from "@/lib/utils";
import type { ChatAttachment } from "./ChatRichMessageContent";

interface ShareableExercise {
  id: string;
  title: string;
  category: string;
  duration_minutes: number;
  description: string;
  url: string;
}

interface ShareablePost {
  post_id: string;
  title: string;
  topic_code: string;
  excerpt: string;
  url: string;
}

interface ChatSharePickerModalProps {
  open: boolean;
  onClose: () => void;
  onShare: (messageType: "share_exercise" | "share_post", attachment: ChatAttachment) => Promise<void>;
}

export function ChatSharePickerModal({ open, onClose, onShare }: ChatSharePickerModalProps) {
  const [tab, setTab] = useState<"exercises" | "posts">("exercises");
  const [query, setQuery] = useState("");
  const [exercises, setExercises] = useState<ShareableExercise[]>([]);
  const [posts, setPosts] = useState<ShareablePost[]>([]);
  const [loading, setLoading] = useState(false);
  const [sendingId, setSendingId] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        const res = await apiRequest<{ exercises: ShareableExercise[]; posts: ShareablePost[] }>(
          `/api/v1/social/shareable-items?q=${encodeURIComponent(query.trim())}`
        );
        if (!active) return;
        setExercises(Array.isArray(res?.exercises) ? res.exercises : []);
        setPosts(Array.isArray(res?.posts) ? res.posts : []);
      } catch {
        if (!active) return;
        setExercises([]);
        setPosts([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    const timer = setTimeout(() => void load(), 180);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [open, query]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <Card
        className="w-full max-w-lg max-h-[82vh] flex flex-col p-5 space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div>
            <h3 className="text-base font-bold text-ink">Chia sẻ Bài tập hoặc Bài viết</h3>
            <p className="text-xs text-ink-muted">Gửi trực tiếp thẻ tương tác vào cuộc trò chuyện hiện tại.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-surface-muted text-ink-muted"
            aria-label="Đóng hộp chia sẻ"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("exercises")}
            className={cn(
              "flex-1 py-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors",
              tab === "exercises"
                ? "bg-[var(--sage-soft)] border-primary text-primary"
                : "bg-[var(--surface-secondary)] border-border text-ink-muted hover:text-ink"
            )}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Bài tập tinh thần ({exercises.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab("posts")}
            className={cn(
              "flex-1 py-2 rounded-xl text-xs font-semibold border inline-flex items-center justify-center gap-1.5 transition-colors",
              tab === "posts"
                ? "bg-[var(--sage-soft)] border-primary text-primary"
                : "bg-[var(--surface-secondary)] border-border text-ink-muted hover:text-ink"
            )}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Bài viết Cộng đồng ({posts.length})</span>
          </button>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm theo tiêu đề bài tập hoặc bài viết..."
            className="w-full rounded-xl border border-border bg-[var(--surface-secondary)] pl-9 pr-3 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1">
          {loading ? (
            <p className="text-xs text-ink-muted text-center py-6">Đang tải danh sách...</p>
          ) : tab === "exercises" ? (
            exercises.length === 0 ? (
              <p className="text-xs text-ink-muted text-center py-6">Không tìm thấy bài tập phù hợp.</p>
            ) : (
              exercises.map((ex) => (
                <div
                  key={ex.id}
                  className="rounded-2xl border border-border bg-[var(--surface-secondary)]/60 p-3.5 flex items-start justify-between gap-3"
                >
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] text-primary font-semibold">
                      <span>{ex.category}</span>
                      <span className="inline-flex items-center gap-0.5 text-ink-muted">
                        <Clock className="w-3 h-3" /> {ex.duration_minutes} phút
                      </span>
                    </div>
                    <p className="text-xs font-bold text-ink">{ex.title}</p>
                    <p className="text-[11px] text-ink-muted line-clamp-2">{ex.description}</p>
                  </div>
                  <button
                    type="button"
                    disabled={sendingId === ex.id}
                    onClick={async () => {
                      setSendingId(ex.id);
                      try {
                        await onShare("share_exercise", ex);
                        onClose();
                      } finally {
                        setSendingId(null);
                      }
                    }}
                    className="px-3 py-1.5 rounded-full gradient-btn-primary text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                  >
                    <Send className="w-3 h-3" />
                    <span>Gửi</span>
                  </button>
                </div>
              ))
            )
          ) : posts.length === 0 ? (
            <p className="text-xs text-ink-muted text-center py-6">Chưa có bài viết cộng đồng phù hợp.</p>
          ) : (
            posts.map((p) => (
              <div
                key={p.post_id}
                className="rounded-2xl border border-border bg-[var(--surface-secondary)]/60 p-3.5 flex items-start justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <span className="inline-block px-2 py-0.5 rounded-full bg-[var(--sage-soft)] text-primary text-[10px] font-bold">
                    {p.topic_code === "knowledge" ? "#Kiến thức" : `#${p.topic_code}`}
                  </span>
                  <p className="text-xs font-bold text-ink line-clamp-1">{p.title}</p>
                  <p className="text-[11px] text-ink-muted line-clamp-2">{p.excerpt}</p>
                </div>
                <button
                  type="button"
                  disabled={sendingId === p.post_id}
                  onClick={async () => {
                    setSendingId(p.post_id);
                    try {
                      await onShare("share_post", p);
                      onClose();
                    } finally {
                      setSendingId(null);
                    }
                  }}
                  className="px-3 py-1.5 rounded-full gradient-btn-primary text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-60"
                >
                  <Send className="w-3 h-3" />
                  <span>Gửi</span>
                </button>
              </div>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}
