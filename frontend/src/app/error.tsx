"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, Home, RotateCcw } from "lucide-react";

export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Keep lightweight console trace for debugging without leaking PII
    console.error("AppErrorBoundary caught:", error?.message || "Unexpected error");
  }, [error]);

  return (
    <div className="min-h-[70vh] flex items-center justify-center px-4 py-12 bg-surface">
      <div className="max-w-md w-full rounded-2xl border border-border bg-surface-raised p-6 sm:p-8 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--sage-soft)] text-primary mx-auto flex items-center justify-center">
          <AlertTriangle className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <h1 className="text-lg font-extrabold text-ink">
            Đã có sự cố tạm thời khi hiển thị trang này
          </h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            Dữ liệu của bạn vẫn an toàn. Bạn có thể thử tải lại khung này hoặc quay về trang chủ.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={() => reset()}
            className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Thử tải lại</span>
          </button>
          <Link
            href="/dashboard"
            className="min-h-[42px] px-4 py-2 rounded-xl border border-border bg-surface text-ink text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-surface-muted transition-colors"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Về trang chủ</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
