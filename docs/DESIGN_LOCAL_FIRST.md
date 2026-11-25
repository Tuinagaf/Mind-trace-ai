# Thiết kế Kiến trúc Local-First & Bảo vệ Quyền riêng tư (`design/privacy-local-first`)

## 1. Kiểm kê hiện trạng lưu trữ dữ liệu cá nhân

### 1.1. Backend hiện nay (SQLAlchemy)
| Bảng | Cột nhạy cảm / PII | Endpoint liên quan | Hướng chuyển đổi |
|---|---|---|---|
| `identity_vault` | `full_name_encrypted`, `email_encrypted`, `phone_encrypted`, `national_id_encrypted`, `date_of_birth_encrypted`, `address_encrypted` | `POST /auth/register`, `GET /auth/me`, `DELETE /auth/account`, `GET /me/export` | **Giữ ở server** (tài khoản/định danh, mã hóa Fernet + blind index) |
| `user_profiles` | `bio`, `avatar_url`, `gender`, `consent_*` | `GET /auth/me`, `GET/PUT /me/consents` | **Giữ ở server** (consent & hồ sơ tối thiểu) |
| `journal_entries` | `title`, `content` (mã hóa), `mood_score`, `mood_tag`, `tags_json` | `GET/POST/PATCH/DELETE /journals` | **Chuyển sang máy người dùng** (IndexedDB mã hóa) |
| `emotional_checkins` | `mood_score`, `energy_level`, `stress_level`, `note` | `POST /dashboard/checkin`, `GET /dashboard/overview` | **Chuyển nội dung thô (`note`) sang máy**; chỉ gửi chỉ số tổng hợp tuần/tháng |
| `companion_sessions` / `messages` | Nội dung hội thoại AI | `POST /ai/chat`, `POST /ai/analyze-emotion` | **Chuyển lịch sử chat sang máy người dùng**; server chỉ xử lý prompt tức thời và ghi `ai_gateway_audit` không chứa nội dung (retention 365 ngày, D-33) |
| `questionnaire_results` | `answers_json`, `total_score`, `severity_label` | `POST /questionnaires/{q_id}/submit`, `GET /questionnaires/user/results` | **Chuyển chi tiết câu trả lời sang máy**; giữ điểm tổng hợp nếu người dùng đồng ý chia sẻ |
| `appointments` | `professional_id`, `scheduled_time`, `notes` | `POST /professionals/appointments`, `GET /professionals/user/appointments` | **Giữ ở server** (nghiệp vụ đặt lịch); `notes` chỉ gửi khi người dùng xác nhận |

### 1.2. Frontend hiện nay
- `POST /ai/chat`: gửi `message`, `conversation_id`.
- `POST /dashboard/checkin`: gửi `mood_score`, `mood_label`, `energy_level`, `stress_level`, `note`.
- `POST /journals`: gửi `title`, `content`, `mood_score`, `mood_tag`, `tags`.
- Hiện **chưa** có endpoint nhận bản tóm tắt tuần/tháng tách biệt.

---

## 2. Mô hình Local-First (IndexedDB + RAG cục bộ)

### 2.1. Lưu trữ & Mã hóa trên trình duyệt
- **Kho lưu trữ:** `IndexedDB` (`mindtrace_local_v1`) chứa `journals`, `checkins`, `chat_messages`, `screening_answers`, `vector_chunks`.
- **Dẫn xuất khóa:** Khóa đối xứng AES-GCM 256-bit dẫn xuất qua `PBKDF2` / `Argon2id` từ mật khẩu người dùng (hoặc WebAuthn/Passkey PRF extension), giữ trong RAM phiên làm việc, **không** lưu khóa hay token vào `localStorage`/`IndexedDB`.
- **Mất dữ liệu & Sao lưu:** Nếu mất máy hoặc xóa dữ liệu trình duyệt, dữ liệu thô trên máy sẽ mất vĩnh viễn. Người dùng tự quản lý qua tính năng **Xuất bản sao lưu JSON đã ký/mã hóa** (tải về máy, có cảnh báo PII).

