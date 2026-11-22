# Kiểm kê Dashboard Tầng 2 Đợt 3 (`tier2/dashboard`)

| File | Số dòng copy hardcode | Khối UI tự viết -> Component chuẩn |
|---|---|---|
| `components/dashboard/WelcomeBanner.tsx` | `9` | Thẻ banner -> `Card`, nút/link -> `Button` |
| `components/dashboard/ScreeningCard.tsx` | `11` | Thẻ -> `Card`, nút -> `Button`, badge -> `Chip` |
| `components/dashboard/AIAnalysisCard.tsx` | `20` | Thẻ -> `Card`, nút -> `Button`, badge -> `Chip` |
| `components/dashboard/EmotionalCheckinCard.tsx` | `21` | Thẻ -> `Card`, nút -> `Button`, input/textarea -> `Input`/`Textarea`, thông báo -> `Alert` |
| `components/dashboard/EmotionalTrendCharts.tsx` | `20` | Thẻ -> `Card`, trạng thái trống -> `EmptyState` |
| `components/dashboard/CommunityHighlightCard.tsx` | `7` | Thẻ -> `Card`, nút -> `Button` |
| `components/dashboard/ExpertConsultationCard.tsx` | `6` | Thẻ -> `Card`, nút -> `Button` |
| `components/dashboard/SelfExplorationCard.tsx` | `10` | Thẻ -> `Card`, nút -> `Button` |
| `components/dashboard/ConversationStressCard.tsx` | `4` | Thẻ -> `Card`, trạng thái trống -> `EmptyState` |
| `app/(protected)/page.tsx` | `0` | Bố cục lưới tổng hợp dashboard |

## Phát sinh
- `ConversationStressCard.tsx` được đưa vào đợt 3 do cùng mẫu dashboard (`Card` + `COPY_VI.dashboard`), không có trong danh sách 8 component ban đầu.
- Kiểm `git show 4337d56 --stat`: chỉ sửa thứ tự chỉ thị `"use client";` lên đầu 4 file (`CommunityHighlightCard.tsx`, `ExpertConsultationCard.tsx`, `ScreeningCard.tsx`, `SelfExplorationCard.tsx`), không đổi logic.
