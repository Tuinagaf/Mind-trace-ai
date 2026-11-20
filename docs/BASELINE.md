# BASELINE.md — Báo Cáo Hiện Trạng & Số Liệu Đo Lường Thực Tế (Phase 0)

> **Ngày đo:** 2026-11-20
> **Môi trường & Phiên bản phần mềm:**
> - **OS:** macOS (Apple Silicon)
> - **Python:** `3.12.13` (`.venv-mac`)
> - **FastAPI:** `0.165.0`
> - **SQLAlchemy:** `2.1.9`
> - **Pydantic:** `2.14.4`
> - **Database đo:** SQLite (`backend/mind_trace.db` gốc và bản sao `backend/mind_trace_synthetic.db`)

---

## 1. Kiểm Tra `mind_trace.db` Gốc

- Các tài khoản hiện có trong `backend/mind_trace.db`:
  - `demo@mindtrace.ai` (`USER`)
  - `admin@mindtrace.ai` (`ADMIN`)
  - `pro.leha@mindtrace.ai` (`PROFESSIONAL`)
- **Kết luận:** `mind_trace.db` gốc chỉ chứa 3 tài khoản mẫu (demo/seed), không có dữ liệu người dùng thật. Database gốc được giữ nguyên vẹn, không bị ghi đè.

---

## 2. Kết Quả Chạy `pytest` Hiện Có

Lệnh thực thi (sau khi bổ sung `backend/pytest.ini` với `asyncio_default_fixture_loop_scope = function`):
```bash
cd backend && .venv-mac/bin/python -m pytest -v
```

- **Tổng số test:** `11`
- **Kết quả:** **`11 passed, 2 warnings in 1.25s`**
- **Chi tiết:**
  - `test_health_check_function`: PASSED
  - `test_root_function`: PASSED
  - `test_phq9_scoring_minimal`: PASSED
  - `test_phq9_scoring_mild`: PASSED
  - `test_phq9_scoring_severe_and_crisis`: PASSED
  - `test_gad7_scoring`: PASSED
  - `test_crisis_detection_service`: PASSED
  - `test_password_hashing_and_jwt`: PASSED *(2 cảnh báo `DeprecationWarning: datetime.datetime.utcnow()` tại `backend/app/core/security.py:33, 41`)*
  - `test_numerology_calculate`: PASSED
  - `test_ai_emotion_analysis`: PASSED
  - `test_ai_chat_crisis_escalation`: PASSED
- **Ghi chú:** Cảnh báo `PytestDeprecationWarning: asyncio_default_fixture_loop_scope is unset` đã được xử lý triệt để nhờ `backend/pytest.ini`.

---

## 3. Phương Pháp Đo Độ Trễ (Latency Methodology)

1. **Công cụ đo:** FastAPI `TestClient` gọi trực tiếp ASGI app (`app.main:app`) qua `time.perf_counter()` tính bằng mili-giây (`ms`).
2. **Cách thức:**
   - Gửi `POST /api/v1/auth/login` lấy `access_token` hợp lệ, gắn `Authorization: Bearer <token>`.
   - Thực hiện **1 request warmup** trước khi đo để loại bỏ chi phí khởi tạo kết nối/module lần đầu.
   - Thực hiện **20 vòng lặp** cho DB gốc (trước seed) và **50 vòng lặp** cho DB tổng hợp (sau seed), tính `min`, `p50` (trung vị), `p95` và `max`.
3. **Dữ liệu sau seed (`backend/mind_trace_synthetic.db`):**
   - Sinh bởi `backend/scripts/seed_synthetic.py` trên bản sao của `mind_trace.db`:
     - `users`: `503` (500 synthetic + 3 seed gốc)
     - `user_profiles`: `503`
     - `emotion_checkins`: `10,000`
     - `journal_entries`: `5,001`
     - `community_posts`: `2,001`
     - `messages`: `146` (tăng thêm trong quá trình chạy benchmark `POST /api/v1/ai/chat`)

---

## 4. Số Liệu Latency Trước và Sau Seed

