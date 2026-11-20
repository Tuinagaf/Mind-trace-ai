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
| `CURSOR_SIGNING_KEY` (dev) | 1Password, vault `"MindTrace"`, mục `"CURSOR_SIGNING_KEY (dev)"` | Sổ giấy trong két | 2026-11-20 | Tách riêng hoàn toàn khỏi `FIELD_ENCRYPTION_KEY` và `BLIND_INDEX_KEY`; dùng ký HMAC-SHA256 cho `next_cursor` (`backend/.env`). **Lưu ý:** Xoay `CURSOR_SIGNING_KEY` làm vô hiệu các cursor đang lưu; chấp nhận được vì cursor không chứa dữ liệu nhạy cảm. **Khóa dev không dùng cho production.** |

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
| **D-14** | **Tầng B** | Engine Async/Sync (**Phương án A — Sync**) | **Chọn Phương án A (Giữ Sync `SessionLocal` + SQLite `WAL` trong Phase 1B & 1C).** Số đo thực tế Phương án A (50 vòng `uvicorn` + `httpx`): `community/posts` p50 `2.04ms` / p95 `2.38ms`, `dashboard/overview` p50 `1.71ms` / p95 `2.03ms`, `journals` p50 `2.91ms` / p95 `3.33ms`. **Phương án B (Async) chưa được đo trên SQLite.** Điều kiện xét lại: khi chuyển sang PostgreSQL có tải đồng thời cao. Danh sách file cụ thể bị ảnh hưởng nếu chuyển sang Async (`24` file `app/` + `2` file test): `backend/app/core/database.py`, `backend/app/core/deps.py`, `backend/app/api/v1/ai.py`, `auth.py`, `community.py`, `consents.py`, `dashboard.py`, `journals.py`, `numerology.py`, `professionals.py`, `questionnaires.py`, `tarot.py`, `backend/app/services/ai_service.py`, `community_service.py`, `consent_service.py`, `crisis_service.py`, `journal_service.py`, `screening_service.py`, `backend/app/repositories/audit_repository.py`, `community_repository.py`, `consent_repository.py`, `identity_vault_repository.py`, `journal_repository.py`, `user_repository.py`, `backend/tests/test_api.py`, `backend/tests/test_phase1_privacy.py`. | **Đã duyệt bởi Project Lead** | 2026-11-20 |
| **D-15** | **Tầng B** | Cảnh báo `httpx2` trong `fastapi/testclient.py` | Cảnh báo `StarletteDeprecationWarning: Using 'httpx' with 'starlette.testclient' is deprecated; install 'httpx2' instead` phát sinh từ thư viện ngoài (`fastapi==0.165.0` / `starlette==1.10.0` với `httpx==0.28.1`), không do code dự án. Quyết định nâng cấp là Tầng B. | **Chờ duyệt** | 2026-11-20 |
| **D-16** | **Tầng B** | Nợ kỹ thuật Frontend trong `1B-i` (`AuthContext` & `mockData.ts`) | Giữ nguyên chưa sửa trong `1B-i`: (1) `frontend/src/features/auth/AuthContext.tsx` (`DEMO_USER` + `localStorage`) là nợ kỹ thuật chuyển sang **Phase 2 / 1C (Auth Gate)**, hạn hoàn thành trước khi mở rộng Web UI; (2) `frontend/src/lib/mockData.ts` và 11 file import (`journal/page.tsx`, `tarot/page.tsx`, `experts/page.tsx`, `community/page.tsx`, `screening/page.tsx`, `AuthContext.tsx`, `SelfExplorationCard.tsx`, `CommunityHighlightCard.tsx`, `ScreeningCard.tsx`, `EmotionalTrendCharts.tsx`, `ExpertConsultationCard.tsx`) là nợ kỹ thuật chuyển sang **1B-iii và các bước Frontend sau**, không xóa `mockData.ts` trong `1B-i`. | **Đã ghi nhận (Nợ kỹ thuật)** | 2026-11-20 |
| **D-17** | **Tầng B** | Tối ưu chi phí `EnvelopeAndRequestIDMiddleware` | Chi phí đo được trên `/api/v1/ping`: `~0.16–0.27ms` (p50 `0.70–0.85ms` có middleware vs `0.54–0.58ms` không middleware). So sánh 2 phương án:<br>• **Phương án A (Giữ middleware, tối ưu):** Chỉ đọc/bọc khi cần, tránh `json.loads()`+`JSONResponse` lại nếu response đã là Envelope. *Ảnh hưởng:* `1` file (`backend/app/api/middleware/envelope.py`). *Độ khó:* Thấp. *Đảo ngược:* Dễ.<br>• **Phương án B (Bọc `ok()` tại router hoặc `APIRoute` custom):** Bỏ đọc `body_iterator` trong middleware. *Ảnh hưởng:* `11` file (`envelope.py` + `10` router trong `backend/app/api/v1/`). *Độ khó:* Trung bình. *Đảo ngược:* Trung bình.<br>**Chưa triển khai trong `1B-ii`.** | **Chờ duyệt (tầng B)** | 2026-11-20 |
| **D-18** | **Tầng B** | Chiến lược Test tự động Frontend (`apiClient` & Cursor Reload `400`) | `frontend/package.json` hiện chưa có Jest/Vitest. So sánh 2 lựa chọn:<br>• **Lựa chọn A (Khuyến nghị):** Cài `vitest` + `@testing-library/react` (dependency mới, tầng B) để test tự động `apiClient.ts` và luồng `BAD_REQUEST` -> reload trang đầu trên `journal/page.tsx`. *Lý do:* Tự động hóa kiểm chứng breaking-change & error handling.<br>• **Lựa chọn B:** Giữ làm nợ kỹ thuật kèm checklist kiểm tra thủ công lặp lại được ở mỗi lần phát hành. | **Chờ duyệt** | 2026-11-20 |
