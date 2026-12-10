"use client";

import React from "react";
import { cn } from "@/lib/utils";

interface FormattedArticleBodyProps {
  content: string | null | undefined;
  className?: string;
  compact?: boolean;
}

function renderInlineFormatting(text: string, keyPrefix: string): React.ReactNode[] {
  // Parse **bold** and *italic* safely without dangerouslySetInnerHTML
  const nodes: React.ReactNode[] = [];
  const regex = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**") && token.length > 4) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${tokenIdx++}`} className="font-bold text-ink">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length > 2) {
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx++}`} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

function renderLinesWithBreaks(lines: string[], keyPrefix: string): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  lines.forEach((line, idx) => {
    if (idx > 0) {
      out.push(<br key={`${keyPrefix}-br-${idx}`} />);
    }
    out.push(
      <React.Fragment key={`${keyPrefix}-ln-${idx}`}>
        {renderInlineFormatting(line, `${keyPrefix}-ln-${idx}`)}
      </React.Fragment>
    );
  });
  return out;
}

export function FormattedArticleBody({
  content,
  className,
  compact = false,
}: FormattedArticleBodyProps) {
  const raw = (content || "").replace(/\r\n/g, "\n").trim();
  if (!raw) return null;

  const lines = raw.split("\n");
  const blocks: React.ReactNode[] = [];
  let i = 0;
  let blockKey = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    // Skip blank lines between blocks
    if (!trimmed) {
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push(
        <hr key={`blk-${blockKey++}`} className="my-3 border-t border-border/80" />
      );
      i += 1;
      continue;
    }

    // Headings (## or ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      blocks.push(
        <h3
          key={`blk-${blockKey++}`}
          className={cn(
            "font-bold text-ink tracking-tight break-words",
            level === 1
              ? compact
                ? "text-base mt-3"
                : "text-lg sm:text-xl mt-4"
              : level === 2
              ? compact
                ? "text-[15px] mt-2.5"
                : "text-base sm:text-lg mt-3.5"
              : "text-sm sm:text-base mt-2.5"
          )}
        >
          {renderInlineFormatting(headingText, `h-${blockKey}`)}
        </h3>
      );
      i += 1;
      continue;
    }

    // Blockquote (> ...)
    if (trimmed.startsWith(">")) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">")) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`blk-${blockKey++}`}
          className="border-l-4 border-primary/60 bg-[var(--surface-secondary)]/70 rounded-r-xl px-4 py-2.5 text-sm italic text-ink/90 leading-relaxed break-words"
        >
          {renderLinesWithBreaks(quoteLines, `q-${blockKey}`)}
        </blockquote>
      );
      continue;
    }

    // Unordered list (- , * , • )
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ul
          key={`blk-${blockKey++}`}
          className="list-disc pl-5 space-y-1.5 text-sm text-ink/90 leading-relaxed break-words"
        >
          {items.map((item, idx) => (
            <li key={`ul-${blockKey}-${idx}`}>
              {renderInlineFormatting(item, `ul-${blockKey}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list (1. , 2. )
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+[.)]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+[.)]\s+/, ""));
        i += 1;
      }
      blocks.push(
        <ol
          key={`blk-${blockKey++}`}
          className="list-decimal pl-5 space-y-1.5 text-sm text-ink/90 leading-relaxed break-words"
        >
          {items.map((item, idx) => (
            <li key={`ol-${blockKey}-${idx}`}>
              {renderInlineFormatting(item, `ol-${blockKey}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Regular paragraph (group consecutive non-empty plain lines)
    const paraLines: string[] = [];
    while (
      i < lines.length &&
      lines[i].trim() !== "" &&
      !/^(#{1,3})\s+/.test(lines[i].trim()) &&
      !lines[i].trim().startsWith(">") &&
      !/^[-*•]\s+/.test(lines[i].trim()) &&
      !/^\d+[.)]\s+/.test(lines[i].trim()) &&
      !/^(-{3,}|\*{3,}|_{3,})$/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push(
      <p
        key={`blk-${blockKey++}`}
        className="text-sm text-ink/90 leading-relaxed break-words"
      >
        {renderLinesWithBreaks(paraLines, `p-${blockKey}`)}
      </p>
    );
  }

  return (
    <div className={cn(compact ? "space-y-2.5" : "space-y-3.5", "min-w-0", className)}>
      {blocks}
    </div>
  );
}
