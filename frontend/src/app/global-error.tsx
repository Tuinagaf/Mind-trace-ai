"use client";

import React from "react";

export default function GlobalError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="vi">
      <body className="min-h-screen flex items-center justify-center px-4 py-12 bg-surface text-ink">
        <div className="max-w-md w-full rounded-2xl border border-border bg-surface-raised p-6 sm:p-8 text-center shadow-sm space-y-4">
          <h1 className="text-lg font-extrabold text-ink">
            Mind Trace AI gặp gián đoạn tạm thời
          </h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            Vui lòng bấm tải lại trang. Nếu sự cố tiếp diễn, hãy mở lại ứng dụng sau vài giây.
          </p>
          <div className="flex items-center justify-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => reset()}
              className="min-h-[42px] px-5 py-2 rounded-xl bg-primary text-white text-xs font-bold hover:opacity-95 transition-opacity"
            >
              Tải lại ứng dụng
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
