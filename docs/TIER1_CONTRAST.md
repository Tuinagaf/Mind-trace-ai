# Kiểm định Tương phản Tầng 1 & Đối chiếu DELETE Contract

## 1. Bảng tương phản theo trạng thái (WCAG 2.x, token từ `shared/tokens/palette.ts`)

| Component | Trạng thái / Biến thể | Cặp chữ / nền | Tỉ lệ chữ | Cặp viền / nền | Tỉ lệ viền | Đạt ngưỡng |
|---|---|---|---|---|---|---|
| **Button** | `primary` | `#FFFFFF` / `#4A6B5D` | `5.91:1` | — | — | Đạt (`>= 4.5:1`) |
| **Button** | `secondary` | `#2E3A33` / `#F7F4EE` | `10.81:1` | `#7A7267` / `#F7F4EE` | `4.32:1` | Đạt (`>= 4.5:1`, viền `>= 3:1`) |
| **Button** | `danger` | `#FFFFFF` / `#9A5D3F` | `5.23:1` | — | — | Đạt (`>= 4.5:1`) |
| **Button** | `ghost` | `#2E3A33` / `#EAE5DB` (`#F7F4EE`) | `9.46:1` (`10.81:1`) | — | — | Đạt (`>= 4.5:1`) |
| **Button** | `disabled` / `loading` | `#FFFFFF` / `opacity 0.5` trên `#F7F4EE` | `2.27:1` | — | — | Miễn ngưỡng có chủ đích (WCAG 1.4.3) |
| **Input / Textarea** | Mặc định | `#2E3A33` / `#F7F4EE` | `10.81:1` | `#7A7267` / `#F7F4EE` | `4.32:1` | Đạt (`>= 4.5:1`, viền `>= 3:1`) |
| **Input / Textarea** | Focus | `#2E3A33` / `#F7F4EE` | `10.81:1` | `#4A6B5D` (ring 2px) / `#F7F4EE` | `5.39:1` | Đạt (`>= 3:1`) |
| **Input / Textarea** | Lỗi | `#9A5D3F` / `#F7F4EE` | `4.77:1` | `#9A5D3F` / `#F7F4EE` | `4.77:1` | Đạt (`>= 4.5:1`, viền `>= 3:1`) |
| **Chip** | `sage-soft` | `#2E3A33` / `#E3EBE6` | `9.77:1` | — | — | Đạt (`>= 4.5:1`) |
| **Chip** | `terra-soft` | `#2E3A33` / `#F1E4DA` | `9.52:1` | — | — | Đạt (`>= 4.5:1`) |
| **Alert** | `info` | `#2E3A33` / `#E3EBE6` | `9.77:1` | `#E4DDD1` / `#E3EBE6` | trang trí | Đạt (`>= 4.5:1`) |
| **Alert** | `warning` / `crisis` | `#2E3A33` / `#F1E4DA` | `9.52:1` | `#9A5D3F` (2px cho `crisis`) / `#F1E4DA` | `4.20:1` | Đạt (`>= 4.5:1`, viền `>= 3:1`) |
| **Card** | Mặc định | `#2E3A33` / `#F7F4EE` | `10.81:1` | `#E4DDD1` / `#EAE5DB` | trang trí | Đạt (`>= 4.5:1`) |

## 2. Bảng đối chiếu DELETE Contract (`backend/app/api/`)

| Route | File | Status trong code | Status trong `API_CONTRACT.md` | Kết quả |
|---|---|---|---|---|
| `DELETE /api/v1/journals/{journal_id}` | `backend/app/api/v1/journals.py:47` | `204` (`HTTP_204_NO_CONTENT`, thân rỗng) | `204` | **Khớp** |
| `DELETE /api/v1/devices/{device_id}` | `backend/app/api/v1/devices.py:57` | `204` (`HTTP_204_NO_CONTENT`) | `204` | **Khớp** |

## 3. Trạng thái `disabled`
- Miễn ngưỡng tương phản theo WCAG 1.4.3 (`disabled` / `loading` trên `Button` đo được `2.27:1`).
- Yêu cầu mọi component ở trạng thái `disabled` phải gắn thuộc tính `disabled` hoặc `aria-disabled="true"`, kèm dấu hiệu không dựa vào màu (con trỏ `cursor: not-allowed` và tooltip hoặc nhãn giải thích khi phù hợp).

## 4. Lệnh tái lập đối chiếu DELETE
```bash
grep -rn "@router\.delete\|methods=.*DELETE" backend/app/api/
```
Kết quả: 2 route (`backend/app/api/v1/journals.py:47` và `backend/app/api/v1/devices.py:57`), đều trả `204`.
