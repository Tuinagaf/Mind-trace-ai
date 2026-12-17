"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Sparkles, RefreshCw, Crown, Lock, Loader2, Shuffle } from "lucide-react";
import { apiClient, ApiError } from "@/lib/apiClient";
import {
  TarotCardArtwork,
  TarotCardBackArtwork,
  TarotShuffleAnimation,
} from "@/components/tarot/TarotCardArtwork";
import { getOriginalTarotImageUrl } from "@/lib/tarotImages";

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

const FAN_ROWS: number[][] = [
  Array.from({ length: 16 }, (_, i) => i),
  Array.from({ length: 16 }, (_, i) => i + 16),
];

function getFanCardStyle(indexInRow: number, totalInRow: number): React.CSSProperties {
  const mid = (totalInRow - 1) / 2;
  const offset = indexInRow - mid;
  const rotateDeg = offset * 1.45;
  const arcLiftPx = offset * offset * 0.42;
  return {
    "--fan-y": `${arcLiftPx.toFixed(1)}px`,
    "--fan-rot": `${rotateDeg.toFixed(2)}deg`,
  } as React.CSSProperties;
}

export function DailyTarotExperience({ variant = "page" }: { variant?: "section" | "page" }) {
  const [status, setStatus] = useState<DailyTarotStatus | null>(null);
  const [card, setCard] = useState<DailyTarotCard | null>(null);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const [isFlipped, setIsFlipped] = useState(false);
  const [loading, setLoading] = useState(true);
  const [drawing, setDrawing] = useState(false);
  const [shuffling, setShuffling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lockRef = useRef(false);
  const shuffleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current);
    };
  }, []);

  const handleShuffleDeck = () => {
    if (drawing || shuffling) return;
    setShuffling(true);
    setSelectedIndex(null);
    if (shuffleTimerRef.current) clearTimeout(shuffleTimerRef.current);
    shuffleTimerRef.current = setTimeout(() => {
      setShuffling(false);
    }, 650);
  };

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
      const preloadUrl = getOriginalTarotImageUrl(res.card);
      if (preloadUrl && typeof window !== "undefined") {
        const img = new window.Image();
        img.referrerPolicy = "no-referrer";
        img.src = preloadUrl;
      }
      requestAnimationFrame(() => {
        requestAnimationFrame(() => setIsFlipped(true));
      });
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
              Hãy chạm để chọn 1 lá bài bạn thấy kết nối nhất
            </h2>
            <p className="text-xs text-ink-muted">
              Bộ bài được chọn lọc theo hướng trung lập, tích cực và nâng đỡ tinh thần — hoàn toàn không có lá tiêu cực.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleShuffleDeck}
              disabled={drawing || shuffling}
              className="min-h-[36px] px-3 py-1.5 rounded-xl bg-surface-muted border border-border text-xs font-semibold text-ink inline-flex items-center gap-1.5 hover:bg-surface-raised disabled:opacity-60 transition-colors motion-reduce:transition-none"
            >
              <Shuffle className="w-3.5 h-3.5 text-primary" />
              <span>{shuffling ? "Đang xào..." : "Xào bài"}</span>
            </button>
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

        {/* Shuffle Animation OR 2-Row Curved Fanned Interactive Deck (32 cards) */}
        {shuffling ? (
          <TarotShuffleAnimation />
        ) : (
        <div className="space-y-4 py-6 overflow-x-auto motion-safe:animate-in motion-safe:fade-in duration-200" data-testid="tarot-fanned-deck">
          {FAN_ROWS.map((rowSlots, rowIdx) => (
            <div
              key={rowIdx}
              className="flex items-center justify-center min-w-[540px] px-4 py-4"
            >
              {rowSlots.map((slotIdx, idxInRow) => {
                const isPicked = selectedIndex === slotIdx;
                return (
                  <button
                    key={slotIdx}
                    type="button"
                    disabled={drawing}
                    data-picked={isPicked ? "true" : "false"}
                    aria-label={`Chọn lá bài số ${slotIdx + 1}`}
                    onClick={() => handleDrawCard(slotIdx)}
                    style={getFanCardStyle(idxInRow, rowSlots.length)}
                    className={`tarot-fan-slot group relative w-16 h-24 sm:w-20 sm:h-32 rounded-xl flex-shrink-0 cursor-pointer focus:outline-none ${
                      idxInRow > 0 ? "-ml-8 sm:-ml-10" : ""
                    } ${isPicked ? "z-30" : "hover:z-20 focus-visible:z-20"}`}
                  >
                    <div
                      className={`tarot-fan-card-visual w-full h-full rounded-xl motion-reduce:transition-none motion-reduce:transform-none ${
                        isPicked
                          ? "ring-2 ring-accent shadow-lg"
                          : "group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-primary/60"
                      }`}
                    >
                      {drawing && isPicked ? (
                        <div className="w-full h-full rounded-xl bg-primary text-white flex flex-col items-center justify-center gap-1 border border-white/30">
                          <Loader2 className="w-5 h-5 animate-spin motion-reduce:animate-none" />
                          <span className="text-[10px] font-bold">Đang mở</span>
                        </div>
                      ) : (
                        <TarotCardBackArtwork compact className="rounded-xl" />
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          ))}
        </div>
        )}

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
                  onClick={() => handleDrawCard(Math.floor(Math.random() * 32))}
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
