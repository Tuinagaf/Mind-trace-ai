# DOWNGRADE.md — Hướng Dẫn Hạ Phiên Bản Schema Database (Alembic)

## 1. Nguyên Tắc Chung
- Tuyệt đối **không** chạy `alembic downgrade` trực tiếp lên database thật khi chưa sao lưu (backup) trước.
- Luôn kiểm tra trên bản sao (ví dụ `backend/mind_trace_phase1_test.db`) trước khi áp dụng.

## 2. Hạ Phiên Bản Migration `0002_phase1_blind_index` (Loại bỏ DI dạng rõ)
Migration `0002_phase1_blind_index` thực hiện:
- **Upgrade:** Chuyển toàn bộ `users.email` và `user_profiles.full_name`, `date_of_birth`, `emergency_contact` vào `identity_vault` (đã mã hóa Fernet) + `users.email_blind_index`, sau đó **xóa** các cột dạng rõ trên `users` và `user_profiles`.
- **Downgrade:** Khôi phục lại cột `users.email` và `user_profiles.full_name`, `date_of_birth`, `emergency_contact` bằng cách **giải mã ngược** từ `identity_vault`.

### Yêu cầu bắt buộc khi chạy `alembic downgrade 0001_phase1_privacy`
1. Biến môi trường **`FIELD_ENCRYPTION_KEY`** **bắt buộc phải tồn tại** và phải khớp đúng với khóa đã dùng khi mã hóa `identity_vault`.
2. Nếu thiếu `FIELD_ENCRYPTION_KEY` hoặc khóa không khớp (không giải mã được):
   - Quá trình `downgrade` sẽ **dừng lại và báo lỗi** (`RuntimeError` / `ValueError` / `InvalidToken`) để tránh ghi đè dữ liệu rác hoặc mất vĩnh viễn thông tin định danh.
   - **CẢNH BÁO MẤT DỮ LIỆU:** Nếu làm mất `FIELD_ENCRYPTION_KEY`, toàn bộ dữ liệu trong `identity_vault` (email, họ tên, ngày sinh, liên hệ khẩn cấp) và `journal_entries.content` sẽ **KHÔNG THỂ GIẢI MÃ** để khôi phục về dạng rõ — đồng nghĩa **mất dữ liệu vĩnh viễn**.

### Lệnh thực thi mẫu trên bản sao
```bash
cd backend
cp mind_trace_phase1_test.db mind_trace_downgrade_check.db
DATABASE_URL="sqlite:///./mind_trace_downgrade_check.db" .venv-mac/bin/alembic downgrade 0001_phase1_privacy
```
