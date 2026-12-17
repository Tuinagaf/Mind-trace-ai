## Mục đích PR
<!-- Mô tả ngắn gọn tính năng hoặc bản sửa lỗi trong PR này -->

## Phạm vi thay đổi
<!-- Đánh dấu [x] vào các phần có chỉnh sửa -->
- [ ] `backend/`
- [ ] `frontend/`
- [ ] `mobile/`
- [ ] `shared/`
- [ ] `docs/` hoặc cấu hình hạ tầng (`docker-compose*`, `.github/`, `deploy/`)

## Kiểm tra tuân thủ RULE.md & Contract
- [ ] Nếu có thêm/sửa endpoint hoặc schema: đã cập nhật `docs/API_CONTRACT.md` trong cùng PR
- [ ] Backend đúng 4 tầng (`api/v1` → `services` → `repositories` → `models`/`schemas`), không lộ stack trace / SQL
- [ ] Không gửi dữ liệu định danh (DI) ra AI ngoài; mọi lời gọi Gemini đi qua `privacy_gateway`
- [ ] Không log dữ liệu cá nhân (nội dung nhật ký, tin nhắn, họ tên, SĐT, email, điểm sàng lọc)
- [ ] Không hardcode chuỗi tiếng Việt trong component (dùng `shared/copy/vi.ts`)
- [ ] Không dùng màu cấm; tuân thủ palette Warm Daylight từ `shared/tokens/colors.ts`
- [ ] Nếu có Alembic migration: đã có hàm `downgrade()` và test trên bản sao DB

## Kết quả test cục bộ
<!-- Dán kết quả chạy lệnh trước khi push -->
- Backend (`pytest -q`):
- Frontend (`npm test -- --run`, `tsc --noEmit`, `npm run build`):
- Mobile (nếu có đụng `mobile/`):