### 4.1. Trước Seed (`backend/mind_trace.db` — 20 vòng lặp)

| Endpoint | HTTP Status | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) |
|---|---|---|---|---|---|
| `GET /api/v1/community/posts` | `200` | `2.25` | `2.98` | `3.86` | `27.43` |
| `GET /api/v1/dashboard/overview` | `200` | `3.57` | `4.11` | `5.69` | `6.26` |
| `GET /api/v1/journals` | `200` | `3.23` | `3.92` | `4.45` | `8.48` |
| `POST /api/v1/ai/chat` (messages) | `200` | `4.95` | `5.58` | `6.26` | `6.68` |
| `GET /api/v1/messages` | `404` | — | — | — | — |

### 4.2. Sau Seed (`backend/mind_trace_synthetic.db` — 50 vòng lặp, đo lần đầu)

| Endpoint | HTTP Status | Min (ms) | p50 (ms) | p95 (ms) | Max (ms) | Biến động vs Trước Seed |
|---|---|---|---|---|---|---|
| `GET /api/v1/community/posts?skip=0&limit=20` | `200` | `4.87` | `5.67` | `15.48` | `76.85` | p50 tăng `~1.9x`, p95 tăng `~4.0x` (N+1 + full scan) |
| `GET /api/v1/dashboard/overview` | `200` | `3.85` | `4.28` | `9.04` | `32.82` | p95 tăng `~1.6x` (full scan `emotion_checkins` 10k dòng) |
| `GET /api/v1/journals?skip=0&limit=50` | `200` | `3.29` | `4.20` | `5.03` | `5.89` | p50 tăng nhẹ (full scan `journal_entries` 5k dòng) |
| `POST /api/v1/ai/chat` (messages) | `200` | `4.94` | `6.37` | `15.15` | `27.47` | p95 tăng `~2.4x` (mock AI, chưa gọi LLM thật) |

### 4.3. So sánh cùng phương pháp: BASELINE vs Phase 1A (50 vòng, reset DB trước mỗi đợt)

#### Phương pháp 1: `TestClient` (ASGI in-process, 50 vòng sau 1 warmup)

| Endpoint | BASELINE p50 | Phase 1A p50 | BASELINE p95 | Phase 1A p95 | BASELINE max | Phase 1A max | Số SQL / req (Phase 1A) |
|---|---|---|---|---|---|---|---|
| `GET /api/v1/community/posts` | `4.85ms` | `3.52ms` | `5.53ms` | `4.16ms` | `23.69ms` | `4.92ms` | `1` |
| `GET /api/v1/dashboard/overview` | `4.05ms` | `3.45ms` | `4.78ms` | `4.03ms` | `28.39ms` | `4.15ms` | `3` |
| `GET /api/v1/journals` | `3.20ms` | `4.13ms` | `3.67ms` | `4.92ms` | `21.69ms` | `5.21ms` | `3` *(đã sửa từ 13)* |

#### Phương pháp 2: `uvicorn` + `httpx` (HTTP thực qua loopback, 50 vòng sau 1 warmup)

| Endpoint | BASELINE p50 | Phase 1A p50 | BASELINE p95 | Phase 1A p95 | BASELINE max | Phase 1A max | Số SQL / req (Phase 1A) |
|---|---|---|---|---|---|---|---|
| `GET /api/v1/community/posts` | `3.90ms` | `2.04ms` | `4.23ms` | `2.38ms` | `4.40ms` | `2.44ms` | `1` |
| `GET /api/v1/dashboard/overview` | `2.49ms` | `1.71ms` | `2.75ms` | `2.03ms` | `2.91ms` | `2.25ms` | `3` |
| `GET /api/v1/journals` | `2.17ms` | `2.91ms` | `2.50ms` | `3.33ms` | `3.74ms` | `4.25ms` | `3` *(đã sửa từ 13)* |

*(Ghi chú: `GET /api/v1/journals` ở Phase 1A thực hiện thêm giải mã Fernet và ghi `AuditLog` đồng bộ nên p50 tăng nhẹ ~0.74ms so với bản chưa mã hóa).*

