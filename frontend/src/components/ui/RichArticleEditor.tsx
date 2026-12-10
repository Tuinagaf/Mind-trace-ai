"use client";

import React, { useRef, useState } from "react";
import {
  Bold,
  CornerDownLeft,
  Eye,
  Heading2,
  Italic,
  List,
  ListOrdered,
  Minus,
  PenLine,
  Quote,
} from "lucide-react";
import { FormattedArticleBody } from "@/components/ui/FormattedArticleBody";
import { cn } from "@/lib/utils";

interface RichArticleEditorProps {
  value: string;
  onChange: (nextValue: string) => void;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  required?: boolean;
  id?: string;
  label?: string;
  hint?: string;
  className?: string;
}

export function RichArticleEditor({
  value,
  onChange,
  placeholder = "Viết nội dung của bạn... Có thể dùng thanh công cụ để tạo tiêu đề, danh sách, in đậm, cách đoạn.",
  rows = 6,
  maxLength,
  required = false,
  id,
  label,
  hint,
  className,
}: RichArticleEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const [mode, setMode] = useState<"write" | "preview">("write");

  const applyEdit = (
    transform: (
      text: string,
      start: number,
      end: number
    ) => { nextText: string; nextCursorStart: number; nextCursorEnd: number }
  ) => {
    setMode("write");
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const { nextText, nextCursorStart, nextCursorEnd } = transform(value, start, end);
    const bounded = maxLength ? nextText.slice(0, maxLength) : nextText;
    onChange(bounded);

    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      const s = Math.min(nextCursorStart, bounded.length);
      const e = Math.min(nextCursorEnd, bounded.length);
      target.setSelectionRange(s, e);
    });
  };

  const wrapSelection = (before: string, after: string, sample: string) => {
    applyEdit((text, start, end) => {
      const selected = text.slice(start, end) || sample;
      const inserted = `${before}${selected}${after}`;
      const nextText = `${text.slice(0, start)}${inserted}${text.slice(end)}`;
      return {
        nextText,
        nextCursorStart: start + before.length,
        nextCursorEnd: start + before.length + selected.length,
      };
    });
  };

  const prefixLines = (prefix: string, sample: string, numbered = false) => {
    applyEdit((text, start, end) => {
      const selected = text.slice(start, end);
      const needsLeadingNewline = start > 0 && text[start - 1] !== "\n";
      const lead = needsLeadingNewline ? "\n" : "";

      if (!selected) {
        const linePrefix = numbered ? "1. " : prefix;
        const inserted = `${lead}${linePrefix}${sample}`;
        const nextText = `${text.slice(0, start)}${inserted}${text.slice(end)}`;
        const cursorStart = start + lead.length + linePrefix.length;
        return {
          nextText,
          nextCursorStart: cursorStart,
          nextCursorEnd: cursorStart + sample.length,
        };
      }

      const formatted = selected
        .split("\n")
        .map((line, idx) => (numbered ? `${idx + 1}. ${line}` : `${prefix}${line}`))
        .join("\n");
      const inserted = `${lead}${formatted}`;
      const nextText = `${text.slice(0, start)}${inserted}${text.slice(end)}`;
      return {
        nextText,
        nextCursorStart: start + lead.length,
        nextCursorEnd: start + inserted.length,
      };
    });
  };

  const insertBlock = (snippet: string) => {
    applyEdit((text, start, end) => {
      const nextText = `${text.slice(0, start)}${snippet}${text.slice(end)}`;
      const pos = start + snippet.length;
      return { nextText, nextCursorStart: pos, nextCursorEnd: pos };
    });
  };

  const toolbarBtnClass =
    "inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold text-ink-muted hover:text-ink hover:bg-[var(--card)] border border-transparent hover:border-border transition-colors";

  return (
    <div className={cn("space-y-1.5 min-w-0", className)}>
      {(label || maxLength) && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {label ? (
            <label
              htmlFor={id}
              className="text-xs font-bold uppercase tracking-wider text-ink-muted"
            >
              {label}
            </label>
          ) : (
            <span />
          )}
          {maxLength ? (
            <span className="text-[11px] text-ink-muted">
              {value.length}/{maxLength}
            </span>
          ) : null}
        </div>
      )}

      <div className="rounded-2xl border border-border bg-[var(--surface-secondary)] overflow-hidden focus-within:border-primary focus-within:bg-[var(--card)] transition-colors">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-2 border-b border-border/80 bg-[var(--surface-secondary)]/90">
          <div className="flex flex-wrap items-center gap-1">
            <button
              type="button"
              onClick={() => prefixLines("## ", "Tiêu đề mục")}
              title="Tiêu đề mục (##)"
              className={toolbarBtnClass}
            >
              <Heading2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Tiêu đề</span>
            </button>
            <button
              type="button"
              onClick={() => wrapSelection("**", "**", "chữ in đậm")}
              title="In đậm (**chữ**)"
              className={toolbarBtnClass}
            >
              <Bold className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => wrapSelection("*", "*", "chữ in nghiêng")}
              title="In nghiêng (*chữ*)"
              className={toolbarBtnClass}
            >
              <Italic className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => prefixLines("- ", "Ý chính")}
              title="Danh sách gạch đầu dòng"
              className={toolbarBtnClass}
            >
              <List className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => prefixLines("1. ", "Bước thực hiện", true)}
              title="Danh sách đánh số"
              className={toolbarBtnClass}
            >
              <ListOrdered className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => prefixLines("> ", "Trích dẫn hoặc điểm nhấn")}
              title="Trích dẫn (>)"
              className={toolbarBtnClass}
            >
              <Quote className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertBlock("\n\n---\n\n")}
              title="Chèn đường kẻ phân tách đoạn"
              className={toolbarBtnClass}
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertBlock("\n\n")}
              title="Xuống dòng cách đoạn mới"
              className={toolbarBtnClass}
            >
              <CornerDownLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Cách đoạn</span>
            </button>
          </div>

          {/* Write / Preview Toggle */}
          <div className="inline-flex items-center rounded-xl border border-border bg-[var(--card)] p-0.5 shrink-0">
            <button
              type="button"
              onClick={() => setMode("write")}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors",
                mode === "write"
                  ? "bg-primary text-[var(--primary-foreground)]"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <PenLine className="w-3 h-3" />
              <span>Soạn thảo</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={cn(
                "inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors",
                mode === "preview"
                  ? "bg-primary text-[var(--primary-foreground)]"
                  : "text-ink-muted hover:text-ink"
              )}
            >
              <Eye className="w-3 h-3" />
              <span>Xem trước</span>
            </button>
          </div>
        </div>

        {/* Editor or Preview Area */}
        {mode === "write" ? (
          <textarea
            ref={textareaRef}
            id={id}
            rows={rows}
            value={value}
            maxLength={maxLength}
            required={required}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className="w-full bg-transparent px-4 py-3 text-sm text-ink placeholder:text-ink-muted/70 focus:outline-none resize-y leading-relaxed"
          />
        ) : (
          <div className="px-4 py-3.5 min-h-[140px] bg-[var(--card)]/70">
            {value.trim() ? (
              <FormattedArticleBody content={value} />
            ) : (
              <p className="text-xs text-ink-muted italic">
                Chưa có nội dung để xem trước. Chuyển sang tab Soạn thảo để nhập bài viết.
              </p>
            )}
          </div>
        )}
      </div>

      {hint && <p className="text-[11px] text-ink-muted">{hint}</p>}
    </div>
  );
}
