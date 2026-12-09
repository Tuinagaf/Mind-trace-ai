"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BookOpen, Clock, ExternalLink, Sparkles, X } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChatAttachment {
  media_ref?: string;
  media_type?: string;
  filename?: string;
  size_bytes?: number;
  post_id?: string;
  id?: string;
  title?: string;
  category?: string;
  topic_code?: string;
  duration_minutes?: number;
  description?: string;
  excerpt?: string;
  url?: string;
}

interface ChatRichMessageContentProps {
  content: string;
  messageType?: string;
  attachment?: ChatAttachment | null;
  mediaUrl?: string | null;
  isMine?: boolean;
}

function resolveApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) return url;
  const base = (process.env.NEXT_PUBLIC_API_URL || "").replace(/\/$/, "");
  return `${base}${url.startsWith("/") ? url : `/${url}`}`;
}

export function ChatRichMessageContent({
  content,
  messageType = "text",
  attachment,
  mediaUrl,
  isMine = false,
}: ChatRichMessageContentProps) {
  const [lightboxOpen, setLightboxOpen] = useState(false);

  if (messageType === "image" && mediaUrl) {
    const fullUrl = resolveApiUrl(mediaUrl);
    return (
      <div className="space-y-2">
        <button
          type="button"
          onClick={() => setLightboxOpen(true)}
          className="block rounded-xl overflow-hidden border border-white/20 focus:outline-none"
          aria-label="Xem ảnh phóng to"
        >
          <img
            src={fullUrl}
            alt={attachment?.filename || "Hình ảnh đính kèm"}
            className="max-h-64 max-w-full rounded-xl object-cover hover:opacity-95 transition-opacity"
          />
        </button>
        {content && content !== "Đã gửi một hình ảnh" && (
          <p className="whitespace-pre-wrap break-words text-sm">{content}</p>
        )}
        {lightboxOpen && (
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
              src={fullUrl}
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
    const fullUrl = resolveApiUrl(mediaUrl);
    return (
      <div className="space-y-2">
        <video
          src={fullUrl}
          controls
          playsInline
          className="max-h-64 w-full rounded-xl bg-black border border-white/15"
        />
        {content && content !== "Đã gửi một video" && (
          <p className="whitespace-pre-wrap break-words text-sm">{content}</p>
        )}
      </div>
    );
  }

  if (messageType === "share_exercise" && attachment) {
    const href = attachment.url || "/wellness-plan";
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
          {attachment.description && (
            <p className="text-xs opacity-85 line-clamp-2 leading-relaxed">{attachment.description}</p>
          )}
          <span className="inline-flex items-center gap-1 text-[11px] font-bold pt-1 underline">
            <span>Mở bài tập</span>
            <ExternalLink className="w-3 h-3" />
          </span>
        </Link>
      </div>
    );
  }

  if (messageType === "share_post" && attachment) {
    const href = attachment.url || (attachment.post_id ? `/community/${attachment.post_id}` : "/community");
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
