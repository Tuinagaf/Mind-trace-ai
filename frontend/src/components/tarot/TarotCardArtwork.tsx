"use client";

import React, { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { getOriginalTarotImageUrl } from "@/lib/tarotImages";

export interface TarotArtworkCardData {
  id?: number;
  code?: string;
  name_en?: string;
  name_vi?: string;
  short_name_vi?: string;
  nameEn?: string;
  nameVi?: string;
  arcana_type?: string;
  arcana?: string;
  suit?: string | null;
  rank_number?: number;
  number?: number;
  rank_label?: string;
  element?: string;
  is_reversed?: boolean;
  isReversed?: boolean;
}

const ROMAN_NUMERALS = [
  "0", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X",
  "XI", "XII", "XIII", "XIV", "XV", "XVI", "XVII", "XVIII", "XIX", "XX", "XXI",
];

type SuitKey = "CUPS" | "WANDS" | "SWORDS" | "PENTACLES";

function normalizeSuit(raw?: string | null, code?: string): SuitKey | null {
  const s = (raw || "").toUpperCase();
  if (s === "CUPS" || s === "WANDS" || s === "SWORDS" || s === "PENTACLES") return s;
  const c = (code || "").toLowerCase();
  if (c.includes("cups")) return "CUPS";
  if (c.includes("wands")) return "WANDS";
  if (c.includes("swords")) return "SWORDS";
  if (c.includes("pentacles")) return "PENTACLES";
  return null;
}

function getSuitPalette(suit: SuitKey | null, element?: string) {
  if (suit === "CUPS" || element === "Nước") {
    return {
      accent: "#3B82A6",
      soft: "#E2F1F8",
      gold: "#C98A6B",
      ink: "#1E3A4C",
    };
  }
  if (suit === "WANDS" || element === "Lửa") {
    return {
      accent: "#C97A4B",
      soft: "#FAEDE4",
      gold: "#D49B54",
      ink: "#4A2C1D",
    };
  }
  if (suit === "SWORDS" || element === "Khí") {
    return {
      accent: "#5A739A",
      soft: "#EBF0F7",
      gold: "#8CA6C9",
      ink: "#25344A",
    };
  }
  return {
    accent: "#326F65",
    soft: "#E4F1EC",
    gold: "#B89356",
    ink: "#1F3B36",
  };
}

const PIP_LAYOUTS: Record<number, Array<[number, number]>> = {
  1: [[110, 158]],
  2: [[110, 120], [110, 196]],
  3: [[110, 108], [82, 190], [138, 190]],
  4: [[80, 120], [140, 120], [80, 194], [140, 194]],
  5: [[78, 114], [142, 114], [110, 158], [78, 202], [142, 202]],
  6: [[78, 112], [142, 112], [78, 158], [142, 158], [78, 204], [142, 204]],
  7: [[78, 106], [142, 106], [110, 134], [78, 166], [142, 166], [78, 208], [142, 208]],
  8: [[78, 102], [142, 102], [78, 140], [142, 140], [78, 178], [142, 178], [78, 214], [142, 214]],
  9: [
    [72, 108], [110, 108], [148, 108],
    [72, 158], [110, 158], [148, 158],
    [72, 208], [110, 208], [148, 208],
  ],
  10: [
    [110, 96],
    [76, 126], [144, 126],
    [76, 160], [110, 160], [144, 160],
    [76, 194], [144, 194],
    [90, 224], [130, 224],
  ],
};

function SuitGlyph({
  suit,
  cx,
  cy,
  scale = 1,
  accent,
  gold,
}: {
  suit: SuitKey;
  cx: number;
  cy: number;
  scale?: number;
  accent: string;
  gold: string;
}) {
  return (
    <g transform={`translate(${cx}, ${cy}) scale(${scale})`}>
      {suit === "CUPS" && (
        <g>
          <path
            d="M-12,-14 C-12,-2 -8,4 0,6 C8,4 12,-2 12,-14 Z"
            fill={accent}
            fillOpacity={0.18}
            stroke={accent}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <line x1={0} y1={6} x2={0} y2={15} stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
          <path d="M-8,15 L8,15" stroke={gold} strokeWidth={2.4} strokeLinecap="round" />
          <path d="M-7,-10 Q0,-6 7,-10" fill="none" stroke={gold} strokeWidth={1.3} />
        </g>
      )}
      {suit === "WANDS" && (
        <g>
          <line x1={0} y1={16} x2={0} y2={-11} stroke={accent} strokeWidth={3} strokeLinecap="round" />
          <path d="M0,-16 C4,-11 3,-6 0,-4 C-3,-6 -4,-11 0,-16 Z" fill={gold} stroke={accent} strokeWidth={1.3} />
          <path d="M0,2 C6,-2 9,1 7,5 C4,6 1,4 0,2 Z" fill={accent} fillOpacity={0.35} />
          <path d="M0,-4 C-6,-8 -9,-5 -7,-1 C-4,0 -1,-2 0,-4 Z" fill={accent} fillOpacity={0.35} />
        </g>
      )}
      {suit === "SWORDS" && (
        <g>
          <line x1={0} y1={-17} x2={0} y2={15} stroke={accent} strokeWidth={2.3} strokeLinecap="round" />
          <polygon points="0,-19 -3.5,-11 3.5,-11" fill={accent} />
          <path d="M-10,6 Q0,10 10,6" fill="none" stroke={gold} strokeWidth={2.2} strokeLinecap="round" />
          <circle cx={0} cy={15} r={2.4} fill={gold} />
        </g>
      )}
      {suit === "PENTACLES" && (
        <g>
          <circle cx={0} cy={0} r={14} fill={gold} fillOpacity={0.16} stroke={accent} strokeWidth={2} />
          <polygon
            points="0,-10 2.9,-3.2 10,-3.2 4.3,1.2 6.4,8.2 0,4 -6.4,8.2 -4.3,1.2 -10,-3.2 -2.9,-3.2"
            fill="none"
            stroke={gold}
            strokeWidth={1.6}
            strokeLinejoin="round"
          />
        </g>
      )}
    </g>
  );
}

function MajorEmblem({
  rank,
  accent,
  gold,
}: {
  rank: number;
  accent: string;
  gold: string;
}) {
  switch (rank) {
    case 0: // The Fool — sunrise over mountain cliff & open wing
      return (
        <g>
          <circle cx={146} cy={104} r={18} fill={gold} fillOpacity={0.28} stroke={gold} strokeWidth={2} />
          <path d="M44,218 L92,148 L128,184 L176,218 Z" fill={accent} fillOpacity={0.15} stroke={accent} strokeWidth={2.2} strokeLinejoin="round" />
          <path d="M84,122 Q110,96 136,118" fill="none" stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
          <circle cx={110} cy={112} r={5} fill={gold} />
        </g>
      );
    case 1: // The Magician — Infinity lemniscate & 4 elements
      return (
        <g>
          <path d="M82,110 C82,96 102,96 110,110 C118,124 138,124 138,110 C138,96 118,96 110,110 C102,124 82,124 82,110 Z" fill="none" stroke={gold} strokeWidth={2.6} />
          <line x1={110} y1={134} x2={110} y2={204} stroke={accent} strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={72} cy={168} r={12} fill={accent} fillOpacity={0.14} stroke={accent} strokeWidth={1.8} />
          <circle cx={148} cy={168} r={12} fill={gold} fillOpacity={0.18} stroke={gold} strokeWidth={1.8} />
          <polygon points="110,130 105,140 115,140" fill={gold} />
        </g>
      );
    case 2: // High Priestess — Twin pillars + crescent moon
      return (
        <g>
          <rect x={60} y={108} width={16} height={106} rx={3} fill={accent} fillOpacity={0.2} stroke={accent} strokeWidth={2} />
          <rect x={144} y={108} width={16} height={106} rx={3} fill={gold} fillOpacity={0.2} stroke={gold} strokeWidth={2} />
          <circle cx={110} cy={150} r={22} fill={accent} fillOpacity={0.12} stroke={accent} strokeWidth={2} />
          <path d="M96,192 A18,18 0 0,0 124,192 A13,13 0 0,1 96,192 Z" fill={gold} />
        </g>
      );
    case 3: // Empress — Venus botanical crest & wheat
      return (
        <g>
          <circle cx={110} cy={142} r={26} fill={gold} fillOpacity={0.16} stroke={accent} strokeWidth={2.4} />
          <line x1={110} y1={168} x2={110} y2={212} stroke={accent} strokeWidth={2.4} />
          <line x1={94} y1={190} x2={126} y2={190} stroke={accent} strokeWidth={2.4} strokeLinecap="round" />
          <path d="M74,114 L82,102 L94,110 L110,94 L126,110 L138,102 L146,114" fill="none" stroke={gold} strokeWidth={2.2} strokeLinejoin="round" />
        </g>
      );
    case 4: // Emperor — Crowned geometric throne & solar orb
      return (
        <g>
          <rect x={68} y={128} width={84} height={84} rx={8} fill={accent} fillOpacity={0.13} stroke={accent} strokeWidth={2.2} />
          <circle cx={110} cy={156} r={18} fill={gold} fillOpacity={0.25} stroke={gold} strokeWidth={2} />
          <line x1={110} y1={174} x2={110} y2={202} stroke={accent} strokeWidth={2.6} />
          <line x1={98} y1={186} x2={122} y2={186} stroke={accent} strokeWidth={2.4} />
        </g>
      );
    case 5: // Hierophant — Crossed keys & sanctuary arch
      return (
        <g>
          <path d="M64,212 L64,140 A46,46 0 0,1 156,140 L156,212" fill="none" stroke={accent} strokeWidth={2.2} />
          <line x1={84} y1={188} x2={136} y2={136} stroke={gold} strokeWidth={2.6} strokeLinecap="round" />
          <line x1={136} y1={188} x2={84} y2={136} stroke={accent} strokeWidth={2.6} strokeLinecap="round" />
          <circle cx={84} cy={136} r={9} fill={accent} fillOpacity={0.2} stroke={accent} strokeWidth={2} />
          <circle cx={136} cy={136} r={9} fill={gold} fillOpacity={0.2} stroke={gold} strokeWidth={2} />
        </g>
      );
    case 6: // Lovers — Radiant sun above twin intertwined circles
      return (
        <g>
          <circle cx={110} cy={112} r={18} fill={gold} fillOpacity={0.3} stroke={gold} strokeWidth={2} />
          <circle cx={92} cy={170} r={28} fill={accent} fillOpacity={0.14} stroke={accent} strokeWidth={2.2} />
          <circle cx={128} cy={170} r={28} fill={gold} fillOpacity={0.14} stroke={gold} strokeWidth={2.2} />
        </g>
      );
    case 7: // Chariot — Star canopy & winged wheel
      return (
        <g>
          <path d="M58,128 L110,98 L162,128" fill="none" stroke={gold} strokeWidth={2.2} />
          <circle cx={110} cy={170} r={26} fill={accent} fillOpacity={0.14} stroke={accent} strokeWidth={2.4} />
          <circle cx={110} cy={170} r={8} fill={gold} />
          <path d="M56,168 Q74,154 84,168 M164,168 Q146,154 136,168" fill="none" stroke={gold} strokeWidth={2.2} strokeLinecap="round" />
        </g>
      );
    case 8: // Strength — Infinity above radiant solar mandala
      return (
        <g>
          <path d="M84,110 C84,96 102,96 110,110 C118,124 136,124 136,110 C136,96 118,96 110,110 C102,124 84,124 84,110 Z" fill="none" stroke={gold} strokeWidth={2.5} />
          <circle cx={110} cy={168} r={30} fill={accent} fillOpacity={0.14} stroke={accent} strokeWidth={2.2} />
          <path d="M96,174 Q110,192 124,174 Q110,152 96,174 Z" fill={gold} fillOpacity={0.35} stroke={gold} strokeWidth={1.8} />
        </g>
      );
    case 9: // Hermit — Glowing lantern holding 6-point star
      return (
        <g>
          <path d="M110,98 L110,122" stroke={accent} strokeWidth={2.4} />
          <polygon points="86,124 134,124 142,192 78,192" fill={gold} fillOpacity={0.16} stroke={accent} strokeWidth={2.2} strokeLinejoin="round" />
          <polygon points="110,138 122,164 98,164" fill="none" stroke={gold} strokeWidth={2} />
          <polygon points="110,174 122,148 98,148" fill="none" stroke={gold} strokeWidth={2} />
        </g>
      );
    case 10: // Wheel of Fortune — 8-spoke wheel
      return (
        <g>
          <circle cx={110} cy={158} r={44} fill={accent} fillOpacity={0.12} stroke={accent} strokeWidth={2.4} />
          <circle cx={110} cy={158} r={14} fill={gold} fillOpacity={0.28} stroke={gold} strokeWidth={2} />
          {[0, 45, 90, 135].map((deg) => (
            <line
              key={deg}
              x1={110}
              y1={114}
              x2={110}
              y2={202}
              stroke={accent}
              strokeWidth={1.8}
              transform={`rotate(${deg} 110 158)`}
            />
          ))}
        </g>
      );
    case 11: // Justice — Balanced scales & upright sword
      return (
        <g>
          <line x1={110} y1={102} x2={110} y2={212} stroke={accent} strokeWidth={2.6} strokeLinecap="round" />
          <line x1={68} y1={134} x2={152} y2={134} stroke={gold} strokeWidth={2.6} strokeLinecap="round" />
          <path d="M60,172 Q72,188 84,172 Z" fill={gold} fillOpacity={0.28} stroke={gold} strokeWidth={1.8} />
          <path d="M136,172 Q148,188 160,172 Z" fill={gold} fillOpacity={0.28} stroke={gold} strokeWidth={1.8} />
          <line x1={72} y1={134} x2={64} y2={172} stroke={accent} strokeWidth={1.4} />
          <line x1={72} y1={134} x2={80} y2={172} stroke={accent} strokeWidth={1.4} />
          <line x1={148} y1={134} x2={140} y2={172} stroke={accent} strokeWidth={1.4} />
          <line x1={148} y1={134} x2={156} y2={172} stroke={accent} strokeWidth={1.4} />
        </g>
      );
    case 12: // Hanged Man — Living arch & luminous inverted halo
      return (
        <g>
          <line x1={62} y1={114} x2={158} y2={114} stroke={accent} strokeWidth={3} strokeLinecap="round" />
          <line x1={110} y1={114} x2={110} y2={176} stroke={accent} strokeWidth={2.2} />
          <circle cx={110} cy={190} r={22} fill={gold} fillOpacity={0.24} stroke={gold} strokeWidth={2.2} strokeDasharray="4 3" />
          <circle cx={110} cy={190} r={9} fill={accent} fillOpacity={0.2} stroke={accent} strokeWidth={2} />
        </g>
      );
    case 13: // Death — Sunrise of renewal over calm horizon + 5-petal white rose
      return (
        <g>
          <path d="M52,188 L168,188" stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
          <path d="M74,188 A36,36 0 0,1 146,188" fill={gold} fillOpacity={0.28} stroke={gold} strokeWidth={2.2} />
          <circle cx={110} cy={124} r={18} fill={accent} fillOpacity={0.14} stroke={accent} strokeWidth={2} />
          <circle cx={110} cy={124} r={6} fill={gold} />
        </g>
      );
    case 14: // Temperance — Flowing balance stream between two chalices
      return (
        <g>
          <SuitGlyph suit="CUPS" cx={76} cy={136} scale={0.95} accent={accent} gold={gold} />
          <SuitGlyph suit="CUPS" cx={144} cy={184} scale={0.95} accent={accent} gold={gold} />
          <path d="M84,132 C104,132 116,186 136,180" fill="none" stroke={gold} strokeWidth={2.6} strokeLinecap="round" />
          <polygon points="110,98 122,120 98,120" fill="none" stroke={accent} strokeWidth={2} />
        </g>
      );
    case 15: // Devil — Open/releasing link & steady torch flame
      return (
        <g>
          <circle cx={88} cy={180} r={18} fill="none" stroke={accent} strokeWidth={2.4} strokeDasharray="24 8" />
          <circle cx={132} cy={180} r={18} fill="none" stroke={accent} strokeWidth={2.4} strokeDasharray="24 8" />
          <path d="M110,104 C122,122 120,140 110,148 C100,140 98,122 110,104 Z" fill={gold} fillOpacity={0.35} stroke={gold} strokeWidth={2} />
        </g>
      );
    case 16: // Tower — Stone spire & clearing lightning arc
      return (
        <g>
          <rect x={88} y={136} width={44} height={76} rx={4} fill={accent} fillOpacity={0.16} stroke={accent} strokeWidth={2.2} />
          <path d="M84,136 L94,122 L110,130 L126,122 L136,136" fill="none" stroke={gold} strokeWidth={2.2} strokeLinejoin="round" />
          <path d="M148,96 L116,126 L130,130 L102,160" fill="none" stroke={gold} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
        </g>
      );
    case 17: // Star — 8-point guiding star & serene waves
      return (
        <g>
          <polygon
            points="110,100 116,126 142,132 116,138 110,164 104,138 78,132 104,126"
            fill={gold}
            fillOpacity={0.32}
            stroke={gold}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <circle cx={68} cy={118} r={3} fill={accent} />
          <circle cx={152} cy={118} r={3} fill={accent} />
          <path d="M56,190 Q82,178 110,190 T164,190" fill="none" stroke={accent} strokeWidth={2.2} strokeLinecap="round" />
          <path d="M64,204 Q88,194 110,204 T156,204" fill="none" stroke={accent} strokeWidth={1.8} strokeLinecap="round" />
        </g>
      );
    case 18: // Moon — Crescent moon, twin towers & quiet path
      return (
        <g>
          <circle cx={110} cy={126} r={24} fill={gold} fillOpacity={0.24} stroke={gold} strokeWidth={2} />
          <path d="M104,108 A18,18 0 0,0 104,144 A14,18 0 0,1 104,108 Z" fill={accent} fillOpacity={0.3} />
          <rect x={58} y={154} width={18} height={54} rx={2} fill={accent} fillOpacity={0.18} stroke={accent} strokeWidth={2} />
          <rect x={144} y={154} width={18} height={54} rx={2} fill={accent} fillOpacity={0.18} stroke={accent} strokeWidth={2} />
          <path d="M104,212 Q110,180 116,212" fill="none" stroke={gold} strokeWidth={2.2} />
        </g>
      );
    case 19: // Sun — 12-ray radiant solar mandala
      return (
        <g>
          <circle cx={110} cy={156} r={26} fill={gold} fillOpacity={0.35} stroke={gold} strokeWidth={2.4} />
          {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg) => (
            <line
              key={deg}
              x1={110}
              y1={112}
              x2={110}
              y2={122}
              stroke={accent}
              strokeWidth={2.2}
              strokeLinecap="round"
              transform={`rotate(${deg} 110 156)`}
            />
          ))}
        </g>
      );
    case 20: // Judgement — Awakening wings & concentric resonance waves
      return (
        <g>
          <path d="M56,144 Q82,118 110,148 Q138,118 164,144" fill="none" stroke={accent} strokeWidth={2.4} strokeLinecap="round" />
          <circle cx={110} cy={170} r={14} fill={gold} fillOpacity={0.28} stroke={gold} strokeWidth={2} />
          <circle cx={110} cy={170} r={28} fill="none" stroke={accent} strokeWidth={1.6} strokeDasharray="5 4" />
        </g>
      );
    default: // 21 The World — Botanical oval laurel wreath & 4 corner stars
      return (
        <g>
          <ellipse cx={110} cy={158} rx={36} ry={52} fill={accent} fillOpacity={0.12} stroke={accent} strokeWidth={2.4} />
          <polygon
            points="110,132 115,152 135,158 115,164 110,184 105,164 85,158 105,152"
            fill={gold}
            fillOpacity={0.35}
            stroke={gold}
            strokeWidth={1.8}
          />
          <circle cx={62} cy={106} r={3.5} fill={gold} />
          <circle cx={158} cy={106} r={3.5} fill={gold} />
          <circle cx={62} cy={210} r={3.5} fill={gold} />
          <circle cx={158} cy={210} r={3.5} fill={gold} />
        </g>
      );
  }
}

