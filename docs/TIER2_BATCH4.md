# Kiểm kê Tầng 2 Đợt 4 (`tier2/batch-4`)

| Màn hình | Số dòng hardcode | Khối UI tự viết -> Component chuẩn | Viền tương tác |
|---|---|---|---|
| `numerology/page.tsx` | `37` | Thẻ -> `Card`, nút -> `Button`, input -> `border-strong` (đã sửa) | Đã dùng `border-[var(--border-strong)]` |
| `tarot/page.tsx` | `20` | Thẻ -> `Card`, nút -> `Button`, input -> `border-strong` (đã sửa) | Đã dùng `border-[var(--border-strong)]` |
| `appointments/page.tsx` | `18` | Thẻ -> `Card`, trống -> `EmptyState` | Không còn `border-[#E6E1D8]` |
| `history/page.tsx` | `32` | Thẻ -> `Card`, trống -> `EmptyState` | Không còn `border-[#E6E1D8]` |
| `experts/page.tsx` | `21` | Thẻ -> `Card`, select/textarea -> `border-strong` (đã sửa) | Đã dùng `border-[var(--border-strong)]` |
| `community/page.tsx` | `35` | Thẻ -> `Card`, input/textarea/button -> `border-strong` (đã sửa) | Đã dùng `border-[var(--border-strong)]` |

## Phân loại SVG / Icon
- `/numerology`, `/tarot`, `/appointments`, `/experts`, `/community`: toàn bộ `lucide` SVG (`Sparkles`, `Compass`, `Info`, `Calendar`, `Users`, `MessageCircle`, `Star`) là **(a) trang trí, đi kèm nhãn chữ**, không mang nghĩa duy nhất nên được loại khỏi tiêu chí chart `>= 3.0:1`. Không có chart thật (Recharts/Canvas) trên 6 màn này.
