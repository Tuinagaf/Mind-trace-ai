import React from "react";
import { PALETTE } from "../../../../shared/tokens/palette";

export type MoodScore = 1 | 2 | 3 | 4 | 5;

const MOOD_ARIA_LABELS: Record<MoodScore, string> = {
  1: "Rất tệ",
  2: "Buồn",
  3: "Bình thường",
  4: "Tốt",
  5: "Tuyệt vời",
};

interface MoodIconProps {
  score: MoodScore;
  selected?: boolean;
  className?: string;
}

export function MoodIcon({ score, selected = false, className }: MoodIconProps) {
  const strokeColor =
    score <= 2
      ? PALETTE["terra-600"]
      : selected
        ? PALETTE["sage-600"]
        : PALETTE["text-muted"];

  const commonProps = {
    width: 28,
    height: 28,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: strokeColor,
    strokeWidth: 1.5,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    role: "img" as const,
    "aria-label": MOOD_ARIA_LABELS[score],
    className,
  };

  switch (score) {
    case 1:
      // Mây mưa nhẹ
      return (
        <svg {...commonProps}>
          <path d="M6 14h11a4 4 0 0 0 .8-7.9A5.5 5.5 0 0 0 7.2 7.5 3.5 3.5 0 0 0 6 14z" />
          <path d="M9 17.5v2" />
          <path d="M12.5 17.5v2" />
          <path d="M16 17.5v2" />
        </svg>
      );
    case 2:
      // Mây che
      return (
        <svg {...commonProps}>
          <path d="M6.5 16h11a4 4 0 0 0 .7-7.9A5.5 5.5 0 0 0 7.6 9.5 3.5 3.5 0 0 0 6.5 16z" />
        </svg>
      );
    case 3:
      // Nắng hé sau mây
      return (
        <svg {...commonProps}>
          <path d="M12 4v2" />
          <path d="M17.5 6.5l-1.4 1.4" />
          <path d="M16 12a4 4 0 0 0-7.5-1.5" />
          <path d="M6 17h10.5a3.5 3.5 0 0 0 .6-6.9 4.5 4.5 0 0 0-8.6 1.2A3 3 0 0 0 6 17z" />
        </svg>
      );
    case 4:
      // Mặt trời dịu
      return (
        <svg {...commonProps}>
          <circle cx="12" cy="12" r="4" />
          <path d="M12 3v2" />
          <path d="M12 19v2" />
          <path d="M4.9 4.9l1.4 1.4" />
          <path d="M17.7 17.7l1.4 1.4" />
          <path d="M3 12h2" />
          <path d="M19 12h2" />
          <path d="M4.9 19.1l1.4-1.4" />
          <path d="M17.7 6.3l1.4-1.4" />
        </svg>
      );
    case 5:
      // Ánh sao ấm
      return (
        <svg {...commonProps}>
          <path d="M12 3l2.2 5.2 5.6.5-4.2 3.7 1.3 5.5L12 15l-4.9 2.9 1.3-5.5L4.2 8.7l5.6-.5L12 3z" />
        </svg>
      );
  }
}
