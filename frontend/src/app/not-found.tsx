import React from "react";
import Link from "next/link";
import { Compass, Home } from "lucide-react";

export default function NotFound() {
  return (
    <div className="min-h-[75vh] flex items-center justify-center px-4 py-12 bg-surface">
      <div className="max-w-md w-full rounded-2xl border border-border bg-surface-raised p-6 sm:p-8 text-center shadow-sm space-y-4">
        <div className="w-12 h-12 rounded-2xl bg-[var(--sage-soft)] text-primary mx-auto flex items-center justify-center">
          <Compass className="w-6 h-6" />
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-bold uppercase tracking-wider text-primary">404</p>
          <h1 className="text-lg font-extrabold text-ink">Không tìm thấy trang bạn yêu cầu</h1>
          <p className="text-xs text-ink-muted leading-relaxed">
            Liên kết có thể đã thay đổi hoặc không còn tồn tại trên Mind Trace AI.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
          <Link
            href="/dashboard"
            className="min-h-[42px] px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold inline-flex items-center gap-1.5 hover:opacity-95 transition-opacity"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Về Tổng quan</span>
          </Link>
          <Link
            href="/"
            className="min-h-[42px] px-4 py-2 rounded-xl border border-border bg-surface text-ink text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-surface-muted transition-colors"
          >
            <span>Trang giới thiệu</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