### 4.4. Chi tiết sửa lỗi lặp SQL của `GET /api/v1/journals` (13 câu → 3 câu cố định)
- **Trước khi sửa (`13` câu SQL cho 10 bản ghi):**
  1. `SELECT users ...` (xác thực `get_current_user`)
  2. `SELECT journal_entries ...` (lấy danh sách nhật ký)
  3. `INSERT INTO audit_logs ...` + `db.commit()`
  4–13. **Lặp 10 lần** `SELECT journal_entries ... WHERE journal_entries.id = ?` (do `db.commit()` kích hoạt `expire_on_commit`, khiến vòng lặp serialize `_to_journal_out(e)` sau commit phải truy vấn lại từng dòng).
- **Sau khi sửa (chuyển sang DTO `_to_journal_out(e)` trước `db.commit()` — cố định `3` câu SQL bất kể số dòng):**
  1. `SELECT users ...`
  2. `SELECT journal_entries ...`
  3. `INSERT INTO audit_logs ...`

### 4.5. `GET /api/v1/professionals/user/appointments` (Phase 1B-ii)
- **Số câu SQL mỗi request:** `2` câu cố định (`SELECT users` + `SELECT appointments` kèm `joinedload`).
- **`EXPLAIN QUERY PLAN`:** `SEARCH appointments USING INDEX ix_appointments_user_status_created (user_id=?)` + `USE TEMP B-TREE FOR ORDER BY` (tie-breaker `id DESC`).

### 4.6. So Sánh Đúng Cặp: `phase-1b-i-approved` (Envelope, không cursor) vs `refactor/phase-1b-ii-cursor` (Envelope + Cursor)
*(Cùng bản sao `mind_trace_mig_check.db`, reset DB trước mỗi đợt, 3 lần lặp × 50 vòng sau 1 warmup. Ghi chú: `1A` không có Envelope nên chỉ giữ làm tham chiếu phụ, không so trực tiếp với `1B-ii`.)*

#### Phương pháp 1: `TestClient` (3 lần lặp × 50 vòng)

| Endpoint | Phiên bản | Lần 1 (min / p50 / p95 / max) | Lần 2 (min / p50 / p95 / max) | Lần 3 (min / p50 / p95 / max) | Khoảng p50 | Kết luận |
|---|---|---|---|---|---|---|
| `community/posts` | `1B-i` | `3.50 / 3.88 / 4.26 / 4.61` | `3.68 / 4.34 / 5.41 / 6.74` | `3.50 / 3.89 / 4.13 / 4.51` | `3.88–4.34ms` | **Không khác biệt có ý nghĩa** *(hai khoảng giao nhau)* |
| `community/posts` | `1B-ii` | `3.61 / 4.03 / 4.47 / 4.95` | `3.58 / 3.98 / 4.35 / 4.85` | `4.30 / 5.11 / 5.51 / 5.88` | `3.98–5.11ms` | — |
| `journals` | `1B-i` | `3.99 / 4.56 / 5.77 / 7.33` | `3.73 / 4.23 / 4.78 / 5.75` | `3.56 / 4.26 / 4.90 / 5.36` | `4.23–4.56ms` | **Khác biệt có hệ thống** *(không giao nhau trên TestClient, chênh ~0.5ms)* |
| `journals` | `1B-ii` | `4.37 / 5.16 / 5.96 / 6.42` | `4.08 / 4.94 / 5.30 / 5.36` | `3.81 / 4.72 / 5.33 / 6.13` | `4.72–5.16ms` | — |

#### Phương pháp 2: `uvicorn` + `httpx` (3 lần lặp × 50 vòng)

