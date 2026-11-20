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

### Hậu quả khi chạy `downgrade` & Chặn bảo vệ trên Production
- **Hậu quả bảo mật:** Khi hạ xuống `0001_phase1_privacy`, toàn bộ dữ liệu định danh trực tiếp (**DI dạng rõ**: `email`, `full_name`, `date_of_birth`, `emergency_contact`) sẽ **trở lại các bảng `users` và `user_profiles` dưới dạng văn bản thuần**, làm mất lớp bảo vệ mã hóa mức trường.
- **Cơ chế chặn trên Production:** Migration `0002` tự động **chặn và báo lỗi dừng ngay lập tức** nếu `ENV=production` mà không có `ALLOW_DI_PLAINTEXT_DOWNGRADE=true`.

### Quy trình xử lý sự cố nếu bắt buộc phải `downgrade` trên Production
1. **Bật chế độ bảo trì (Maintenance Mode)** và tạm dừng toàn bộ worker/API ghi dữ liệu.
2. **Sao lưu (Backup) toàn bộ database** và xác minh bản sao lưu nguyên vẹn trước khi thao tác.
3. Đảm bảo `FIELD_ENCRYPTION_KEY` khớp đúng với dữ liệu đang lưu.
4. Chỉ truyền biến `ALLOW_DI_PLAINTEXT_DOWNGRADE=true` **tạm thời cho đúng 1 lệnh** trong terminal, **không lưu vào `.env`**:
   ```bash
   ENV=production ALLOW_DI_PLAINTEXT_DOWNGRADE=true alembic downgrade 0001_phase1_privacy
   ```
5. Ngay sau khi xử lý xong sự cố, chạy lại `alembic upgrade head` để loại bỏ DI dạng rõ, kiểm tra log truy cập và đánh giá nhu cầu xoay vòng khóa (`FIELD_ENCRYPTION_KEY`).

### Lệnh thực thi mẫu trên bản sao (dev/test)
```bash
cd backend
cp mind_trace_phase1_test.db mind_trace_downgrade_check.db
DATABASE_URL="sqlite:///./mind_trace_downgrade_check.db" .venv-mac/bin/alembic downgrade 0001_phase1_privacy
```

## 3. Hạ Phiên Bản Migration `0007_encrypt_messages_content` (Giải mã `messages.content` và `journal_entries.content`)
Migration `0007_encrypt_messages_content` thực hiện:
- **Upgrade:** Mã hóa toàn bộ dòng dạng rõ (`PLAIN`) trong `messages.content` và `journal_entries.content` sang `enc:v1:<ciphertext>` bằng `FIELD_ENCRYPTION_KEY`; bỏ qua dòng đã `ENC_OK`; nếu gặp `ENC_FAIL` sẽ `raise RuntimeError("dòng ENC_FAIL, khóa không khớp")` và rollback toàn bộ.
- **Downgrade:** Giải mã ngược các dòng `ENC_OK` trong `messages.content` và `journal_entries.content` về dạng rõ.

### Yêu cầu & Cơ chế chặn trên Production
1. Biến môi trường **`FIELD_ENCRYPTION_KEY`** phải khớp đúng với khóa đã dùng để mã hóa dữ liệu; nếu không khớp sẽ dừng ngay và rollback.
2. **Hậu quả bảo mật:** Khi hạ xuống `0006_idempotency_keys`, nội dung hội thoại (`messages.content`) và nhật ký (`journal_entries.content`) sẽ trở lại dạng văn bản thuần trong database.
3. **Cơ chế chặn trên Production:** Migration `0007` tự động chặn (`RuntimeError`) nếu `ENV=production` mà không truyền `ALLOW_PLAINTEXT_MESSAGES_DOWNGRADE=true`.
4. **Lưu ý vận hành:** Downgrade `0007` **không phải thao tác vận hành thường**; chỉ dùng khi xử lý sự cố khẩn cấp và **bắt buộc phải có bản backup database đầy đủ cùng khóa `FIELD_ENCRYPTION_KEY`** khớp với dữ liệu trước khi thực hiện.
5. **Lệnh thực thi trên bản sao (dev/test):**
   ```bash
   cd backend
   DATABASE_URL="sqlite:////tmp/1b3-auto/mig0007.db" .venv-mac/bin/alembic downgrade 0006_idempotency_keys
   ```