### 2.2. Luồng RAG cục bộ
```mermaid
flowchart LR
  U["Người dùng nhập câu hỏi"] --> E["Tạo embedding cục bộ (WebWorker/ONNX)"]
  E --> IDB["Truy vấn Top-K đoạn liên quan trong IndexedDB"]
  IDB --> PII["Bộ quét PII cục bộ (ẩn tên, SĐT, CCCD, ngày sinh)"]
  PII --> GW["Gửi prompt + ngữ cảnh đã lọc lên AI Gateway"]
  GW --> R["Trả phản hồi về máy & lưu vào IndexedDB"]
```
- **Nguyên tắc:** Không gửi toàn bộ lịch sử chat lên server; chỉ gửi tối đa `K` đoạn ngữ cảnh đã qua bộ quét PII.

---

## 3. Bản tóm tắt gửi Server (12 chỉ số tuần/tháng)

**Quy tắc chọn:** Không văn bản tự do, không tên, không ngày sinh chính xác, không địa chỉ.

| # | Tên chỉ số | Kiểu | Miền giá trị | Cách tính |
|---|---|---|---|---|
| 1 | `period_type` | `enum` | `"week" \| "month"` | Chu kỳ tổng hợp |
| 2 | `period_start` | `date` | `YYYY-MM-DD` (Thứ 2 / ngày 1) | Ngày bắt đầu chu kỳ |
| 3 | `checkin_count` | `int` | `0..31` | Số lần check-in trong kỳ |
| 4 | `mood_avg` | `float` | `1.0..5.0` | Trung bình `mood_score` |
| 5 | `mood_min` | `int` | `1..5` | Giá trị `mood_score` thấp nhất |
| 6 | `mood_max` | `int` | `1..5` | Giá trị `mood_score` cao nhất |
| 7 | `energy_avg` | `float` | `1.0..5.0` | Trung bình `energy_level` |
| 8 | `stress_avg` | `float` | `0.0..5.0` | Trung bình `stress_level` |
| 9 | `stress_high_days` | `int` | `0..31` | Số ngày có `stress_level >= 4` |
| 10 | `journal_count` | `int` | `0..100` | Số bản ghi nhật ký (chỉ đếm, không nội dung) |
| 11 | `phq9_latest_score` | `int \| null` | `0..27` | Điểm PHQ-9 gần nhất trong kỳ |
| 12 | `gad7_latest_score` | `int \| null` | `0..21` | Điểm GAD-7 gần nhất trong kỳ |

- **Small-cell rule:** Báo cáo tổng hợp hệ thống chỉ hiển thị nhóm có `n >= 10` người dùng; không xuất dữ liệu nhóm nhỏ hơn ngưỡng.
- **Bộ quét PII trước khi gửi:** Chặn mọi chuỗi khớp email, SĐT, CCCD, ngày sinh đầy đủ; chỉ chấp nhận schema số/enum trên.
- **Kỳ hạn lưu & Quyền Admin:** Lưu tối đa 365 ngày (hoặc xóa trong 30 ngày khi rút consent theo D-35); Admin chỉ xem thống kê tổng hợp ẩn danh (`n >= 10`), **không** xem chi tiết từng cá nhân.

---

## 4. Quyền chuyên gia & Luồng nghiệp vụ
- **Đồng ý riêng theo từng chuyên gia:** Bảng `expert_consents(user_id, professional_id, scope, granted_at, revoked_at)`. Người dùng bật/tắt chia sẻ bản tóm tắt 12 chỉ số cho **từng** chuyên gia cụ thể; có thể thu hồi bất kỳ lúc nào (ngay lập tức chặn quyền `GET` của chuyên gia đó).
- **Nội dung chat thô:** Mặc định **không** gửi cho chuyên gia, trừ khi người dùng chủ động chọn xuất/đính kèm trong phiên tư vấn.
- **Luồng trạng thái:**
  - *Chat miễn phí:* Trực tiếp trên máy + AI Gateway (không qua chuyên gia).
  - *Đặt lịch:* `pending` → `confirmed` → `completed` / `cancelled`.
  - *Khám offline:* Tạo lịch hẹn trên server, ghi chú lâm sàng lưu tại cơ sở khám, không đồng bộ ngược nội dung thô lên cloud nếu không có consent.

---

## 5. Phân vai Database (SQLAlchemy vs MongoDB)
- **SQLAlchemy (PostgreSQL/SQLite — ACID):**
  - Lưu `users`, `identity_vault`, `user_consents`, `expert_consents`, `professionals`, `appointments`, `summary_snapshots`.
  - **Lý do:** Cần transaction ACID cho xóa tài khoản (`DELETE /auth/account`), kiểm soát consent và FK lịch hẹn.