| Endpoint | Phiên bản | Lần 1 (min / p50 / p95 / max) | Lần 2 (min / p50 / p95 / max) | Lần 3 (min / p50 / p95 / max) | Khoảng p50 | Kết luận |
|---|---|---|---|---|---|---|
| `community/posts` | `1B-i` | `3.18 / 3.66 / 4.81 / 5.33` | `3.06 / 3.38 / 3.74 / 3.82` | `2.86 / 3.46 / 7.31 / 9.69` | `3.38–3.66ms` | **Không khác biệt có ý nghĩa** *(giao nhau hoàn toàn)* |
| `community/posts` | `1B-ii` | `2.83 / 3.74 / 6.08 / 8.49` | `3.04 / 3.45 / 3.93 / 4.30` | `2.77 / 3.26 / 3.58 / 3.66` | `3.26–3.74ms` | — |
| `journals` | `1B-i` | `2.50 / 3.18 / 3.73 / 4.98` | `2.54 / 2.88 / 3.19 / 3.48` | `2.47 / 2.90 / 3.29 / 3.58` | `2.88–3.18ms` | **Không khác biệt có ý nghĩa** *(giao nhau ở 2.98–3.18ms)* |
| `journals` | `1B-ii` | `2.76 / 3.27 / 3.80 / 3.96` | `2.69 / 2.98 / 3.44 / 4.82` | `2.65 / 3.37 / 3.66 / 4.20` | `2.98–3.37ms` | — |

#### Phân tích Outlier `max = 15.05ms` của `journals`, Chi phí Middleware & Microbenchmark Cursor
- **Outlier `15.05ms`:** Trong 3 lần lặp lại trên `uvicorn+httpx`, `max` của `journals` (`1B-ii`) chỉ ở mức `3.96ms`, `4.82ms`, `4.20ms`. Vậy `15.05ms` ở lần đo trước là **nhiễu đơn lẻ (GC / OS scheduling)**, không mang tính hệ thống.
- **Xác nhận `/health` & Đính chính báo cáo trước:** `/health` **CÓ** đi qua `EnvelopeAndRequestIDMiddleware` (bằng chứng: header `X-Request-ID` luôn có mặt trên `/health`), chỉ bỏ qua bước đọc/bọc lại JSON body. Do đó, phép so sánh `/health` với `/api/v1/auth/me` ở lần báo cáo trước là **so sánh sai** (vì `/api/v1/auth/me` còn kèm truy vấn DB + giải mã `identity_vault`).
- **Đo chi phí Middleware đúng cách (`/api/v1/ping` trả `ok({"pong": True})`, `uvicorn+httpx`, 3 × 50 vòng):**
  - *Không có `EnvelopeAndRequestIDMiddleware`:* `[(0.42/0.54/0.82/0.89), (0.46/0.55/0.78/1.09), (0.45/0.58/0.74/0.85)]` → p50 `0.54–0.58ms`.
  - *Có `EnvelopeAndRequestIDMiddleware`:* `[(0.55/0.72/0.90/1.18), (0.61/0.70/1.00/1.12), (0.65/0.85/1.19/2.39)]` → p50 `0.70–0.85ms`.
  - **Chi phí middleware thực tế:** `~0.16–0.27ms` (khác biệt có hệ thống do `BaseHTTPMiddleware` đọc `body_iterator`, `json.loads()` và serialize lại `JSONResponse`).
- **Microbenchmark Cursor (`10.000` vòng) & Phân tích chênh `~0.5ms` của `journals` (`TestClient`):**
  - `encode_cursor`: trung bình `0.00514ms` (`5.14µs`).
  - `decode_cursor`: trung bình `0.00700ms` (`7.00µs`).
  - Số lần gọi HMAC mỗi request `GET /api/v1/journals`: `1` lần `encode_cursor` ở trang đầu (`~0.005ms`), `1` `decode_cursor` + `1` `encode_cursor` ở trang tiếp (`~0.012ms`).
  - **Kết luận:** Chi phí HMAC của cursor chỉ chiếm `~0.005–0.012ms` (`~1–2.4%`) trong mức chênh `~0.5ms` trên `TestClient`; phần chênh còn lại có **nguyên nhân chưa xác định**.

