# MIGRATION_RUNBOOK.md — Quy Trình Di Trú Cơ Sở Dữ Liệu (Mind Trace AI)

> **Phạm vi:** Backend (`backend/alembic/`), áp dụng cho cả **PostgreSQL 16** (staging/production) và **SQLite** (local dev).
> **Nguyên tắc an toàn:** Tuyệt đối không chạy migration trực tiếp lên DB sản xuất khi chưa có bản sao lưu đã kiểm chứng và chưa diễn tập (rehearsal) trên bản sao. Không in mật khẩu, khóa mã hóa (`FERNET_KEY`/`ENCRYPTION_KEY`), token hay PII vào log hoặc tài liệu.

---

## 1. Quy Trình Sao Lưu Trước Khi Migrate

### 1.1. PostgreSQL 16 (Staging / Production)
1. Tạm dừng các worker nền ghi dữ liệu (nếu có) và bật cửa sổ bảo trì.
2. Tạo bản dump nhị phân nén (`-Fc`) để hỗ trợ `pg_restore` nhanh và chọn lọc:
   ```bash
   TS=$(date +%Y%m%d_%H%M%S)
   mkdir -p /var/backups/mindtrace
   pg_dump -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" -Fc -d "$PGDATABASE" \
     -f "/var/backups/mindtrace/pg_${TS}.dump"
   ```
3. Xác minh file dump đọc được danh mục trước khi tiếp tục:
   ```bash
   pg_restore --list "/var/backups/mindtrace/pg_${TS}.dump" | head -n 20
   ```

### 1.2. SQLite (Local Dev / Rehearsal)
```bash
TS=$(date +%s)
mkdir -p /tmp/rehearsal
cp backend/mind_trace.db "/tmp/rehearsal/backup_${TS}.db"
cp backend/mind_trace.db /tmp/rehearsal/src.db
```
- Luôn chạy diễn tập trên `/tmp/rehearsal/src.db`, tuyệt đối không ghi đè trực tiếp `backend/mind_trace.db` khi đang thử nghiệm.

---

## 2. Thứ Tự Upgrade

1. Kiểm tra revision hiện tại trên DB mục tiêu (trỏ `DATABASE_URL` vào DB cần migrate):
   ```bash
   cd backend
   alembic current
   alembic heads
   ```
2. Ghi lại số dòng của 12 bảng cốt lõi **trước** khi chạy `upgrade`:
   - `users`, `identity_vault`, `journal_entries`, `emotion_checkins`, `messages`, `professionals`, `professional_verifications`, `expert_consents`, `admin_audit_logs`, `user_roles`, `community_posts`, `notifications`.
3. Chạy nâng cấp schema lên `head`:
   ```bash
   alembic upgrade head
   ```
4. Xác nhận `alembic current` khớp `alembic heads` (ví dụ `0018_expert_suspension (head)`).

---

## 3. Kiểm Đếm & Xác Minh Sau Upgrade

1. **Toàn vẹn số dòng:** So sánh số dòng 12 bảng trước và sau `alembic upgrade head` — mọi bảng cũ phải giữ nguyên số dòng (`delta = 0`).
2. **Giá trị mặc định cột mới:**
   - `SELECT COUNT(*) FROM users WHERE role IS NULL` → bắt buộc `0`.
   - `SELECT COUNT(*) FROM professional_verifications WHERE appeal_status IS NULL OR appeal_status NOT IN ('none','open','upheld','overturned')` → bắt buộc `0`.
3. **Kiểm tra giải mã mẫu (không in nội dung):**
   - Đọc ngẫu nhiên tối thiểu 5 bản ghi `identity_vault` (`email_encrypted`, `full_name_encrypted`) và 5 bản ghi `journal_entries` (`content`), giải mã qua `app.core.encryption.decrypt_field`.
   - Yêu cầu: **100% thành công (`err = 0`)**.
4. **Kiểm tra khóa ngoại (bản ghi mồ côi):**
   - Chạy `LEFT JOIN users` cho các bảng có FK tới `users.id` (`identity_vault`, `journal_entries`, `emotion_checkins`, `professionals`, `expert_consents`, `user_roles`, `community_posts`, `community_reports`, `notifications`, `appointments`).
   - Yêu cầu: **0 bản ghi mồ côi** trên tất cả bảng.
5. **Kiểm tra kế hoạch truy vấn (`EXPLAIN`) trên PostgreSQL:**
   - Chạy `ANALYZE;` sau migrate.
   - Kiểm `EXPLAIN` cho truy vấn audit log (`admin_audit_logs ORDER BY created_at DESC LIMIT 50` → sử dụng `Index Scan Backward using ix_admin_audit_logs_created_at`), danh sách khách có consent (`expert_consents`), và báo cáo mở (`community_reports`).

---

## 4. Quy Trình Rollback