- **MongoDB (nếu bật cho Analytics/Audit):**
  - Chỉ lưu `anonymous_event_logs`, `aggregated_metrics` (đã qua small-cell `n >= 10`), `structured_summaries` (không PII).
  - **Index:** `(period_type, period_start)`, `(event_type, created_at)`.
  - **Ranh giới cứng:** Cấm tuyệt đối lưu email, tên, SĐT, CCCD, nội dung nhật ký/chat vào MongoDB.

---

## 6. Rủi ro & Câu hỏi mở
- **Rủi ro & Quyết định đã chốt (2026-11-26):**
  1. *Di chuyển dữ liệu hiện có:* `journal_entries` và `messages` trên server phải được xuất về máy (file mã hóa), kiểm tra số dòng và checksum khớp trước khi xóa khỏi server theo thời hạn; không xóa nếu chưa xác nhận xuất thành công.
  2. *Khóa IndexedDB:* Khóa dữ liệu ngẫu nhiên 256-bit lưu dưới dạng đã wrap; khóa wrap dẫn xuất từ mật khẩu đăng nhập qua Argon2id (hoặc PBKDF2 fallback), tự động mở khóa khi đăng nhập thành công. Đổi mật khẩu chỉ re-wrap khóa dữ liệu; quên mật khẩu không khôi phục được dữ liệu thô (cần thông báo ngay màn đăng ký và cung cấp bản sao lưu tự quản). Passkey là tùy chọn sau.
  3. *Chu kỳ gửi bản tóm tắt:* Hàng tháng hiện popup ở trang chủ với xem trước đủ 12 chỉ số và nút `"không chia sẻ tháng này"`, mặc định không gửi; không nhắc khi có tín hiệu nguy cơ gần đây (thay bằng đường dây hỗ trợ). `phq9_latest_score` và `gad7_latest_score` mặc định tắt, chỉ bật theo từng chuyên gia.
  4. *Feature flag:* `LOCAL_SUMMARY_UPLOAD_ENABLED=false` (khóa đến khi D-05 và D-06 đóng).
  5. *Thu hồi quyền chuyên gia:*
     - Người dùng tự thu hồi / xóa tài khoản: thông báo chuyên gia `"quyền truy cập bản tóm tắt đã kết thúc"` (không nêu lý do) và cập nhật trạng thái lịch hẹn nếu có.
     - Hệ thống khóa chuyên gia vì vi phạm: admin xác minh, khóa tài khoản chuyên gia, chặn truy cập ngay, ghi audit, chỉ thông báo phạm vi cần thiết cho người bị ảnh hưởng; chuyển cơ quan có thẩm quyền nếu vi phạm pháp luật.
     - Cả hai trường hợp: không gửi lại nội dung đã chia sẻ; chuyên gia phải xác nhận xóa bản tóm tắt trong app khi quyền kết thúc.

---

## 7. Nợ có điều kiện
1. **Dữ liệu thô hiện có trên server (`journal_entries`, `messages`):** Vẫn tồn tại trên server trong giai đoạn chuyển tiếp. *Điều kiện đóng:* Hoàn thành luồng xuất file mã hóa về máy, kiểm tra khớp số dòng/checksum và chạy job xóa server theo thời hạn.
2. **Feature flag `LOCAL_SUMMARY_UPLOAD_ENABLED=false`:** Luồng tải bản tóm tắt từ máy người dùng lên server đang bị khóa mặc định. *Điều kiện đóng:* D-05 và D-06 đóng hoàn toàn và đạt kiểm thử bảo mật/envelope.
3. **Lưu trữ & RAG cục bộ trên trình duyệt (IndexedDB + WebCrypto):** Chưa triển khai tầng lưu trữ mã hóa bằng khóa 256-bit đã wrap và truy xuất RAG cục bộ trên frontend. *Điều kiện đóng:* Hoàn thành module IndexedDB mã hóa, luồng sao lưu tự quản và RAG cục bộ kèm test.
4. **Luồng admin khóa chuyên gia & xác nhận xóa bản tóm tắt:** Mới có nền quyền `require_expert_access` và thu hồi consent từ phía người dùng. *Điều kiện đóng:* Triển khai xong endpoint admin khóa chuyên gia vi phạm, ghi audit và xác nhận xóa bản tóm tắt trong app chuyên gia.