### 4.7. Kiểm Tra UI (Do Người Dùng Thực Hiện — Để Trống Chờ Kết Quả Thật)
- Có thông báo `"Danh sách đã được làm mới."` không: *(Chờ người dùng điền)*
- Có tải lại 20 bản ghi đầu không: *(Chờ người dùng điền)*
- Có lỗi kỹ thuật nào hiện ra không: *(Chờ người dùng điền)*

---

## 5. Kết Quả `EXPLAIN QUERY PLAN` Trên `backend/mind_trace_synthetic.db`

Tất cả 5 truy vấn trọng tâm trên dữ liệu lớn đều **quét toàn bộ bảng (`SCAN`)** và **tạo B-Tree tạm để sắp xếp (`USE TEMP B-TREE FOR ORDER BY`)** do chưa có index:

1. **Community Posts:**
   ```sql
   SELECT * FROM community_posts WHERE is_flagged = 0 ORDER BY created_at DESC LIMIT 20 OFFSET 0;
   ```
   - `SCAN community_posts`
   - `USE TEMP B-TREE FOR ORDER BY`

2. **Dashboard — Đếm Check-in (`10,000` dòng):**
   ```sql
   SELECT COUNT(*) FROM emotion_checkins WHERE user_id = 'dummy';
   ```
   - `SCAN emotion_checkins`

3. **Dashboard — Sàng lọc gần nhất:**
   ```sql
   SELECT * FROM screening_results WHERE user_id = 'dummy' ORDER BY created_at DESC LIMIT 1;
   ```
   - `SCAN screening_results`
   - `USE TEMP B-TREE FOR ORDER BY`

4. **Journal List (`5,001` dòng):**
   ```sql
   SELECT * FROM journal_entries WHERE user_id = 'dummy' ORDER BY created_at DESC LIMIT 50 OFFSET 0;
   ```
   - `SCAN journal_entries`
   - `USE TEMP B-TREE FOR ORDER BY`

5. **Messages List:**
   ```sql
   SELECT * FROM messages WHERE conversation_id = 'dummy' ORDER BY created_at ASC LIMIT 50;
   ```
   - `SCAN messages`
   - `USE TEMP B-TREE FOR ORDER BY`

---

## 6. Danh Sách Các Điểm Mâu Thuẫn Với `RULE.md` & `API_CONTRACT.md` (Chỉ Liệt Kê, Chưa Sửa)

### 6.1. Vi phạm `RULE.md` — Bảo mật, Xác thực & Kiến trúc Backend
1. **Fallback đăng nhập ngầm (`demo_user`) — Vi phạm nghiêm trọng RULE mục 6.4.1:**
   - `backend/app/core/deps.py` (dòng 51–56): `get_current_user()` tự động trả về `demo@mindtrace.ai` khi request không có token thay vì trả `401 Unauthorized`.
2. **Dùng `Base.metadata.create_all()` trực tiếp — Vi phạm RULE mục 6.3.1:**
   - `backend/app/main.py` (dòng 24) và `backend/app/seed.py` (dòng 17) gọi `create_all()`, chưa có cấu hình `alembic/`.
3. **Chưa đúng kiến trúc 4 tầng & `privacy_gateway` — Vi phạm RULE mục 6.2 & 14.1:**
   - Các router (`backend/app/api/v1/auth.py`, `community.py`, `dashboard.py`, `journals.py`, `professionals.py`, `questionnaires.py`, `ai.py`, `tarot.py`) gọi `db.query(...)` trực tiếp trong Router; chưa có tầng `repositories/` và chưa có `backend/app/services/privacy_gateway.py`.
4. **Thiếu Composite Index & còn N+1 query — Vi phạm RULE mục 6.2.3 & 6.3.2:**
   - `backend/app/models/models.py` chỉ có index ở `User.email`; toàn bộ bảng lịch sử thiếu index `(user_id, created_at DESC)`.
   - `backend/app/api/v1/community.py` (dòng 19–32) không dùng `joinedload`/`selectinload` khi truy cập `p.author.profile.full_name`.
