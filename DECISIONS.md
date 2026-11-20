# DECISIONS.md — Nhật Ký Quyết Định Kỹ Thuật & Pháp Lý (Mind Trace AI)

> Tài liệu này ghi lại các quyết định chính thức tương ứng với bảng mục 11 trong [docs/RULE.md](./docs/RULE.md).
> **Nguyên tắc:** Không xóa dòng cũ khi thay đổi; ghi thêm quyết định mới kèm ngày và lý do. Không ghi giá trị khóa bí mật thật vào file này.
> **Cảnh báo môi trường:** Toàn bộ khóa phát triển (`dev`) chỉ dùng trên máy cục bộ/kiểm thử, **tuyệt đối không sử dụng cho môi trường `production`**.

---

## 1. Quản Lý Khóa Bí Mật (Secrets Management)

| Hạng mục | Vị trí lưu chính | Bản dự phòng | Ngày ghi nhận | Ghi chú |
|---|---|---|---|---|
| `FIELD_ENCRYPTION_KEY` (dev) | 1Password, vault `"MindTrace"`, mục `"FIELD_ENCRYPTION_KEY (dev)"` | Sổ giấy trong két | 2026-11-20 | Chỉ lưu cục bộ tại `backend/.env` (đã `.gitignore`). **Khóa dev không dùng cho production.** |
| `BLIND_INDEX_KEY` (dev) | 1Password, vault `"MindTrace"`, mục `"BLIND_INDEX_KEY (dev)"` | Sổ giấy trong két | 2026-11-20 | Tách riêng khỏi `FIELD_ENCRYPTION_KEY`; lưu cục bộ tại `backend/.env`. **Khóa dev không dùng cho production.** |
| `ANALYTICS_SECRET` (dev) | 1Password, vault `"MindTrace"`, mục `"ANALYTICS_SECRET (dev)"` | Sổ giấy trong két | 2026-11-20 | Dùng cho HMAC-SHA256 giả danh `subject_id`; lưu cục bộ tại `backend/.env`. **Khóa dev không dùng cho production.** |

---

## 2. Bảng Quyết Định Kiến Trúc & Pháp Lý (D-01 → D-06)

| Mã | Nội dung | Quyết định hiện tại | Trạng thái | Người chịu trách nhiệm | Ngày |
|---|---|---|---|---|---|
| **D-01** | Framework Mobile | React Native với Expo (managed workflow) và Expo Dev Client | **Đã chốt** | Project Lead | 2026-11-20 |
| **D-02** | Hạ tầng Redis | Redis qua Docker Compose (dev và prod) cho rate limit, cache dashboard (TTL 60s), khóa idempotency tạm (TTL 24h) | **Đã chốt**; chờ triển khai | Project Lead & DevOps | 2026-11-20 |
| **D-03** | Phạm vi Offline | Hỗ trợ offline cho check-in cảm xúc và nhật ký; đồng bộ qua `POST /api/v1/sync/batch` | **Đã chốt**; chờ triển khai | Project Lead | 2026-11-20 |
| **D-04** | Nhà cung cấp AI | Google Gemini qua `privacy_gateway` ở Backend (chỉ dùng gói có DPA, không huấn luyện trên dữ liệu người dùng) | **Đã chọn**; chờ xác nhận gói & DPA | Project Lead & Pháp lý | 2026-11-20 |
| **D-05** | Số đường dây nóng | Giữ tạm `1900 599 930` và `115` | **Giữ tạm, CHƯA xác minh** (chặn phát hành thật nếu chưa đối chiếu) | Project Lead | 2026-11-20 |
| **D-06** | Chính sách lưu trữ & sao lưu | Áp dụng bảng thời hạn tại `RULE.md` mục 12 | **Đề xuất**; chờ Pháp lý xác nhận | Project Lead & Pháp lý | 2026-11-20 |

---

## 3. Quyết Định Kỹ Thuật Triển Khai Phase 1 (D-08 → D-14)

| Mã | Tầng | Nội dung | Quyết định & Lý do | Trạng thái | Ngày |
|---|---|---|---|---|---|
| **D-08** | **Tầng A** | Mã hóa mức trường (Fernet) | Dùng `cryptography.fernet.Fernet` (AES-128-CBC + HMAC-SHA256, tiền tố `enc:v1:`) mã hóa dữ liệu trong `identity_vault` và `journal_entries.content` để bảo vệ dữ liệu nhạy cảm ngay cả khi lộ DB. | **Đã chốt & triển khai** | 2026-11-20 |
| **D-09** | **Tầng A** | Giả danh hóa (HMAC-SHA256) | Dùng `HMAC-SHA256(user_id, ANALYTICS_SECRET)` tạo `subject_id` (64 hex) cho bảng `analytics_user_snapshots`, đảm bảo không chứa DI và không thể đảo ngược về `user_id` nếu không có secret. | **Đã chốt & triển khai** | 2026-11-20 |
| **D-10** | **Tầng A** | Blind Index cho Email | Chuẩn hóa `email.strip().lower()` và băm `HMAC-SHA256(..., BLIND_INDEX_KEY)` lưu vào `users.email_blind_index` (unique index), cho phép xóa cột `users.email` và `user_profiles.full_name` dạng rõ mà vẫn tra cứu đăng nhập O(1). | **Đã chốt & triển khai** | 2026-11-20 |
| **D-11** | **Tầng A** | Tách khóa độc lập | Tách 3 khóa riêng biệt: `FIELD_ENCRYPTION_KEY`, `BLIND_INDEX_KEY`, `ANALYTICS_SECRET`. Xoay vòng hoặc đổi khóa mã hóa không làm hỏng tra cứu blind index và ngược lại. | **Đã chốt & triển khai** | 2026-11-20 |
| **D-12** | **Tầng A** | Xóa fallback `demo_user` | Xóa cơ chế tự đăng nhập `demo@mindtrace.ai` trong `get_current_user()` (`deps.py`); thiếu hoặc sai token bắt buộc trả `401 Unauthorized` theo `RULE.md` mục 6.4.1. | **Đã chốt & triển khai** | 2026-11-20 |
| **D-13** | **Tầng B** | SQLite `WAL` mode (Dev) | Bật `PRAGMA journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `cache_size=-64000` cho SQLite dev để cho phép đọc/ghi đồng thời và giảm lỗi khóa DB. | **Đã chốt & triển khai** | 2026-11-20 |
| **D-14** | **Tầng B** | Engine Async/Sync song song | Giữ `SessionLocal` (sync) cho Alembic & các router chuyển tiếp, đồng thời thiết lập sẵn `async_engine` + `AsyncSessionLocal` (`aiosqlite`/`asyncpg`) trong `database.py` để chuyển đổi dần không gián đoạn. | **Đã chốt & triển khai** | 2026-11-20 |
