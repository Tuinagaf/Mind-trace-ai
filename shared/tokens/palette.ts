/**
 * Warm Soft Palette — Bảng màu ngữ nghĩa thống nhất (WCAG AA & CVD-safe).
 */
export const PALETTE = {
  // Trục chính
  "sage-600": "#4A6B5D",
  "sage-800": "#2E3A33",
  "terra-600": "#9A5D3F",

  // Nền
  canvas: "#F5F1EA",
  surface: "#FBF9F5",
  "surface-raised": "#FFFFFF",
  "surface-muted": "#EFE9DF",

  // Đường viền
  border: "#E4DDD1",
  "border-strong": "#B9B0A1",

  // Chữ phụ & chữ trên nền nhấn
  "text-muted": "#5A665F",
  "text-on-accent": "#FFFFFF",

  // Màu phụ ngữ nghĩa
  "sage-soft": "#E3EBE6",
  "terra-soft": "#F1E4DA",
  "sand-deep": "#D9CDBB",
  "slate-info": "#6B8CAE",

  // Biểu đồ (giữ bộ đã duyệt, kèm nét & marker)
  chart: ["#4A6B5D", "#9A5D3F", "#6B8CAE", "#2E3A33", "#8D6A1F"],
} as const;