5. **Chưa có bảng `identity_vault`, `refresh_tokens`, `device_tokens` & mã hóa trường nhạy cảm — Vi phạm RULE mục 2.1, 6.4.2, 12.1:**
   - DI (`full_name`, `date_of_birth`, `email`) lưu chung trong `users` và `user_profiles`, chưa mã hóa mức trường.
   - `access_token` có hạn 7 ngày (`backend/app/core/config.py:10`) thay vì 30 phút + `refresh_token` rotation 30 ngày.
6. **Chưa tắt `/docs`, `/redoc`, `/openapi.json` khi `ENV=production` & chưa có Rate Limit Redis — Vi phạm RULE mục 6.4.3, 6.4.4, 14.2:**
   - `backend/app/main.py` luôn bật docs công khai; `docker-compose.yml` chưa có service Redis.
7. **Dùng `datetime.utcnow()` đã lỗi thời (Python 3.12 warning):**
   - `backend/app/core/security.py` và `backend/app/models/models.py` dùng `datetime.utcnow` (naive datetime) thay vì UTC timezone-aware.

### 6.2. Vi phạm `RULE.md` — Frontend Web (`frontend/`)
1. **Không có Auth Gate, tự động đăng nhập `DEMO_USER` & lưu `localStorage` — Vi phạm RULE mục 4.2, 4.3, 4.5:**
   - `frontend/src/features/auth/AuthContext.tsx` (dòng 5, 21, 28, 49, 68, 84) gán cứng `DEMO_USER` và lưu user vào `localStorage`.
   - Đã có `frontend/src/app/(auth)/login/page.tsx` và `register/page.tsx` nhưng chưa có `/welcome` và chưa có `frontend/src/middleware.ts` kiểm tra `session_hint`; `AuthContext.tsx` gán cứng `DEMO_USER` nên người dùng vào thẳng Dashboard mà không qua Auth Gate.
   - `frontend/src/app/layout.tsx` bọc mọi route trong `AppShell`.
2. **Dùng `mockData.ts` ở luồng chính — Vi phạm RULE mục 1.2 & 4.5:**
   - `mockData.ts` đang được import trực tiếp tại: `journal/page.tsx`, `tarot/page.tsx`, `experts/page.tsx`, `community/page.tsx`, `screening/page.tsx`, `AuthContext.tsx`, `SelfExplorationCard.tsx`, `CommunityHighlightCard.tsx`, `ScreeningCard.tsx`, `EmotionalTrendCharts.tsx`, `ExpertConsultationCard.tsx`.
3. **Giao diện vi phạm quy chuẩn "Warm Daylight" — Vi phạm RULE mục 4.4:**
   - `frontend/src/app/globals.css`, `layout.tsx`, `AppShell.tsx` và các page (`journal`, `ai-analysis`, `settings`, `numerology`, `appointments`, `profile`) dùng màu tối neon `#0B0916`, `#6457E8`, `#FFCB24`, `#49C8DC`, `cosmic-bg-glow`, `backdrop-filter: blur(12px)`.
4. **Hardcode chuỗi tiếng Việt trong component — Vi phạm RULE mục 3.2:**
   - Chưa có `shared/tokens/` và `shared/copy/vi.ts`; toàn bộ text tiếng Việt đang viết trực tiếp trong component.

### 6.3. Vi phạm `API_CONTRACT.md`
1. **Chưa có Envelope v1.1 (`{ success, data, meta }` / `{ success: false, error }`)** tại mọi endpoint.
2. **Thiếu các endpoint v1.1 bắt buộc:** `POST /api/v1/auth/refresh`, `GET /api/v1/app/config`, `POST /api/v1/devices/register`, `DELETE /api/v1/devices/{device_id}`, `POST /api/v1/sync/batch`.
3. **Chưa hỗ trợ Cursor Pagination** (`cursor`, `limit`, `next_cursor`) ở `community/posts` và `journals` (hiện dùng `skip/limit`).
4. **Thiếu kiểm tra header chuẩn (`X-Client-Platform`, `X-Client-Version`, `X-CSRF-Token`, `Idempotency-Key`)** và mã trả về `426 UPGRADE_REQUIRED`.
5. **`dashboard/overview` trả dữ liệu giả (`mood_trends`, `emotion_distribution`)** thay vì tổng hợp SQL thực tế theo `X-Timezone`.
6. **Chưa có `mobile/` (Expo) và `DECISIONS.md`** trong repo hiện tại.