export function TarotCardBackArtwork({
  className,
  label = "Chạm để lật lá bài",
  compact = false,
  showBrandText = false,
  highlighted = false,
}: {
  className?: string;
  label?: string;
  compact?: boolean;
  showBrandText?: boolean;
  highlighted?: boolean;
}) {
  return (
    <div
      className={cn(
        "relative w-full h-full rounded-2xl overflow-hidden bg-gradient-to-b from-primary via-primary to-sage-800 flex flex-col items-center justify-center select-none border",
        compact ? "shadow-sm" : "shadow-md",
        highlighted ? "border-accent/80" : "border-white/20",
        className
      )}
    >
      {/* Clean thin inner frame matching classic card back */}
      <div
        className={cn(
          "absolute inset-1.5 rounded-xl border pointer-events-none",
          highlighted ? "border-accent/55" : "border-white/25"
        )}
      />

      {/* Centered Mind Trace AI Brand Logo Medallion */}
      <div
        className={cn(
          "relative z-10 rounded-full bg-canvas border border-white/70 shadow-sm flex items-center justify-center overflow-hidden",
          compact ? "w-10 h-10 sm:w-12 sm:h-12 p-1.5" : "w-16 h-16 sm:w-20 sm:h-20 p-2"
        )}
      >
        <img
          src="/branding/logo-tarot-192.png"
          alt="Mind Trace AI"
          decoding="async"
          className="w-full h-full object-contain"
          draggable={false}
        />
      </div>

      {showBrandText && (
        <span className="relative z-10 mt-3 text-[10px] font-extrabold tracking-[0.2em] uppercase text-white/90">
          MIND TRACE
        </span>
      )}

      {!compact && !showBrandText && label && (
        <span className="absolute bottom-3.5 inset-x-3 text-center text-[11px] font-bold text-ink bg-surface/95 rounded-full py-1 px-2 border border-border shadow-xs">
          {label}
        </span>
      )}
    </div>
  );
}

