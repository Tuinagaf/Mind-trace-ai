"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { BookOpen, Clock, ExternalLink, ImageOff, Sparkles, Stethoscope, X } from "lucide-react";
import { apiClient } from "@/lib/apiClient";
import { cn } from "@/lib/utils";

export interface ChatAttachment {
  media_ref?: string;
  media_type?: string;
  filename?: string;
  size_bytes?: number;
  post_id?: string;
  id?: string;
  exercise_id?: string;
  title?: string;
  category?: string;
  topic_code?: string;
  duration_minutes?: number;
  description?: string;
  short_description?: string;
  excerpt?: string;
  expert_id?: string;
  professional_id?: string;
  full_name?: string;
  specialty?: string;
  hourly_rate?: string;
  avatar_url?: string | null;
  url?: string;
}

interface ChatRichMessageContentProps {
  content: string;
  messageType?: string;
  attachment?: ChatAttachment | null;
  mediaUrl?: string | null;
  isMine?: boolean;
}

function useAuthenticatedMediaUrl(mediaUrl?: string | null): {
  blobUrl: string | null;
  loading: boolean;
  failed: boolean;
} {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(Boolean(mediaUrl));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!mediaUrl) {
      setBlobUrl(null);
      setLoading(false);
      setFailed(false);
      return;
    }

    if (mediaUrl.startsWith("blob:") || mediaUrl.startsWith("data:")) {
      setBlobUrl(mediaUrl);
      setLoading(false);
      setFailed(false);
      return;
    }

    let cancelled = false;
    let createdObjectUrl: string | null = null;
    const controller = new AbortController();

    setLoading(true);
    setFailed(false);

    apiClient
      .fetchBlobUrl(mediaUrl, controller.signal)
      .then((objUrl) => {
        if (cancelled) {
          URL.revokeObjectURL(objUrl);
          return;
        }
        createdObjectUrl = objUrl;
        setBlobUrl(objUrl);
        setLoading(false);
      })
      .catch(() => {
        if (!cancelled) {
          setBlobUrl(null);
          setLoading(false);
          setFailed(true);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      if (createdObjectUrl) {
        URL.revokeObjectURL(createdObjectUrl);
      }
    };
  }, [mediaUrl]);

  return { blobUrl, loading, failed };
}

function safeInternalHref(raw: string | undefined | null, fallback: string): string {
  const s = (raw || "").trim();
  if (s.startsWith("/") && !s.startsWith("//") && !s.includes("\\")) {
    return s;
  }
  return fallback;
}

