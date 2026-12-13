"use client";

import React from "react";
import { PhoneCall, ShieldAlert, X } from "lucide-react";
import { CRISIS_HOTLINE_VI } from "@/lib/utils";

interface CrisisAlertModalProps {
  isOpen: boolean;
  onClose: () => void;
  message?: string | null;
}

export function CrisisAlertModal({ isOpen, onClose, message }: CrisisAlertModalProps) {
  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Hỗ trợ khủng hoảng khẩn cấp"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
    >
      <div className="max-w-md w-full max-h-[90vh] overflow-y-auto rounded-2xl border border-red-500/60 bg-surface p-6 text-ink shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5 text-red-600 dark:text-red-400">
            <ShieldAlert className="w-6 h-6 shrink-0" />
            <h2 className="text-base font-bold">Bạn không đơn độc — Hãy liên hệ hỗ trợ ngay</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng hộp thoại"
            className="text-ink-muted hover:text-ink"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-ink leading-relaxed">
          {message ||
            "Hệ thống nhận thấy dấu hiệu bạn đang trải qua giai đoạn rất khó khăn. Xin hãy liên hệ ngay với chuyên gia hoặc tổng đài hỗ trợ 24/7."}
        </p>

        <div className="space-y-2 rounded-xl bg-surface-muted border border-red-500/30 p-4 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-ink">Tổng đài Hỗ trợ Tâm lý:</span>
            <a
              href={`tel:${CRISIS_HOTLINE_VI.phone.replace(/\s+/g, "")}`}
              className="inline-flex items-center gap-1.5 font-bold text-red-700 dark:text-red-300 hover:underline"
            >
              <PhoneCall className="w-4 h-4" />
              {CRISIS_HOTLINE_VI.phone}
            </a>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-ink">Cấp cứu Y tế:</span>
            <a
              href={`tel:${CRISIS_HOTLINE_VI.emergencyPhone}`}
              className="inline-flex items-center gap-1.5 font-bold text-red-700 dark:text-red-300 hover:underline"
            >
              <PhoneCall className="w-4 h-4" />
              {CRISIS_HOTLINE_VI.emergencyPhone}
            </a>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full rounded-xl bg-red-600 hover:bg-red-500 py-2.5 text-sm font-semibold text-white transition-colors"
        >
          Tôi đã ghi nhận thông tin hỗ trợ
        </button>
      </div>
    </div>
  );
}
