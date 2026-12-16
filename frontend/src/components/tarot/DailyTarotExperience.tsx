"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, RefreshCw, Crown, Lock, Loader2, Eye } from "lucide-react";
import { apiClient, ApiError } from "@/lib/apiClient";
import { TarotCardArtwork, TarotCardBackArtwork } from "@/components/tarot/TarotCardArtwork";

export interface DailyTarotCard {
  id: number;
  code?: string;
  name_en: string;
  name_vi: string;
  short_name_vi?: string;
  arcana_type?: string;
  suit?: string | null;
  rank_number?: number;
  rank_label?: string;
  element?: string;
  keywords: string[];
  meaning_upright: string;
  meaning_reversed?: string;
  is_reversed?: boolean;
  reflection_prompt: string;
  drawn_at?: string;
}

interface DailyTarotStatus {
  is_authenticated: boolean;
  is_vip: boolean;
  daily_limit: number | null;
  draws_used: number;
  remaining_draws: number | null;
  date_vn: string;
  last_card: DailyTarotCard | null;
  disclaimer: string;
}

interface DailyTarotDrawResponse extends DailyTarotStatus {
  card: DailyTarotCard;
}

const DECK_SLOTS = [0, 1, 2, 3, 4];

export function DailyTarotExperience({ variant = "page" }: { variant?: "section" | "page" }) {
  const [status, setStatus] = useState<DailyTarotStatus | null>(null);
  const [card, setCard] = useState<DailyTarotCard | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lockRef = useRef(false);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const data = await apiClient.get<DailyTarotStatus>("/api/v1/tarot/daily/status");
      setStatus(data);
      if (data.last_card) {
        setCard(data.last_card);
      }
    } catch {
      // Guest fallback if API unreachable in test
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatus();
  }, [loadStatus]);

  const handleDrawCard = async (slotIdx: number) => {
    if (lockRef.current || drawing) return;
    lockRef.current = true;
    setDrawing(true);
    setSelectedIndex(slotIdx);
    setIsFlipped(false);
    setError(null);
    try {
      const res = await apiClient.post<DailyTarotDrawResponse>("/api/v1/tarot/daily/draw");
      setStatus(res);
      setCard(res.card);
      setTimeout(() => setIsFlipped(true), 120);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Không thể rút lá bài lúc này. Vui lòng thử lại sau."
      );
    } finally {
      setDrawing(false);
      lockRef.current = false;
    }
  };

  const remainingText = status?.is_vip
    ? "VIP • Rút không giới hạn"
    : status?.remaining_draws !== null && status?.remaining_draws !== undefined
    ? `Còn ${status.remaining_draws}/${status.daily_limit ?? 3} lượt miễn phí hôm nay`
    : "3 lượt miễn phí mỗi ngày";

  return (
    <section
      className={variant === "section" ? "py-12" : "space-y-6"}
      data-testid="daily-tarot-experience"
    >
      <div className="astra-card p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-border pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-primary/15 text-primary text-[11px] font-semibold border border-primary/30">
              <Sparkles className="w-3.5 h-3.5" />
              <span>TAROT CHIÊM NGHIỆM 3D HÀNG NGÀY</span>
            </div>
            <h2 className="text-xl font-extrabold text-ink">
              Chọn một lá bài để lắng nghe thông điệp hôm nay
            </h2>
            <p className="text-xs text-ink-muted">
              Hít thở sâu, nghĩ về một điều bạn đang băn khoăn rồi chạm vào 1 trong 5 lá bài bên dưới.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <span className="px-3 py-1.5 rounded-xl bg-surface-muted border border-border text-xs font-semibold text-ink">
              {loading ? "Đang kiểm tra..." : remainingText}
            </span>
            {!status?.is_vip && (
              <Link
                href="/vip"
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-primary/15 text-primary border border-primary/30 text-xs font-semibold inline-flex items-center gap-1 hover:bg-primary hover:text-white transition-colors"
              >
                <Crown className="w-3.5 h-3.5" />
                <span>Mở VIP</span>
              </Link>
            )}
          </div>
        </div>

        {error && (
          <div className="p-3.5 rounded-xl bg-surface-muted border border-accent text-xs text-ink flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <Lock className="w-4 h-4 text-accent shrink-0" />
              <span className="break-words">{error}</span>
            </div>
            <Link href="/vip" className="text-primary font-semibold hover:underline shrink-0">
              Nâng cấp VIP
            </Link>
          </div>
        )}

        {/* 5-Card Fanned Interactive Deck */}
        <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4 py-4">
          {DECK_SLOTS.map((idx) => {
            const isPicked = selectedIndex === idx;
            const tiltClass =
              idx === 0
                ? "-rotate-6"
                : idx === 1
                ? "-rotate-3"
                : idx === 3
                ? "rotate-3"
                : idx === 4
                ? "rotate-6"
                : "";
            return (
              <button
                key={idx}
                type="button"
                disabled={drawing}
                onClick={() => handleDrawCard(idx)}
                className={`group relative w-24 h-36 sm:w-28 sm:h-44 rounded-2xl border-2 transition-all duration-300 motion-reduce:transition-none flex flex-col items-center justify-center overflow-hidden cursor-pointer ${tiltClass} ${
                  isPicked
                    ? "border-primary -translate-y-3 shadow-lg ring-2 ring-primary/35"
                    : "border-primary/40 hover:-translate-y-2.5 hover:border-primary"
                }`}
              >
                {drawing && isPicked ? (
                  <div className="w-full h-full bg-primary text-white flex flex-col items-center justify-center gap-2">
                    <Loader2 className="w-6 h-6 animate-spin" />
                    <span className="text-[11px] font-bold">Đang mở...</span>
                  </div>
                ) : (
                  <TarotCardBackArtwork label={`Lá #${idx + 1}`} className="border-0 rounded-none" />
                )}
              </button>
            );
          })}
        </div>

        {/* 3D Flip Revealed Card + Reflection Prompt */}
        {card && (
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-center pt-4 border-t border-border">
            <div className="md:col-span-4 flex justify-center">
              <div
                className={`tarot-card-3d w-52 h-80 cursor-pointer ${isFlipped ? "tarot-flipped" : ""}`}
                onClick={() => setIsFlipped((v) => !v)}
              >
                <div className="tarot-card-inner w-full h-full">
                  <div className="tarot-card-face">
                    <TarotCardBackArtwork label="Chạm để lật lá bài" />
                  </div>
                  <div className="tarot-card-face tarot-card-back">
                    <TarotCardArtwork card={card} />
                  </div>
                </div>
              </div>
            </div>

            <div className="md:col-span-8 space-y-4">
              <div className="space-y-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-lg font-extrabold text-ink">{card.name_vi}</h3>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${
                      card.is_reversed
                        ? "bg-amber-500/15 border-amber-500/40 text-amber-700 dark:text-amber-300"
                        : "bg-primary/15 border-primary/30 text-primary"
                    }`}
                  >
                    {card.is_reversed ? "Lá ngược • Nhìn lại bên trong" : "Lá xuôi • Năng lượng mở"}
                  </span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {card.keywords.map((kw) => (
                    <span
                      key={kw}
                      className="px-2.5 py-0.5 rounded-full text-[11px] bg-surface-muted border border-border text-ink-muted font-medium"
                    >
                      {kw}
                    </span>
                  ))}
                </div>
                <p className="text-sm text-ink leading-relaxed">
                  {card.is_reversed && card.meaning_reversed
                    ? card.meaning_reversed
                    : card.meaning_upright}
                </p>
              </div>
              <div className="p-4 rounded-xl bg-surface-muted border border-primary/30 space-y-1">
                <p className="text-xs font-bold text-primary">Câu hỏi chiêm nghiệm dành cho bạn:</p>
                <p className="text-sm font-medium text-ink">{card.reflection_prompt}</p>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={drawing}
                  onClick={() => handleDrawCard(Math.floor(Math.random() * 5))}
                  className="min-h-[40px] px-4 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-60"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Rút lá bài khác</span>
                </button>
                <p className="text-[11px] text-ink-muted">
                  {status?.disclaimer || "Chỉ mang tính giải trí và chiêm nghiệm cá nhân, không thay thế chuyên gia."}
                </p>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