export function ChatRichMessageContent({
  content,
  messageType = "text",
  attachment,
  mediaUrl,
  isMine = false,
}: ChatRichMessageContentProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const isMedia = (messageType === "image" || messageType === "video") && Boolean(mediaUrl);
  const { blobUrl, loading, failed } = useAuthenticatedMediaUrl(isMedia ? mediaUrl : null);

  if (messageType === "image" && mediaUrl) {
    return (
      <div className="space-y-2">
        {loading ? (
          <div className="w-52 max-w-full h-36 rounded-xl bg-black/15 animate-pulse flex items-center justify-center text-xs opacity-75">
            Đang tải ảnh...
          </div>
        ) : failed || !blobUrl ? (
          <div className="w-52 max-w-full p-3 rounded-xl border border-white/20 bg-black/15 flex items-center gap-2 text-xs">
            <ImageOff className="w-4 h-4 shrink-0" />
            <span>Không thể hiển thị ảnh</span>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="block rounded-xl overflow-hidden border border-white/20 focus:outline-none"
            aria-label="Xem ảnh phóng to"
          >
            <img
              src={blobUrl}
              alt={attachment?.filename || "Hình ảnh đính kèm"}
              className="max-h-64 max-w-full rounded-xl object-cover hover:opacity-95 transition-opacity"
            />
          </button>
        )}

        {content && content !== "Đã gửi một hình ảnh" && (
          <p className="whitespace-pre-wrap break-words text-sm">{content}</p>
        )}

        {lightboxOpen && blobUrl && (
          <div
            role="dialog"
            aria-modal="true"
            className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
            onClick={() => setLightboxOpen(false)}
          >
            <button
              type="button"
              onClick={() => setLightboxOpen(false)}
              className="absolute top-4 right-4 w-10 h-10 rounded-full bg-white/15 text-white flex items-center justify-center hover:bg-white/25"
              aria-label="Đóng ảnh"
            >
              <X className="w-5 h-5" />
            </button>
            <img
              src={blobUrl}
              alt={attachment?.filename || "Hình ảnh đính kèm"}
              className="max-h-[85vh] max-w-[92vw] object-contain rounded-xl"
              onClick={(e) => e.stopPropagation()}
            />
          </div>
        )}
      </div>
    );
  }

  if (messageType === "video" && mediaUrl) {
    return (
      <div className="space-y-2">
        {loading ? (
          <div className="w-full max-w-[240px] h-40 rounded-xl bg-black/20 animate-pulse flex items-center justify-center text-xs opacity-75">
            Đang tải video...
          </div>
        ) : failed || !blobUrl ? (
          <div className="w-full max-w-[240px] p-3 rounded-xl border border-white/20 bg-black/15 flex items-center gap-2 text-xs">
            <ImageOff className="w-4 h-4 shrink-0" />
            <span>Không thể phát video</span>
          </div>
        ) : (
          <video
            src={blobUrl}
            controls
            playsInline
            preload="metadata"
            className="max-h-64 w-full min-w-[160px] max-w-full rounded-xl bg-black border border-white/15"
          />
        )}
        {content && content !== "Đã gửi một video" && (
          <p className="whitespace-pre-wrap break-words text-sm">{content}</p>
        )}
      </div>
    );
  }

  if (messageType === "share_exercise" && attachment) {
    const exId = (attachment.exercise_id || attachment.id || "").trim();
    const rawUrl = (attachment.url || "").trim();
    const computedExerciseHref =
      rawUrl.includes("exercise=")
        ? rawUrl
        : exId && /^[A-Za-z0-9_-]+$/.test(exId)
        ? `/wellness-plan?exercise=${encodeURIComponent(exId)}&tab=library`
        : rawUrl || "/wellness-plan?tab=library";
    const href = safeInternalHref(computedExerciseHref, "/wellness-plan?tab=library");
    const desc = attachment.short_description || attachment.description;
    return (
      <div className="space-y-2">
        {content && <p className="whitespace-pre-wrap break-words text-xs opacity-90">{content}</p>}
        <Link
          href={href}
          className={cn(
            "block rounded-xl p-3 border transition-colors space-y-1.5",
            isMine
              ? "bg-white/15 border-white/25 hover:bg-white/20 text-white"
              : "bg-[var(--surface-secondary)] border-border hover:border-primary/50 text-ink"
          )}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{attachment.category || "Bài tập tinh thần"}</span>
            </span>
            {attachment.duration_minutes && (
              <span className="inline-flex items-center gap-1 opacity-85">
                <Clock className="w-3 h-3" />
                <span>{attachment.duration_minutes} phút</span>
              </span>
            )}
          </div>
          <p className="text-sm font-bold leading-snug">{attachment.title || "Bài tập tự chăm sóc"}</p>
          {desc && (
            <p className="text-xs opacity-85 line-clamp-2 leading-relaxed">{desc}</p>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] font-bold pt-1 underline">
            <span>Mở bài tập</span>
            <ExternalLink className="w-3 h-3" />
          </span>
        </Link>
      </div>
    );
  }

  if (messageType === "share_expert" && attachment) {
    const expId = (attachment.expert_id || attachment.professional_id || "").trim();
    const fallbackExpertHref =
      expId && /^[A-Za-z0-9_-]+$/.test(expId)
        ? `/experts/${encodeURIComponent(expId)}`
        : "/experts";
    const href = safeInternalHref(attachment.url, fallbackExpertHref);
    return (
      <div className="space-y-2">
        {content && <p className="whitespace-pre-wrap break-words text-xs opacity-90">{content}</p>}
        <Link
          href={href}
          className={cn(
            "block rounded-xl p-3 border transition-colors space-y-1.5",
            isMine
              ? "bg-white/15 border-white/25 hover:bg-white/20 text-white"
              : "bg-[var(--surface-secondary)] border-border hover:border-primary/50 text-ink"
          )}
        >
          <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
            <span className="inline-flex items-center gap-1">
              <Stethoscope className="w-3.5 h-3.5" />
              <span>{attachment.title || "Chuyên gia tham vấn"}</span>
            </span>
            {attachment.hourly_rate && (
              <span className="opacity-85 shrink-0">{attachment.hourly_rate}</span>
            )}
          </div>
          <p className="text-sm font-bold leading-snug">{attachment.full_name || "Hồ sơ chuyên gia"}</p>
          {attachment.specialty && (
            <p className="text-xs opacity-85 line-clamp-2 leading-relaxed">{attachment.specialty}</p>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] font-bold pt-1 underline">
            <span>Xem hồ sơ chuyên gia</span>
            <ExternalLink className="w-3 h-3" />
          </span>
        </Link>
      </div>
    );
  }

  if (messageType === "share_post" && attachment) {
    const fallbackPostHref =
      attachment.post_id && /^[A-Za-z0-9_-]+$/.test(String(attachment.post_id))
        ? `/community/${attachment.post_id}`
        : "/community";
    const rawPostUrl = (attachment.url || "").trim();
    const resolvedPostUrl =
      rawPostUrl && rawPostUrl !== "/community" ? rawPostUrl : fallbackPostHref;
    const href = safeInternalHref(resolvedPostUrl, fallbackPostHref);
    return (
      <div className="space-y-2">
        {content && <p className="whitespace-pre-wrap break-words text-xs opacity-90">{content}</p>}
        <Link
          href={href}
          className={cn(
            "block rounded-xl p-3 border transition-colors space-y-1.5",
            isMine
              ? "bg-white/15 border-white/25 hover:bg-white/20 text-white"
              : "bg-[var(--surface-secondary)] border-border hover:border-primary/50 text-ink"
          )}
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold">
            <BookOpen className="w-3.5 h-3.5" />
            <span>
              {attachment.topic_code === "knowledge" ? "Bài viết #Kiến thức" : "Bài viết Cộng đồng"}
            </span>
          </div>
          <p className="text-sm font-bold leading-snug">{attachment.title || "Bài viết cộng đồng"}</p>
          {attachment.excerpt && (
            <p className="text-xs opacity-85 line-clamp-2 leading-relaxed">{attachment.excerpt}</p>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] font-bold pt-1 underline">
            <span>Đọc bài viết</span>
            <ExternalLink className="w-3 h-3" />
          </span>
        </Link>
      </div>
    );
  }

  return <p className="whitespace-pre-wrap break-words">{content}</p>;
}