### Phương án A — Downgrade bằng Alembic (chỉ dùng khi chưa có dữ liệu sản xuất mới cần giữ ở các bảng/cột vừa tạo)
```bash
cd backend
alembic downgrade <target_revision>
```
> **Lưu ý:** Downgrade qua `0015_admin_roles_audit` hoặc `0017_knowledge_and_moderation` sẽ xóa các bảng mới (`user_roles`, `admin_audit_logs`, `knowledge_articles`). Nếu đã có dữ liệu mới phát sinh cần giữ, phải dump trước hoặc dùng Phương án B.

### Phương án B — Khôi phục nguyên trạng từ bản sao lưu (khuyến nghị khi sự cố trên Production)
- **PostgreSQL 16:**
  1. Dừng ứng dụng đang kết nối tới DB.
  2. Khôi phục từ file dump đã tạo ở bước 1:
     ```bash
     pg_restore -h "$PGHOST" -p "$PGPORT" -U "$PGUSER" --clean --if-exists \
       -d "$PGDATABASE" "/var/backups/mindtrace/pg_${TS}.dump"
     ```
  3. Xác minh lại `alembic current` và số dòng 12 bảng khớp mốc trước khi migrate.
- **SQLite:**
  ```bash
  cp "/tmp/rehearsal/backup_${TS}.db" backend/mind_trace.db
  ```

---

## 5. Điều Kiện Dừng (Stop-the-Line Criteria)

Dừng triển khai ngay lập tức và kích hoạt Rollback (Phương án B) nếu xảy ra **bất kỳ** điều kiện nào sau đây:
1. `alembic upgrade head` trả mã lỗi khác `0` hoặc phát sinh lỗi DDL/constraint.
2. Số dòng ở bất kỳ bảng cũ nào giảm so với mốc trước khi migrate.
3. Có bất kỳ bản ghi mẫu nào trong `identity_vault` hoặc `journal_entries` giải mã thất bại (`err > 0`).
4. Phát hiện bản ghi mồ côi FK (`count > 0`) trên bất kỳ bảng nào.
5. Giá trị `NULL` xuất hiện ở cột bắt buộc mới (`users.role`, `professional_verifications.appeal_status`).
6. Endpoint `GET /health` không trả `200 {"status": "healthy"}` sau khi khởi động lại ứng dụng.

---

## 6. Kết Quả Diễn Tập (Rehearsal Log — `2026-11-28`)

- **Revision kiểm chứng:** `0018_expert_suspension (head)` (downgrade thử nghiệm đến `0013_screening_scales` rồi re-upgrade lên `0018_expert_suspension`).
- **Môi trường bản sao:**
  - SQLite: `/tmp/rehearsal/src.db` (sao lưu `/tmp/rehearsal/backup_*.db`, nguồn `backend/mind_trace.db`).
  - PostgreSQL 16: `postgresql+psycopg://postgres:***@127.0.0.1:5433/mind_trace_rehearsal` (restore từ `/tmp/rehearsal/pg.dump`).
- **Số dòng trước / sau `upgrade head` (không mất dòng nào):**
  - `users`: SQLite `3109 → 3109`, Postgres `1124 → 1124`.
  - `identity_vault`: SQLite `1377 → 1377`, Postgres `704 → 704`.
  - `journal_entries`: SQLite `88 → 88`, Postgres `21 → 21`.
  - `professionals`: SQLite `953 → 953`, Postgres `260 → 260`.
  - `professional_verifications`: SQLite `85 → 85`, Postgres `49 → 49`.
  - `expert_consents`: SQLite `954 → 954`, Postgres `231 → 231`.
  - `admin_audit_logs`: SQLite `375 → 375`, Postgres `280 → 280`.
  - `user_roles`: SQLite `234 → 234`, Postgres `176 → 176`.
  - `community_posts`: SQLite `135 → 135`, Postgres `69 → 69`.
  - `notifications`: SQLite `440 → 440`, Postgres `150 → 150`.
- **Downgrade (`0018 → 0013`) & Re-upgrade (`0013 → 0018`):** Thành công `0` lỗi trên cả SQLite và PostgreSQL 16; toàn bộ 10 bảng cũ giữ nguyên số dòng.
- **Giải mã mẫu:** `identity_vault` `5/5` (0 lỗi), `journal_entries` `5/5` (0 lỗi) trên cả hai DB.
- **Bản ghi FK mồ côi:** `0` trên tất cả 10 bảng kiểm tra ở cả hai DB.
- **Ghi chú `EXPLAIN` (PostgreSQL 16):**
  - `admin_audit_logs ORDER BY created_at DESC LIMIT 50`: sử dụng `Index Scan Backward using ix_admin_audit_logs_created_at`.
  - `expert_consents` (231 dòng) & `community_reports` (bảng nhỏ): planner chọn `Seq Scan` do kích thước bảng nhỏ; cần theo dõi và cân nhắc thêm composite index `(professional_id, revoked_at, granted_at)` / `(status, created_at)` khi dữ liệu sản xuất tăng trưởng.