export function TarotShuffleAnimation({
  message = "Đang xào bộ bài... Hãy hít thở chậm và nghĩ về điều bạn muốn chiêm nghiệm",
}: {
  message?: string;
}) {
  return (
    <div
      className="py-10 flex flex-col items-center justify-center gap-6"
      data-testid="tarot-shuffle-animation"
      aria-live="polite"
    >
      <div className="relative w-44 h-56 flex items-center justify-center">
        <div className="absolute w-32 h-48 tarot-shuffle-left">
          <TarotCardBackArtwork compact className="rounded-xl opacity-90" />
        </div>
        <div className="absolute w-32 h-48 tarot-shuffle-right">
          <TarotCardBackArtwork compact className="rounded-xl opacity-90" />
        </div>
        <div className="relative z-10 w-32 h-48 tarot-shuffle-center">
          <TarotCardBackArtwork
            compact={false}
            showBrandText
            highlighted
            label=""
            className="rounded-xl shadow-lg"
          />
        </div>
      </div>
      <p className="text-xs sm:text-sm font-semibold text-ink text-center max-w-md px-4">
        {message}
      </p>
    </div>
  );
}

export function TarotCardArtwork({
  card,
  className,
}: {
  card: (TarotArtworkCardData & { imageUrl?: string }) | null | undefined;
  className?: string;
}) {
  const rwsUrl = getOriginalTarotImageUrl(card);
  const [imgFailed, setImgFailed] = useState(false);
  const [imgLoaded, setImgLoaded] = useState(false);

  useEffect(() => {
    setImgFailed(false);
    setImgLoaded(false);
  }, [rwsUrl]);

  if (!card) {
    return <TarotCardBackArtwork className={className} label="Tarot Chiêm Nghiệm" />;
  }

  const code = (card.code || "").toLowerCase();
  const suit = normalizeSuit(card.suit, code);
  const rank = card.rank_number ?? card.number ?? card.id ?? 0;
  const isMajor =
    (card.arcana_type || "").toUpperCase() === "MAJOR" ||
    (card.arcana || "").toLowerCase() === "major" ||
    (!suit && rank <= 21);
  const isReversed = Boolean(card.is_reversed ?? card.isReversed);
  const palette = getSuitPalette(suit, card.element);
  const rankDisplay = isMajor
    ? ROMAN_NUMERALS[rank] ?? String(rank)
    : card.rank_label || (rank === 1 ? "ACE" : rank === 11 ? "PAGE" : rank === 12 ? "KNIGHT" : rank === 13 ? "QUEEN" : rank === 14 ? "KING" : String(rank));
  const titleVi = card.short_name_vi || card.name_vi || card.nameVi || "Chiêm nghiệm";
  const titleEn = card.name_en || card.nameEn || "";

  if (rwsUrl && !imgFailed) {
    return (
      <div
        className={cn(
          "relative w-full h-full rounded-2xl overflow-hidden border-2 border-primary/45 bg-surface shadow-sm select-none",
          className
        )}
      >
        <img
          src={rwsUrl}
          alt={titleVi}
          loading="eager"
          decoding="async"
          referrerPolicy="no-referrer"
          onLoad={() => setImgLoaded(true)}
          onError={() => setImgFailed(true)}
          className={cn(
            "w-full h-full object-cover transition-opacity duration-200 motion-reduce:transition-none",
            imgLoaded ? "opacity-100" : "opacity-0",
            isReversed && "rotate-180"
          )}
          draggable={false}
        />
        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/45 to-transparent px-2.5 pt-5 pb-2 text-center">
          <p className="text-[11px] font-bold text-white leading-tight truncate">
            {titleVi}
          </p>
          {titleEn && (
            <p className="text-[9px] font-medium text-white/85 truncate">
              {titleEn}
            </p>
          )}
        </div>
        {isReversed && (
          <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[var(--terra-soft)] text-[var(--terra-600)] dark:text-[var(--accent-gold)] border border-accent/40 text-[9.5px] font-extrabold shadow-xs">
            NGƯỢC
          </span>
        )}
      </div>
    );
  }

  const pips = !isMajor && suit && rank >= 1 && rank <= 10 ? PIP_LAYOUTS[rank] || [[110, 158]] : [];

  return (
    <div
      className={cn(
        "relative w-full h-full rounded-2xl overflow-hidden border-2 border-primary/45 bg-surface shadow-sm select-none",
        className
      )}
    >
      <svg viewBox="0 0 220 340" className="w-full h-full" role="img" aria-label={titleVi}>
        <defs>
          <linearGradient id={`bg-${code || rank}`} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={palette.soft} />
            <stop offset="100%" stopColor="#FFFFFF" stopOpacity={0.92} />
          </linearGradient>
        </defs>

        <rect x={0} y={0} width={220} height={340} rx={14} fill={`url(#bg-${code || rank})`} />
        <rect x={10} y={10} width={200} height={320} rx={10} fill="none" stroke={palette.accent} strokeOpacity={0.45} strokeWidth={1.6} />
        <rect x={17} y={17} width={186} height={306} rx={7} fill="none" stroke={palette.gold} strokeOpacity={0.55} strokeWidth={1} />

        {/* Header Rank Badge */}
        <rect x={72} y={24} width={76} height={22} rx={11} fill="#FFFFFF" fillOpacity={0.9} stroke={palette.gold} strokeWidth={1.2} />
        <text x={110} y={39} textAnchor="middle" fontSize={11} fontWeight={800} fill={palette.ink}>
          {rankDisplay}
        </text>

        {/* Central Symbolic Canvas (Rotated 180 deg if reversed) */}
        <g transform={isReversed ? "rotate(180 110 158)" : undefined}>
          {/* Subtle Halo Backdrop */}
          <circle cx={110} cy={158} r={62} fill="#FFFFFF" fillOpacity={0.58} />
          {isMajor ? (
            <MajorEmblem rank={rank} accent={palette.accent} gold={palette.gold} />
          ) : suit && rank >= 11 ? (
            <g>
              {/* Royal Court Arch + Crown + Suit Crest */}
              <path d="M58,216 L58,136 A52,52 0 0,1 162,136 L162,216 Z" fill={palette.accent} fillOpacity={0.08} stroke={palette.gold} strokeWidth={1.8} />
              {rank === 14 ? (
                <path d="M84,116 L90,98 L102,110 L110,94 L118,110 L130,98 L136,116 Z" fill={palette.gold} stroke={palette.accent} strokeWidth={1.4} />
              ) : rank === 13 ? (
                <path d="M86,116 Q110,94 134,116 Z" fill={palette.gold} fillOpacity={0.45} stroke={palette.accent} strokeWidth={1.6} />
              ) : rank === 12 ? (
                <polygon points="110,96 126,116 94,116" fill={palette.accent} fillOpacity={0.28} stroke={palette.accent} strokeWidth={1.6} />
              ) : (
                <path d="M94,116 Q110,98 128,108" fill="none" stroke={palette.gold} strokeWidth={2.5} strokeLinecap="round" />
              )}
              <SuitGlyph suit={suit} cx={110} cy={168} scale={1.9} accent={palette.accent} gold={palette.gold} />
            </g>
          ) : suit ? (
            <g>
              {pips.map(([px, py], i) => (
                <SuitGlyph
                  key={i}
                  suit={suit}
                  cx={px}
                  cy={py}
                  scale={rank === 1 ? 2.1 : rank <= 4 ? 1.15 : rank <= 7 ? 0.92 : 0.78}
                  accent={palette.accent}
                  gold={palette.gold}
                />
              ))}
            </g>
          ) : null}
        </g>

        {/* Bottom Caption Plaque */}
        <rect x={24} y={266} width={172} height={46} rx={10} fill="#FFFFFF" fillOpacity={0.94} stroke={palette.accent} strokeOpacity={0.35} strokeWidth={1.2} />
        <text x={110} y={286} textAnchor="middle" fontSize={12.5} fontWeight={800} fill={palette.ink}>
          {titleVi.length > 22 ? `${titleVi.slice(0, 21)}…` : titleVi}
        </text>
        <text x={110} y={302} textAnchor="middle" fontSize={9.5} fontWeight={600} fill={palette.accent}>
          {titleEn}
        </text>
      </svg>

      {isReversed && (
        <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-amber-500/90 text-white text-[9.5px] font-extrabold shadow-xs">
          NGƯỢC
        </span>
      )}
    </div>
  );
}
