# DOWNGRADE.md — Hướng Dẫn Hạ Phiên Bản Schema Database (Alembic)

## 1. Nguyên Tắc Chung
- Tuyệt đối **không** chạy `alembic downgrade` trực tiếp lên database thật khi chưa sao lưu (backup) trước.
- Luôn kiểm tra trên bản sao (ví dụ `backend/mind_trace_phase1_test.db`) trước khi áp dụng.

## 2. Hạ Phiên Bản Migration `0002_phase1_blind_index` (Loại bỏ DI dạng rõ)
Migration `0002_phase1_blind_index` thực hiện:
- **Upgrade:** Chuyển toàn bộ `users.email` và `user_profiles.full_name` vào `identity_vault` (đã mã hóa Fernet) + `users.email_blind_index`, sau đó **xóa** cột `users.email` và `user_profiles.full_name`.
- **Downgrade:** Khôi phục lại cột `users.email` và `user_profiles.full_name` bằng cách **giải mã ngược** từ `identity_vault`.

### Yêu cầu bắt buộc khi chạy `alembic downgrade 0001_phase1_privacy`
1. Biến môi trường **`FIELD_ENCRYPTION_KEY`** **bắt buộc phải tồn tại** và phải khớp đúng với khóa đã dùng khi mã hóa `identity_vault`.
2. Nếu thiếu `FIELD_ENCRYPTION_KEY` hoặc khóa không khớp:
   - Quá trình `downgrade` sẽ **dừng lại và báo lỗi** (`RuntimeError` / `InvalidToken`) để tránh ghi đè dữ liệu rác hoặc mất vĩnh viễn email/họ tên người dùng.
   - **Cảnh báo mất dữ liệu:** Nếu mất `FIELD_ENCRYPTION_KEY`, toàn bộ dữ liệu trong `identity_vault` và `journal_entries.content` sẽ **không thể giải mã** để khôi phục về dạng rõ.

### Lệnh thực thi mẫu trên bản sao
```bash
cd backend
cp mind_trace_phase1_test.db mind_trace_downgrade_check.db
DATABASE_URL="sqlite:///./mind_trace_downgrade_check.db" .venv-mac/bin/alembic downgrade 0001_phase1_privacy
```