---

## 9. Baseline Dashboard trước SQL Aggregation (`1B-iii`)

### 9.1. Các baseline cũ (`không dùng để so sánh`)

- **Trạng thái:** **Không dùng để so sánh** (do chạy trước khi chốt DB benchmark cố định và chưa có kịch bản user nặng `10.000` check-in):
  - `mind_trace_mig_check.db` (`demo@mindtrace.ai`, `0` check-in): `p50` `2.44–3.43ms`, `p95` `3.01–7.21ms`, `SQL/req = 3`.
  - `mind_trace_mig_check.db` (`ff723097-3ee4-4b37-90de-465d55f9c714`, `20` check-in): `p50` `2.57–2.98ms`, `p95` `3.34–3.98ms`, `SQL/req = 3`.

### 9.2. Baseline chuẩn trên `backend/mind_trace_bench_1b3.db` (chốt làm mốc so sánh `1B-iii`)

- **File DB benchmark cố định:** `backend/mind_trace_bench_1b3.db` (tạo từ `mind_trace_synthetic.db` đã migrate lên `0002_phase1_blind_index` và thêm 1 user nặng `10.000` check-in).
- **SHA-256:** `fef6a5142e4e569e264ae6d57a59cb1c6e2bc4a3ca4eb1dd8c34937a963bb8b6`
- **Số dòng trực tiếp từ `sqlite3`:** `users = 504`, `emotion_checkins = 20000`, `screening_results = 0`, `identity_vault = 504`.
- **Phương pháp:** `uvicorn + httpx`, `3 × 50` vòng sau 1 warmup, reset bản sao làm việc từ `mind_trace_bench_1b3.db` trước mỗi đợt; `SQL/req = 3`. Dữ liệu trả về hiện vẫn **hardcode** (`mood_trends`, `emotion_distribution`, `weekly_mood_average`).

#### Kịch bản A — User thông thường (`20` check-in, `user_id = ff723097-3ee4-4b37-90de-465d55f9c714`)

| Lần chạy | `min` (ms) | `p50` (ms) | `p95` (ms) | `max` (ms) | Khoảng `min–max` (ms) | `SQL/req` |
|---|---|---|---|---|---|---|
| Lần 1 (50 vòng) | `1.90` | `2.38` | `3.01` | `3.66` | `1.90–3.66` | `3` |
| Lần 2 (50 vòng) | `2.06` | `2.64` | `5.94` | `8.47` | `2.06–8.47` | `3` |
| Lần 3 (50 vòng) | `2.13` | `2.94` | `3.36` | `4.48` | `2.13–4.48` | `3` |
| **Tổng hợp (`3 × 50`)** | **`1.90`** | **`2.38–2.94`** | **`3.01–5.94`** | **`8.47`** | **`1.90–8.47`** | **`3`** |

#### Kịch bản B — User nặng (`10.000` check-in, `user_id = f87ae78e-f788-45d1-b4a4-29035ad0a5c8`)

| Lần chạy | `min` (ms) | `p50` (ms) | `p95` (ms) | `max` (ms) | Khoảng `min–max` (ms) | `SQL/req` |
|---|---|---|---|---|---|---|
| Lần 1 (50 vòng) | `2.06` | `2.48` | `3.16` | `3.42` | `2.06–3.42` | `3` |
| Lần 2 (50 vòng) | `2.23` | `2.79` | `3.50` | `3.67` | `2.23–3.67` | `3` |
| Lần 3 (50 vòng) | `2.16` | `2.50` | `3.16` | `3.82` | `2.16–3.82` | `3` |
| **Tổng hợp (`3 × 50`)** | **`2.06`** | **`2.48–2.79`** | **`3.16–3.50`** | **`3.82`** | **`2.06–3.82`** | **`3`** |

