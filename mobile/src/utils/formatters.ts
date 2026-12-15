export function formatVnd(amount?: number | null, suffix: "VNĐ" | "đ" = "VNĐ"): string {
  const n = Number(amount || 0);
  if (n <= 0) return `0 ${suffix}`;
  return `${Math.round(n).toLocaleString("vi-VN")} ${suffix}`;
}

export function formatMmSs(totalSeconds: number): string {
  const s = Math.max(0, Math.floor(totalSeconds));
  const hrs = Math.floor(s / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;
  const pad = (n: number) => String(n).padStart(2, "0");
  return hrs > 0 ? `${pad(hrs)}:${pad(mins)}:${pad(secs)}` : `${pad(mins)}:${pad(secs)}`;
}
