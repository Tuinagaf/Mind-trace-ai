import { useWindowDimensions } from "react-native";

export interface ResponsiveMetrics {
  width: number;
  height: number;
  /** Compact phone width (iPhone SE 320–375pt, iPhone 8 375pt, mini 375pt) */
  isCompact: boolean;
  /** Short screen height (iPhone SE / iPhone 8 = 667pt) */
  isShort: boolean;
  /** Large phone / phablet (>= 412pt) */
  isLargePhone: boolean;
  /** Tablet / wide viewport (>= 600pt) */
  isTablet: boolean;
  /** Standard horizontal screen padding */
  hPad: number;
  /** Card internal padding */
  cardPad: number;
  /** Max scroll height inside bottom-sheet modals so header/footer never clip */
  modalScrollMaxH: number;
  /** Responsive 16:9 YouTube player height clamped to viewport */
  videoHeight: number;
  /** Gentle font scaling that prevents awkward wrapping on 375pt screens */
  fs: (size: number) => number;
}

export function useResponsive(): ResponsiveMetrics {
  const { width, height } = useWindowDimensions();

  const isCompact = width <= 380;
  const isShort = height <= 700;
  const isLargePhone = width >= 412 && width < 600;
  const isTablet = width >= 600;

  const hPad = isTablet ? 24 : isCompact ? 14 : 18;
  const cardPad = isCompact ? 14 : 18;
  const modalScrollMaxH = Math.max(
    220,
    Math.min(Math.round(height * (isShort ? 0.43 : 0.52)), 460)
  );
  const contentWidth = Math.min(width, 640) - hPad * 2 - 12;
  const videoHeight = Math.max(
    156,
    Math.min(Math.round((contentWidth * 9) / 16), isShort ? 174 : 210)
  );

  const scale = isCompact ? 0.94 : isTablet ? 1.04 : 1;
  const fs = (size: number) => Math.round(size * scale * 2) / 2;

  return {
    width,
    height,
    isCompact,
    isShort,
    isLargePhone,
    isTablet,
    hPad,
    cardPad,
    modalScrollMaxH,
    videoHeight,
    fs,
  };
}
