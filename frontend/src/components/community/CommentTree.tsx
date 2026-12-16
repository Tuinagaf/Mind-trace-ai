"use client";

import React, { useState } from "react";
import { CornerDownRight, Send } from "lucide-react";
import { cn, formatDateVi } from "@/lib/utils";
import {
  canReplyAtDepth,
  type CommunityCommentNode,
} from "@/components/community/communityUtils";
import { COPY_VI } from "../../../../shared/copy/vi";

interface CommentTreeProps {
  comments: CommunityCommentNode[];
  onReply: (parentId: string, content: string) => Promise<void> | void;
  disabled?: boolean;
}

function getIndentClass(depth: number): string {
  if (depth <= 0) return "ml-0";
  if (depth === 1) return "ml-3 sm:ml-6 border-l-2 border-border pl-2.5 sm:pl-3";
  return "ml-5 sm:ml-12 border-l-2 border-border pl-2.5 sm:pl-3";
}

export function CommentTree({ comments, onReply, disabled = false }: CommentTreeProps) {
  const [replyingToId, setReplyingToId] = useState<string | null>(null);
  const [replyText, setReplyText] = useState("");
  const [isSending, setIsSending] = useState(false);

  // Sắp xếp theo cây cha-con (depth 0 -> 1 -> 2)
  const childrenByParent = new Map<string | null, CommunityCommentNode[]>();
  for (const c of comments) {
    const key = c.parent_id ?? null;
    const list = childrenByParent.get(key) ?? [];
    list.push(c);
    childrenByParent.set(key, list);
  }

  const ordered: CommunityCommentNode[] = [];
  const visited = new Set<string>();

  const walk = (parentId: string | null) => {
    const list = childrenByParent.get(parentId) ?? [];
    for (const item of list) {
      if (visited.has(item.id)) continue;
      visited.add(item.id);
      ordered.push(item);
      walk(item.id);
    }
  };
  walk(null);
  for (const c of comments) {
    if (!visited.has(c.id)) ordered.push(c);
  }

  const handleSubmitReply = async (parentId: string) => {
    const trimmed = replyText.trim();
    if (!trimmed || isSending) return;
    setIsSending(true);
    try {
      await onReply(parentId, trimmed);
      setReplyText("");
      setReplyingToId(null);
    } finally {
      setIsSending(false);
    }
  };

  if (ordered.length === 0) {
    return (
      <p className="text-xs text-ink-muted py-3">{COPY_VI.community.s25}</p>
    );
  }

  return (
    <div className="space-y-3">
      {ordered.map((node) => {
        const allowReply = !disabled && canReplyAtDepth(node.depth);
        const isReplying = replyingToId === node.id;
        return (
          <div key={node.id} className={cn("space-y-2", getIndentClass(node.depth))}>
            <div className="p-3 rounded-xl bg-surface-muted border border-border space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-ink">{node.author_label}</span>
                <span className="text-[11px] text-ink-muted">{formatDateVi(node.created_at)}</span>
              </div>
              <p className="text-xs text-ink leading-relaxed whitespace-pre-wrap break-words">{node.content}</p>
              {allowReply && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setReplyingToId(isReplying ? null : node.id)}
                    className="inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                  >
                    <CornerDownRight className="w-3 h-3" />
                    <span>{COPY_VI.community.replyBtn}</span>
                  </button>
                </div>
              )}
            </div>

            {allowReply && isReplying && (
              <div className="flex items-center gap-2 ml-2 sm:ml-3">
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={COPY_VI.community.replyPlaceholder}
                  className="flex-1 min-w-0 bg-surface border border-border rounded-xl px-3 py-2 text-xs text-ink focus:outline-none focus:border-primary"
                />
                <button
                  type="button"
                  disabled={isSending || !replyText.trim()}
                  onClick={() => void handleSubmitReply(node.id)}
                  className="px-3 py-2 rounded-xl gradient-btn-primary text-xs font-semibold inline-flex items-center gap-1 shrink-0 disabled:opacity-50"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{COPY_VI.community.s27}</span>
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
