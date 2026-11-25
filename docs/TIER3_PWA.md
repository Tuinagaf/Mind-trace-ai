# Tier 3 PWA & Mobile-First

## 1. Baseline đo trước khi sửa (`tier3/pwa-mobile-first`)
| Viewport | Màn hình | URL thực tế | Tràn ngang | Nút/link `< 44×44px` | Chữ `< 4.5:1` |
|---|---|---|---|---|---|
| `390×844` | `/` | `/` | `false` | `21` | `1` |
| `390×844` | `/journal` | `/journal` | `false` | `10` | `0` |
| `390×844` | `/login` | `/login` | `false` | `4` | `0` |
| `390×844` | `/settings` | `/login` *(429 refresh)* | `false` | `4` | `0` |
| `1440×900` | `/login` | `/login` | `false` | `4` | `0` |

## 2. Ranh giới lõi
### (a) Lõi dùng chung được (thuần TypeScript, không phụ thuộc DOM/Next.js/React)
- `shared/copy/vi.ts`
- `shared/tokens/colors.ts`
- `shared/tokens/palette.ts`
- `frontend/src/lib/utils.ts`
- `frontend/src/lib/mockData.ts`
- `frontend/src/features/journal/journalPagination.ts`

### (b) Cần tách
- `frontend/src/lib/apiClient.ts`: đang gọi trực tiếp `document.cookie` (đọc `csrf_token`), `window.dispatchEvent` (`AUTH_LOGOUT_EVENT`), và `localStorage` (`mindtrace.refreshEpoch`). Cần tách qua adapter/storage interface để lõi `apiClient` không phụ thuộc DOM/Web API.

### (c) Thuần hiển thị
- `frontend/src/features/auth/AuthContext.tsx`: React Context + `window.addEventListener`.

## 3. Danh sách kiểm thiết bị thủ công (Chưa đánh dấu đạt)
### iPhone Safari
- [ ] Thêm vào màn hình chính (Add to Home Screen)
- [ ] Mở từ icon (display `standalone`, không thanh địa chỉ)
- [ ] Đăng nhập thành công
- [ ] Xoay màn hình dọc/ngang không vỡ bố cục
- [ ] Bàn phím ảo không che ô nhập
- [ ] Offline hiện trang tĩnh `/offline.html` (không lộ dữ liệu cá nhân)

### Android Chrome
- [ ] Thêm vào màn hình chính (Install App / Add to Home Screen)
- [ ] Mở từ icon (display `standalone`)
- [ ] Đăng nhập thành công
- [ ] Xoay màn hình dọc/ngang không vỡ bố cục
- [ ] Bàn phím ảo không che ô nhập
- [ ] Offline hiện trang tĩnh `/offline.html` (không lộ dữ liệu cá nhân)

## 4. Phân loại phần tử chạm `< 44×44` ở `390×844`
- **Navbar (trên `/`, `/journal`, `/settings`, `/screening`, `/companion`):** `button 32×32` (chuông thông báo), `a 41×32` (hồ sơ) → **(a) cần sửa**.
- **`/`:** 3 link `WelcomeBanner`, nút `"Lưu điểm danh cảm xúc"`, `"Mở trang đầy đủ"`, `"Phân tích ngay"`, `"7 ngày"`, `"30 ngày"`, 4 link card dưới → **(a) cần sửa**.
- **`/journal`:** `"Viết nhật ký mới"` (`146×32`), 6 nút icon (`26×26`) → **(a) cần sửa**.
- **`/login`:** `"Trải nghiệm nhanh (Demo)"` (`133×43`) → **(a) cần sửa**.
- **`/screening`:** `"Xem lịch sử bài test đã làm"` (`131×32`), 2 nút `"Bắt đầu bài kiểm tra..."` (`308×36`) → **(a) cần sửa**.
- **`/companion`:** `button 30×30` → **(a) cần sửa**.