- **Kết luận (dựa trên `p50`/`p95`):** Cả 2 kịch bản đều đạt `p50` **`2.38–2.94ms`** (thông thường) và **`2.48–2.79ms`** (nặng), `p95` **`3.01–5.94ms`** (thông thường) và **`3.16–3.50ms`** (nặng) với **`3` SQL/req** khi chưa có aggregation thật.

### 9.3. Kết quả sau tối ưu `D-26` (`Migration 0005` `local_day` + backfill `20.000` dòng)

- **SHA-256 DB gốc (`mind_trace_bench_1b3.db`):** `f2ee06d24809e807db9a98144729ee0ca04e8e4d50bd46773fcec54376c65c4a`
- **SHA-256 sau Migration `0005` + backfill `20.000` dòng (`backfilled_default`):** `41a0e05464ae72308702263b76ba14e566ba6f27dbf8450db728888e89de75eb`
- **Lý do số `SQL/req` tăng từ `3` → `4`:** thêm 1 truy vấn `SELECT ... FROM conversation_stress_signals` cho tính năng `conversation_stress` trong `1B-iii` (vẫn `<= 5` câu SQL/req).

| Kịch bản | `p50` (ms) | `p95` (ms) | `min–max` (ms) | `SQL/req` |
|---|---|---|---|---|
| Thông thường (`20` check-in) | `2.62–3.44` | `3.18–4.26` | `2.19–4.87` | `4` |
| Nặng (`10.000` check-in) | `5.76–6.17` | **`6.14–6.81`** (`<= 10ms`) | `5.08–7.33` | `4` |

---

## 10. Khả Năng Tái Lập & Nguồn Gốc Các Đợt Benchmark

### 10.1. Các đợt có script tái lập trong repo

- **`POST /api/v1/ai/chat` (`uvicorn + httpx`, 1 warmup + N vòng lặp):** tái lập bằng `backend/scripts/benchmark_chat.py` (tham số `--db`, `--rounds` mặc định `20`, `--message`, không ghi token ra log). Chạy thử với `--rounds 2` trên bản sao `mind_trace_bench_1b3.db`: `MIN_MS: 4.00`, `P50_MS: 4.65`, `P95_MS: 5.24`, `MAX_MS: 5.30`.
- **Tạo dữ liệu tổng hợp (`mind_trace_synthetic.db`):** tái lập bằng `backend/scripts/seed_synthetic.py`.
- **Chuẩn hóa & backfill `local_day` / `tz_name` trước khi đo `1B-iii` sau `D-26`:** tái lập bằng `backend/scripts/backfill_checkin_local_day.py` và `backend/scripts/normalize_tz_name.py`.

### 10.2. Các đợt đã mất script (chỉ đối chiếu gián tiếp qua số lượng và thời điểm)

- **Đợt benchmark `Phase 0` (§3, §4.1–4.2) và các đợt đo inline không lưu file (`Phase 1A`, `Phase 1B-ii`, `1B-iii` dashboard):** không còn file script gốc trong `backend/scripts/` hay trong git history.
- Với đợt `Phase 0` của `POST /api/v1/ai/chat`, nguồn gốc chỉ đối chiếu được gián tiếp qua dữ liệu còn lại trong `backend/mind_trace_synthetic.db` / `backend/mind_trace_manual_test.db`:
  - `21` tin `"Hôm nay tôi thấy hơi mệt"` lúc `2026-11-20 06:05:41 UTC` (`13:05:41 +0700`) → khớp `1` warmup + `20` vòng lặp trước seed (`mind_trace.db` có `44` dòng `messages`).
  - `51` tin `"Hom nay toi thay hoi met"` lúc `2026-11-20 06:10:24–06:10:25 UTC` (`13:10:24–13:10:25 +0700`) → khớp `1` warmup + `50` vòng lặp sau seed, khớp mtime `Nov 20 13:10` của `mind_trace_synthetic.db` (`146` dòng `messages`), ngay trước commit `21cd0cc` (`phase-0-baseline`, `2026-11-20 13:11:08 +0700`).
